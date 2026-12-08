# -*- coding: utf-8 -*-
"""Origin（源起）· 账号 + 会员后端（Flask + SQLite）

【商业模式】
  - 免费试用：新用户首次使用起 24 小时（服务端以注册时间/账号记录为准，客户端另有本地计时）
  - 到期后锁定内容，注册并缴费（激活码 / 应用内购买）后开通
  - 测试账号 9496352@qq.com 永久开通，用于审核与自测

【接口】（nginx 把 /yuanqi/api/ 反代到 127.0.0.1:8113/，所以这里路由不带前缀）
  POST /register  {email, password, lang?}     → 注册（自动登录，开始 24h 试用）
  POST /login     {email, password, lang?}     → 登录
  POST /logout    (X-Token)                    → 注销
  GET  /me        (X-Token)                    → {logged_in, user, access}
  GET  /access                                 → {server_now, trial_hours} 供客户端校时
  POST /redeem    {code}        (X-Token)      → 激活码开通
  POST /billing/ack {product_id, purchase_token} (X-Token) → 应用内购买回执（Play 侧校验见下）
  POST /billing/apple {purchase_token} （X-Token 可选） → 苹果严格验单（免注册匿名买断也可通过）
  POST /admin/grant  {email, days|forever}  (X-Admin)  → 人工开通（线下收款）
  POST /admin/code   {days|forever, count, note} (X-Admin) → 批量生成激活码
  GET  /admin/user   {email} (X-Admin)                → 查用户
  GET  /health

【开通规则】
  plan='pro' + paid_until=NULL  → 永久开通
  plan='pro' + paid_until>now   → 有效期会员
  其它                          → trial / expired

【安全口径】
  - 密码只存 PBKDF2 加盐哈希，不存明文、不打日志；
  - token 为 secrets.token_urlsafe(32)，30 天过期，退出即删；
  - 登录/注册/兑换按 IP 限流；
  - 管理员接口需环境变量 YUANQI_ADMIN_TOKEN（不设则关闭）；
  - 邮箱只用于登录与客服，不与设备标识关联。
  - ★ Google Play 上架：数字内容必须走 Google Play Billing。billing/ack 目前只落库，
    真正校验需在服务器放 Play 服务账号 JSON 并调用 purchases.products.get，
    客户端购买成功后由 Java 侧 acknowledge（见 android/README-BILLING.md）。

【部署】
  1) pip install flask werkzeug
  2) sudo mkdir -p /srv/yuanqi_api && sudo chown www-data /srv/yuanqi_api
  3) 存到 /srv/yuanqi_api/yuanqi_api.py，用 gunicorn 起：
       gunicorn -w 2 -b 127.0.0.1:8113 yuanqi_api:app
     （先在 /srv/yuanqi_api 下执行一次 python -c "import yuanqi_api" 生成库）
  4) nginx：
       location /yuanqi/api/ {
           proxy_pass http://127.0.0.1:8113/;
           proxy_set_header X-Real-IP $remote_addr;
           proxy_set_header Host $host;
       }
  5) 前端 assets/account.js 里 YQ_API 改成 https://你的域名/yuanqi/api
     ★ 正式环境必须走 https，明文 http 传密码等于没加密。
  6) 设管理员口令（生成激活码 / 人工开通）：
       export YUANQI_ADMIN_TOKEN='一串足够长的随机字符'
"""
import os
import re
import time
import json
import sqlite3
import secrets
import datetime
from collections import defaultdict, deque

from flask import Flask, request, jsonify
from werkzeug.security import generate_password_hash, check_password_hash

BASE = os.environ.get("YUANQI_API_DIR", "/srv/yuanqi_api")
DB = os.path.join(BASE, "yuanqi.db")
TOKEN_DAYS = 30
TRIAL_HOURS = 24
# iOS 包（App Store 版）免费试用 3 天。客户端请求带 X-Platform: ios 才按这个算，
# 安卓 / 网页版仍走上面的 24 小时。
TRIAL_HOURS_IOS = 72

# ---- 苹果内购（iOS 一次性买断）----
# App Store Connect → App 信息 → App 专用共享密钥，配到环境变量
# （验非消耗型时 password 用不上，但带上不会有副作用，留着兼容旧配置）
APPLE_SECRET = os.environ.get("YUANQI_APPLE_SECRET", "").strip()
# 与 App Store Connect 里建的商品 ID 一致（逗号分隔，可用环境变量覆盖）
APPLE_IDS = {x.strip() for x in (os.environ.get("YUANQI_APPLE_IDS") or "yuanqi.lifetime").split(",") if x.strip()}
# 其中哪些是「一次性买断（非消耗型）」：命中即永久开通，不看 expires_date
APPLE_LIFETIME_IDS = {x.strip() for x in (os.environ.get("YUANQI_APPLE_LIFETIME_IDS") or "yuanqi.lifetime").split(",") if x.strip()}
# 收据里的 bundle_id 必须是这个（Info.plist / manifest 里的 iOS appid）
APPLE_BUNDLE = os.environ.get("YUANQI_APPLE_BUNDLE", "com.jianwu.yuanqi")


def trial_hours():
    """按平台给试用时长：iOS 3 天，其余 24 小时。"""
    try:
        if (request.headers.get("X-Platform") or "").strip().lower() == "ios":
            return TRIAL_HOURS_IOS
    except Exception:
        pass
    return TRIAL_HOURS

ADMIN_TOKEN = os.environ.get("YUANQI_ADMIN_TOKEN", "").strip()
EMAIL_RE = re.compile(r"^[^\s@]+@[^\s@]+\.[^\s@]{2,}$")

# 测试账号：永久开通，用于商店审核与自测（每次启动校准密码与权限）
TEST_EMAIL = "9496352@qq.com"
TEST_PWD = "623000"

app = Flask(__name__)

MSG = {
    "email_bad": ("邮箱格式不对", "That email address looks invalid"),
    "pwd_short": ("密码至少 6 位", "Password must be at least 6 characters"),
    "exists": ("该邮箱已注册，请直接登录", "This email is already registered — please log in"),
    "no_user": ("账号不存在，请先注册", "No account with this email — please sign up"),
    "bad_login": ("邮箱或密码不对", "Wrong email or password"),
    "need_token": ("登录已过期，请重新登录", "Session expired — please sign in again"),
    "too_many": ("操作太频繁，请稍后再试", "Too many attempts — please try again later"),
    "code_bad": ("激活码无效或已被使用", "This activation code is invalid or already used"),
    "code_used": ("这个激活码已经被其他账号使用", "This code has been used by another account"),
    "no_code": ("请输入激活码", "Please enter your activation code"),
    "admin_off": ("未开启管理接口", "Admin API is disabled"),
    "forbidden": ("没有权限", "Not allowed"),
}


def msg(key, lang):
    zh, en = MSG[key]
    return en if lang == "en" else zh


def want_lang():
    try:
        d = request.get_json(silent=True) or {}
        if d.get("lang") in ("zh", "en"):
            return d["lang"]
    except Exception:
        pass
    return "zh"


def iso(dt=None):
    dt = dt or datetime.datetime.now(datetime.timezone.utc)
    return dt.strftime("%Y-%m-%dT%H:%M:%SZ")


def now_ts():
    return int(time.time())


def db():
    c = sqlite3.connect(DB, timeout=10)
    c.row_factory = sqlite3.Row
    return c


def init_db():
    os.makedirs(BASE, exist_ok=True)
    c = db()
    c.execute("""CREATE TABLE IF NOT EXISTS users(
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        email TEXT UNIQUE NOT NULL,
        pwd TEXT NOT NULL,
        created_at TEXT NOT NULL,
        last_login TEXT
    )""")
    c.execute("""CREATE TABLE IF NOT EXISTS sessions(
        token TEXT PRIMARY KEY,
        uid INTEGER NOT NULL,
        created_at TEXT NOT NULL,
        expires_at INTEGER NOT NULL
    )""")
    c.execute("""CREATE TABLE IF NOT EXISTS codes(
        code TEXT PRIMARY KEY,
        plan TEXT NOT NULL DEFAULT 'pro',
        days INTEGER,
        note TEXT,
        created_at TEXT NOT NULL,
        used_by INTEGER,
        used_at TEXT
    )""")
    c.execute("""CREATE TABLE IF NOT EXISTS orders(
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        uid INTEGER,
        email TEXT,
        channel TEXT,
        product_id TEXT,
        purchase_token TEXT,
        status TEXT,
        created_at TEXT NOT NULL
    )""")
    # 苹果买断交易台账：transaction_id 唯一 → 防重放/幂等；退款可追溯撤销
    c.execute("""CREATE TABLE IF NOT EXISTS apple_orders(
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        transaction_id TEXT NOT NULL UNIQUE,
        uid INTEGER,
        email TEXT,
        product_id TEXT,
        environment TEXT,
        status TEXT NOT NULL DEFAULT 'verified',
        created_at TEXT NOT NULL
    )""")

    # 老库迁移：补会员相关列
    cols = {r["name"] for r in c.execute("PRAGMA table_info(users)")}
    for name, decl in (("plan", "TEXT DEFAULT 'trial'"),
                       ("trial_end", "INTEGER"),
                       ("paid_until", "INTEGER"),
                       ("is_admin", "INTEGER DEFAULT 0")):
        if name not in cols:
            c.execute("ALTER TABLE users ADD COLUMN %s %s" % (name, decl))

    # 测试账号：存在则校准为永久开通 + 固定密码
    u = c.execute("SELECT * FROM users WHERE email=?", (TEST_EMAIL,)).fetchone()
    if not u:
        c.execute("""INSERT INTO users(email,pwd,created_at,last_login,plan,trial_end,paid_until,is_admin)
                     VALUES(?,?,?,?,?,?,?,?)""",
                  (TEST_EMAIL, generate_password_hash(TEST_PWD), iso(), None,
                   "pro", None, None, 1))
    else:
        c.execute("""UPDATE users SET pwd=?, plan='pro', paid_until=NULL, is_admin=1
                     WHERE id=?""",
                  (generate_password_hash(TEST_PWD), u["id"]))

    c.commit()
    c.close()


# ---------------- 简单限流：每 IP 每分钟 N 次 ----------------
_HITS = defaultdict(deque)
RATE_MAX, RATE_WINDOW = 10, 60


def rate_ok(ip, bucket):
    now = time.time()
    q = _HITS[(ip, bucket)]
    while q and now - q[0] > RATE_WINDOW:
        q.popleft()
    if len(q) >= RATE_MAX:
        return False
    q.append(now)
    return True


def client_ip():
    fwd = request.headers.get("X-Real-IP") or request.headers.get("X-Forwarded-For") or ""
    ip = fwd.split(",")[0].strip() or request.remote_addr or "0.0.0.0"
    return ip[:64]


# ---------------- token / 用户 ----------------
def new_token(uid):
    t = secrets.token_urlsafe(32)
    exp = int((datetime.datetime.now(datetime.timezone.utc) + datetime.timedelta(days=TOKEN_DAYS)).timestamp())
    c = db()
    c.execute("DELETE FROM sessions WHERE expires_at < ?", (int(time.time()),))
    c.execute("INSERT INTO sessions(token, uid, created_at, expires_at) VALUES(?,?,?,?)",
              (t, uid, iso(), exp))
    c.commit()
    c.close()
    return t


def get_token():
    return (request.headers.get("X-Token") or request.args.get("token") or "").strip()


def user_by_token(t):
    if not t:
        return None
    c = db()
    row = c.execute("""SELECT u.* FROM sessions s JOIN users u ON u.id = s.uid
                       WHERE s.token = ? AND s.expires_at > ?""",
                    (t, int(time.time()))).fetchone()
    c.close()
    return row


def parse_iso(s):
    if not s:
        return None
    try:
        dt = datetime.datetime.strptime(s, "%Y-%m-%dT%H:%M:%SZ")
        return int(dt.replace(tzinfo=datetime.timezone.utc).timestamp())
    except Exception:
        return None


def access_of(u):
    """把用户记录翻译成前端可直接用的权限结果。"""
    now = now_ts()
    admin = bool(u["is_admin"]) if "is_admin" in u.keys() else False
    plan = (u["plan"] or "trial") if "plan" in u.keys() else "trial"
    paid_until = u["paid_until"] if "paid_until" in u.keys() else None

    if admin or (plan == "pro" and not paid_until):
        return {"ok": True, "plan": "lifetime", "reason": "lifetime",
                "trial_left": 0, "paid_until": None, "server_now": now}

    if plan == "pro" and paid_until and paid_until > now:
        return {"ok": True, "plan": "pro", "reason": "paid",
                "trial_left": 0, "paid_until": iso(datetime.datetime.fromtimestamp(
                    paid_until, datetime.timezone.utc)), "server_now": now}

    te = u["trial_end"] if "trial_end" in u.keys() else None
    if not te:
        created = parse_iso(u["created_at"])
        te = (created + trial_hours() * 3600) if created else now
    left = max(0, te - now)
    if left > 0:
        return {"ok": True, "plan": "trial", "reason": "trial",
                "trial_left": left, "paid_until": None, "server_now": now}
    return {"ok": False, "plan": "expired", "reason": "expired",
            "trial_left": 0, "paid_until": None, "server_now": now}


def public_user(r):
    return {
        "id": r["id"],
        "email": r["email"],
        "created_at": r["created_at"],
        "last_login": r["last_login"],
        "plan": (r["plan"] if "plan" in r.keys() else "trial") or "trial",
        "paid_until": (r["paid_until"] if "paid_until" in r.keys() else None),
        "is_admin": bool(r["is_admin"]) if "is_admin" in r.keys() else False,
        "access": access_of(r),
    }


def cors(resp):
    resp.headers["Access-Control-Allow-Origin"] = "*"
    resp.headers["Access-Control-Allow-Headers"] = "Content-Type, X-Token, X-Admin, X-Platform"
    resp.headers["Access-Control-Allow-Methods"] = "GET, POST, OPTIONS"
    resp.headers["Cache-Control"] = "no-store"
    return resp


@app.after_request
def _cors(resp):
    return cors(resp)


def admin_ok():
    if not ADMIN_TOKEN:
        return False
    return (request.headers.get("X-Admin") or "").strip() == ADMIN_TOKEN


def grant(c, uid, days=None, forever=False):
    """开通：forever=True 永久；否则在现有有效期上叠加 days 天。"""
    if forever:
        c.execute("UPDATE users SET plan='pro', paid_until=NULL WHERE id=?", (uid,))
        return None
    row = c.execute("SELECT paid_until FROM users WHERE id=?", (uid,)).fetchone()
    base = now_ts()
    if row and row["paid_until"] and row["paid_until"] > base:
        base = row["paid_until"]
    until = base + int(days or 365) * 86400
    c.execute("UPDATE users SET plan='pro', paid_until=? WHERE id=?", (until, uid))
    return until


# ---------------- 路由 ----------------
@app.route("/health")
def health():
    return jsonify({"ok": True, "service": "yuanqi-auth", "time": iso(),
                    "trial_hours": trial_hours()})


@app.route("/access")
def access_info():
    return jsonify({"server_now": now_ts(), "trial_hours": trial_hours()})


def _register_or_login(existing_only):
    lang = want_lang()
    ip = client_ip()
    if not rate_ok(ip, "auth"):
        return jsonify({"error": msg("too_many", lang), "error_en": MSG["too_many"][1]}), 429

    d = request.get_json(silent=True) or {}
    email = (d.get("email") or "").strip().lower()
    pwd = d.get("password") or ""

    if not EMAIL_RE.match(email) or len(email) > 120:
        return jsonify({"error": msg("email_bad", lang), "error_en": MSG["email_bad"][1]}), 400
    if len(pwd) < 6 or len(pwd) > 128:
        return jsonify({"error": msg("pwd_short", lang), "error_en": MSG["pwd_short"][1]}), 400

    c = db()
    u = c.execute("SELECT * FROM users WHERE email=?", (email,)).fetchone()

    if existing_only:
        if not u:
            c.close()
            return jsonify({"error": msg("no_user", lang), "error_en": MSG["no_user"][1]}), 404
        if not check_password_hash(u["pwd"], pwd):
            c.close()
            return jsonify({"error": msg("bad_login", lang), "error_en": MSG["bad_login"][1]}), 401
        c.execute("UPDATE users SET last_login=? WHERE id=?", (iso(), u["id"]))
        c.commit()
        u = c.execute("SELECT * FROM users WHERE id=?", (u["id"],)).fetchone()
    else:
        if u:
            c.close()
            return jsonify({"error": msg("exists", lang), "error_en": MSG["exists"][1]}), 409
        trial_end = now_ts() + trial_hours() * 3600
        c.execute("""INSERT INTO users(email,pwd,created_at,last_login,plan,trial_end,is_admin)
                     VALUES(?,?,?,?,?,?,?)""",
                  (email, generate_password_hash(pwd), iso(), iso(), "trial", trial_end, 0))
        c.commit()
        u = c.execute("SELECT * FROM users WHERE email=?", (email,)).fetchone()

    user = public_user(u)
    c.close()
    return jsonify({"token": new_token(u["id"]), "user": user, "access": user["access"]})


@app.route("/register", methods=["POST", "OPTIONS"])
def register():
    if request.method == "OPTIONS":
        return ("", 204)
    return _register_or_login(False)


@app.route("/login", methods=["POST", "OPTIONS"])
def login():
    if request.method == "OPTIONS":
        return ("", 204)
    return _register_or_login(True)


@app.route("/logout", methods=["POST", "OPTIONS"])
def logout():
    if request.method == "OPTIONS":
        return ("", 204)
    t = get_token()
    if t:
        c = db()
        c.execute("DELETE FROM sessions WHERE token=?", (t,))
        c.commit()
        c.close()
    return jsonify({"ok": True})


@app.route("/me", methods=["GET", "OPTIONS"])
def me():
    if request.method == "OPTIONS":
        return ("", 204)
    t = get_token()
    if not t:
        return jsonify({"logged_in": False, "server_now": now_ts()})
    u = user_by_token(t)
    if not u:
        return jsonify({"logged_in": False, "error": msg("need_token", want_lang()),
                        "server_now": now_ts()}), 401
    user = public_user(u)
    return jsonify({"logged_in": True, "user": user, "access": user["access"],
                    "server_now": now_ts()})


@app.route("/redeem", methods=["POST", "OPTIONS"])
def redeem():
    if request.method == "OPTIONS":
        return ("", 204)
    lang = want_lang()
    ip = client_ip()
    if not rate_ok(ip, "redeem"):
        return jsonify({"error": msg("too_many", lang), "error_en": MSG["too_many"][1]}), 429
    u = user_by_token(get_token())
    if not u:
        return jsonify({"error": msg("need_token", lang), "error_en": MSG["need_token"][1]}), 401

    d = request.get_json(silent=True) or {}
    code = (d.get("code") or "").strip().upper().replace(" ", "")
    if not code:
        return jsonify({"error": msg("no_code", lang), "error_en": MSG["no_code"][1]}), 400

    c = db()
    row = c.execute("SELECT * FROM codes WHERE code=?", (code,)).fetchone()
    if not row:
        c.close()
        return jsonify({"error": msg("code_bad", lang), "error_en": MSG["code_bad"][1]}), 404
    if row["used_by"] and row["used_by"] != u["id"]:
        c.close()
        return jsonify({"error": msg("code_used", lang), "error_en": MSG["code_used"][1]}), 409

    forever = not row["days"] or row["days"] <= 0
    grant(c, u["id"], days=row["days"], forever=forever)
    c.execute("UPDATE codes SET used_by=?, used_at=? WHERE code=?", (u["id"], iso(), code))
    c.commit()
    u2 = c.execute("SELECT * FROM users WHERE id=?", (u["id"],)).fetchone()
    user = public_user(u2)
    c.close()
    return jsonify({"ok": True, "user": user, "access": user["access"]})


@app.route("/billing/ack", methods=["POST", "OPTIONS"])
def billing_ack():
    """应用内购买回执。

    ★ 上架 Google Play 时：客户端购买成功 → 上报 purchase_token → 服务端调用
      https://androidpublisher.googleapis.com/androidpublisher/v3/applications/{pkg}/purchases/products/{sku}/tokens/{token}
      校验 purchaseState==0 后再 grant()。当前实现仅落库 + 记录待校验，避免"未付款被开通"。
    """
    if request.method == "OPTIONS":
        return ("", 204)
    u = user_by_token(get_token())
    if not u:
        return jsonify({"error": "need_token"}), 401
    d = request.get_json(silent=True) or {}
    c = db()
    c.execute("""INSERT INTO orders(uid,email,channel,product_id,purchase_token,status,created_at)
                 VALUES(?,?,?,?,?,?,?)""",
              (u["id"], u["email"], "play", d.get("product_id"), d.get("purchase_token"),
               "pending_verify", iso()))
    c.commit()
    c.close()
    return jsonify({"ok": True, "status": "pending_verify",
                    "note": "Purchase recorded. Entitlement is granted after server-side verification."})


# ---------------- 管理接口（线下收款后开通 / 发激活码）----------------
@app.route("/admin/grant", methods=["POST", "OPTIONS"])
def admin_grant():
    if request.method == "OPTIONS":
        return ("", 204)
    if not ADMIN_TOKEN:
        return jsonify({"error": msg("admin_off", "zh")}), 503
    if not admin_ok():
        return jsonify({"error": msg("forbidden", "zh")}), 403
    d = request.get_json(silent=True) or {}
    email = (d.get("email") or "").strip().lower()
    forever = bool(d.get("forever"))
    days = int(d.get("days") or 0)
    c = db()
    u = c.execute("SELECT * FROM users WHERE email=?", (email,)).fetchone()
    if not u:
        c.close()
        return jsonify({"error": "no_user"}), 404
    until = grant(c, u["id"], days=days, forever=forever)
    c.commit()
    u2 = c.execute("SELECT * FROM users WHERE id=?", (u["id"],)).fetchone()
    user = public_user(u2)
    c.close()
    return jsonify({"ok": True, "email": email,
                    "plan": "lifetime" if forever else "pro",
                    "paid_until": iso(datetime.datetime.fromtimestamp(until, datetime.timezone.utc)) if until else None,
                    "user": user})


@app.route("/admin/code", methods=["POST", "OPTIONS"])
def admin_code():
    if request.method == "OPTIONS":
        return ("", 204)
    if not ADMIN_TOKEN:
        return jsonify({"error": msg("admin_off", "zh")}), 503
    if not admin_ok():
        return jsonify({"error": msg("forbidden", "zh")}), 403
    d = request.get_json(silent=True) or {}
    forever = bool(d.get("forever", True))
    days = 0 if forever else int(d.get("days") or 365)
    count = max(1, min(200, int(d.get("count") or 1)))
    note = (d.get("note") or "")[:80]

    c = db()
    out = []
    for _ in range(count):
        code = "ORIGIN-" + "-".join(
            "".join(secrets.choice("ABCDEFGHJKLMNPQRSTUVWXYZ23456789") for _ in range(4))
            for _ in range(3))
        c.execute("""INSERT OR IGNORE INTO codes(code,plan,days,note,created_at)
                     VALUES(?,?,?,?,?)""", (code, "pro", days, note, iso()))
        out.append(code)
    c.commit()
    c.close()
    return jsonify({"ok": True, "codes": out, "forever": forever, "days": days})


@app.route("/admin/user", methods=["GET", "OPTIONS"])
def admin_user():
    if request.method == "OPTIONS":
        return ("", 204)
    if not ADMIN_TOKEN:
        return jsonify({"error": msg("admin_off", "zh")}), 503
    if not admin_ok():
        return jsonify({"error": msg("forbidden", "zh")}), 403
    email = (request.args.get("email") or "").strip().lower()
    c = db()
    u = c.execute("SELECT * FROM users WHERE email=?", (email,)).fetchone()
    c.close()
    if not u:
        return jsonify({"error": "no_user"}), 404
    return jsonify({"user": public_user(u)})


@app.route("/billing/apple", methods=["POST", "OPTIONS"])
def billing_apple():
    """苹果内购「一次性买断」严格验单（App Store Server API）。

    严格模式（对齐苹果规则）：
      · 客户端传 StoreKit 2 的 JWS 签名交易（verification.jwsRepresentation），
        不是老式 base64 收据。
      · 服务端用 ASC 密钥签 JWT 调 Apple 官方 transactions 接口拉最新状态，
        只信 Apple 返回的数据；客户端 JWS 仅用于取 transactionId 查询键。
      · 校验 bundleId / productId / type=NonConsumable / environment /
        revocationDate(退款) / quantity / appAppleId。
      · transaction_id 唯一落库 → 防重放 + 幂等；命中已退款要撤销权限。
      · 全部门禁通过后才写 plan='pro', paid_until=NULL（永久）。

    环境变量：ASC_KEY_ID / ASC_ISSUER_ID / ASC_KEY_P8_B64（与 TestFlight 上传同一套），
    可选 YUANQI_APP_APPLE_ID / YUANQI_APPLE_ALLOW_SANDBOX=1（TestFlight 阶段）。
    """
    if request.method == "OPTIONS":
        return ("", 204)
    # 免注册买断：这里的严格验单只做风控校验（确认 JWS 真来自 Apple、商品/bundle/环境正确、
    # 未退款、未重放）。买断权限的权威在客户端 StoreKit currentEntitlements（原生注入），
    # 因此不强制登录：有 token 就顺带把订单挂到账号，没有 token 也允许匿名验单通过。
    u = user_by_token(get_token())
    uid = u["id"] if u else None
    email = u["email"] if u else ""
    if not APPLE_IDS:
        return jsonify({"error": "apple_billing_not_configured"}), 501

    d = request.get_json(silent=True) or {}
    jws = (d.get("purchase_token") or d.get("jws") or "").strip()
    if not jws:
        return jsonify({"error": "missing_transaction"}), 400

    try:
        import apple_iap
        info, transaction_id = apple_iap.verify_purchase(
            jws, APPLE_IDS, APPLE_LIFETIME_IDS,
            bundle_id=APPLE_BUNDLE,
            app_apple_id=os.environ.get("YUANQI_APPLE_APP_APPLE_ID", "").strip() or None,
            allow_sandbox=(os.environ.get("YUANQI_APPLE_ALLOW_SANDBOX", "0").strip() == "1"),
        )
    except Exception as e:
        code = getattr(e, "code", None)
        if code is None:
            code = "apple_verify_unreachable"
        detail = getattr(e, "detail", None) or str(e)[:200]
        app.logger.warning("apple iap verify failed: %s | %s", code, detail)
        # 配置缺失类错误让调用方明确知道，不要误判成用户付款失败
        if code in ("asc_not_configured", "bad_p8_key"):
            return jsonify({"error": "apple_billing_not_configured", "detail": code}), 501
        if code in ("apple_auth_failed", "apple_rate_limited", "apple_unreachable",
                    "apple_http_error_500", "apple_http_error_503"):
            return jsonify({"error": "apple_verify_unavailable", "detail": code}), 503
        if code == "transaction_not_found":
            return jsonify({"error": "transaction_not_found"}), 404
        if code == "refunded":
            # 退款：标记台账。买断权威在 StoreKit（退款后 entitlement 自动消失），
            # 服务端只需把订单标记为已退款；若曾挂到某账号，顺带撤销其权限。
            c = db()
            c.execute("UPDATE orders SET status='refunded' WHERE transaction_id=?", (transaction_id,))
            c.execute("UPDATE apple_orders SET status='refunded' WHERE transaction_id=?", (transaction_id,))
            if uid is not None:
                c.execute("UPDATE users SET plan='trial', paid_until=NULL WHERE id=? "
                          "AND id IN (SELECT uid FROM apple_orders WHERE transaction_id=? AND status='refunded')",
                          (uid, transaction_id))
            c.commit()
            c.close()
            return jsonify({"error": "refunded"}), 403
        if code == "sandbox_not_allowed":
            return jsonify({"error": "sandbox_not_allowed", "detail": "TestFlight 请在服务端开 YUANQI_APPLE_ALLOW_SANDBOX=1"}), 403
        return jsonify({"error": code, "detail": detail}), 400

    pid = str(info.get("productId") or "yuanqi.lifetime")
    tid = transaction_id

    c = db()
    # 防重放 / 幂等：同一交易只允许记录一次。已验证的交易重复提交直接放行（幂等），
    # 因为买断权威在 StoreKit，服务端台账只负责防伪造/防退款后复用。
    prior = c.execute("SELECT uid, status FROM apple_orders WHERE transaction_id=?", (tid,)).fetchone()
    if prior:
        c.close()
        if prior["status"] == "verified":
            resp = {"ok": True, "plan": "lifetime", "product": pid,
                    "transaction_id": tid, "already_granted": True, "paid_until": None}
            if uid is not None:
                fresh = db()
                row = fresh.execute("SELECT * FROM users WHERE id=?", (uid,)).fetchone()
                fresh.close()
                if row:
                    resp["user"] = public_user(row)
            return jsonify(resp)
        return jsonify({"error": "transaction_reused", "detail": "该交易已撤销"}), 409

    # 全部通过 → 落台账（匿名时 uid/email 为空）；有账号则顺带开通账号权限。
    # 买断权威仍在客户端 StoreKit，服务端这里是严格风控记录，不负责解锁。
    try:
        c.execute("INSERT INTO apple_orders(transaction_id,uid,email,product_id,environment,status,created_at) "
                  "VALUES(?,?,?,?,?,?,?)",
                  (tid, uid, email, pid, str(info.get("environment") or ""),
                   "verified", iso()))
        if uid is not None:
            c.execute("UPDATE users SET plan='pro', paid_until=NULL WHERE id=?", (uid,))
        c.commit()
    except sqlite3.IntegrityError:
        c.rollback()
        c.close()
        return jsonify({"error": "transaction_reused"}), 409
    resp = {"ok": True, "plan": "lifetime", "product": pid,
            "transaction_id": tid, "paid_until": None}
    if uid is not None:
        fresh = c.execute("SELECT * FROM users WHERE id=?", (uid,)).fetchone()
        if fresh:
            resp["user"] = public_user(fresh)
    c.close()
    return jsonify(resp)


@app.route("/billing/apple/notify", methods=["POST"])
def apple_billing_notify():
    """App Store Server Notifications V2：退款/撤销 → 撤销会员权限。

    Apple POST 的 JSON: {"signedPayload": "<JWS>"}
    只有 REFUND / REVOKE 且能在 apple_orders 找到交易时才撤销，
    避免误伤（比如退款后又重新购买）。
    """
    d = request.get_json(silent=True) or {}
    signed = (d.get("signedPayload") or "").strip()
    if not signed:
        return jsonify({"error": "missing_signed_payload"}), 400
    try:
        import apple_iap
        ntype, tid = apple_iap.parse_notification(signed)
    except Exception as e:
        return jsonify({"error": getattr(e, "code", "bad_notification")}), 400

    if ntype not in apple_iap.REFUND_NOTIFICATIONS or not tid:
        # 其它通知（如 DID_RENEW / INITIAL_PURCHASE）只需回 200 确认收到
        return jsonify({"ok": True, "ignored": True, "type": ntype})

    c = db()
    row = c.execute("SELECT uid, status FROM apple_orders WHERE transaction_id=?", (tid,)).fetchone()
    if not row or row["status"] != "verified":
        c.close()
        return jsonify({"ok": True, "ignored": True, "reason": "unknown_transaction"})
    c.execute("UPDATE apple_orders SET status='refunded' WHERE transaction_id=?", (tid,))
    # 匿名买断（uid 为空）没有本地账号可降级：权威在 StoreKit，退款后 entitlement 自动失效。
    # 有账号的：只有该用户不再持有任何其它有效买断交易时才降级（防止买过两笔退一笔）。
    if row["uid"] is not None:
        active = c.execute("SELECT COUNT(*) AS n FROM apple_orders WHERE uid=? AND status='verified'",
                           (row["uid"],)).fetchone()["n"]
        if active == 0:
            c.execute("UPDATE users SET plan='trial', paid_until=NULL, trial_end=0 WHERE id=?", (row["uid"],))
    c.commit()
    c.close()
    return jsonify({"ok": True, "revoked": True, "type": ntype, "transaction_id": tid})


if __name__ == "__main__":
    init_db()
    app.run(host="127.0.0.1", port=8113, debug=False)
else:
    init_db()
