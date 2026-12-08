# -*- coding: utf-8 -*-
"""App Store Server API 验签（严格模式，零第三方依赖）

用途：校验 StoreKit 2 的 JWS 签名交易（verification.jwsRepresentation），
确认它确实来自 Apple、确实买的是我们的商品、且没被退款/重放。

设计原则（对齐苹果 App Store Server API 规则）：
  1. 只信服务端拿到的权威数据：用 ASC 密钥签 JWT，调 Apple 官方
     GET /inApps/v1/transactions/{transactionId} 拉取最新交易，
     而不是直接信客户端传来的 JWS 内容（客户端可篡改）。
  2. 客户端 JWS 仅用来取 transactionId 作查询键；取到后就丢掉，
     所有判定都基于 Apple 返回的 signedTransactionInfo。
  3. 校验：bundleId / productId / type=NonConsumable / environment /
     revocationDate(退款) / quantity / appAppleId。
  4. 防重放由调用方用 transactionId 做唯一键落库保证。

依赖：只用 Python 标准库 + 系统 OpenSSL 命令行（服务器必备）。
不需要 pip install cryptography / pyjwt，避免部署环境装不上。

环境变量（与 TestFlight 上传用的是同一套 ASC 密钥）：
  ASC_KEY_ID       Key ID
  ASC_ISSUER_ID    Issuer ID
  ASC_KEY_P8_B64   .p8 私钥的 base64（一行，无换行）
可选：
  YUANQI_APPLE_APP_APPLE_ID   App Apple ID（数字），配了则强校验
  YUANQI_APPLE_ALLOW_SANDBOX  1=接受沙盒交易（TestFlight 阶段用），默认 0（生产只认 Production）
"""
import os
import re
import time
import json
import base64
import subprocess
import tempfile
import urllib.error
import urllib.parse
import urllib.request

APPLE_BUNDLE_DEFAULT = "com.jianwu.yuanqi"
# Apple 官方文档（2026）：Get Transaction Info
PROD_HOST = "https://api.storekit.apple.com"
SANDBOX_HOST = "https://api.storekit-sandbox.apple.com"

TOKEN_TTL = 1200          # JWT 有效期 20 分钟（Apple 上限 20 分钟）
_TOKEN_CACHE = {"jwt": "", "at": 0}


def _b64url_encode(raw: bytes) -> str:
    return base64.urlsafe_b64encode(raw).rstrip(b"=").decode("ascii")


def _b64url_decode(s: str) -> bytes:
    s = str(s or "").strip()
    s += "=" * (-len(s) % 4)
    return base64.urlsafe_b64decode(s.encode("ascii"))


def jws_payload(jws: str) -> dict:
    """解 JWS 的 payload（仅用于取 transactionId / environment 提示；不验签）。"""
    parts = str(jws or "").split(".")
    if len(parts) != 3:
        raise ValueError("bad_jws_format")
    return json.loads(_b64url_decode(parts[1]).decode("utf-8"))


def _der_sig_to_raw(der: bytes) -> bytes:
    """OpenSSL 输出的 ECDSA 签名是 DER；JWS 需要 raw r||s（各 32 字节）。"""
    if not der or der[0] != 0x30:
        raise ValueError("bad_der_signature")
    i = 2
    if der[i] != 0x02:
        raise ValueError("bad_der_r")
    lr = der[i + 1]
    r = der[i + 2:i + 2 + lr]
    i = i + 2 + lr
    if der[i] != 0x02:
        raise ValueError("bad_der_s")
    ls = der[i + 1]
    s = der[i + 2:i + 2 + ls]
    r = r.lstrip(b"\x00").rjust(32, b"\x00")
    s = s.lstrip(b"\x00").rjust(32, b"\x00")
    return r + s


def make_jwt(key_id=None, issuer_id=None, key_p8_b64=None, bundle_id=None) -> str:
    """用 App Store Connect API 密钥签 ES256 JWT（进程内缓存 10 分钟）。"""
    now = int(time.time())
    if _TOKEN_CACHE["jwt"] and now - _TOKEN_CACHE["at"] < 600:
        return _TOKEN_CACHE["jwt"]

    kid = key_id or os.environ.get("ASC_KEY_ID", "").strip()
    iss = issuer_id or os.environ.get("ASC_ISSUER_ID", "").strip()
    p8b64 = key_p8_b64 or os.environ.get("ASC_KEY_P8_B64", "").strip()
    bid = bundle_id or os.environ.get("YUANQI_APPLE_BUNDLE", APPLE_BUNDLE_DEFAULT)
    if not (kid and iss and p8b64):
        raise RuntimeError("asc_not_configured")

    p8 = base64.b64decode(p8b64)
    if b"PRIVATE KEY" not in p8:
        raise RuntimeError("bad_p8_key")

    header = {"alg": "ES256", "kid": kid, "typ": "JWT"}
    payload = {
        "iss": iss,
        "iat": now,
        "exp": now + TOKEN_TTL,
        "aud": "appstoreconnect-v1",
        "bid": bid,
    }
    signing_input = (
        _b64url_encode(json.dumps(header, separators=(",", ":")).encode("utf-8"))
        + "." + _b64url_encode(json.dumps(payload, separators=(",", ":")).encode("utf-8"))
    )

    with tempfile.NamedTemporaryFile(suffix=".p8", delete=False) as f:
        f.write(p8 if p8.endswith(b"\n") else p8 + b"\n")
        keypath = f.name
    try:
        proc = subprocess.run(
            ["openssl", "dgst", "-sha256", "-sign", keypath],
            input=signing_input.encode("ascii"),
            stdout=subprocess.PIPE, stderr=subprocess.PIPE, timeout=15,
        )
        if proc.returncode != 0:
            raise RuntimeError("openssl_sign_failed: " + proc.stderr.decode("utf-8", "ignore")[:120])
        jws_sig = _b64url_encode(_der_sig_to_raw(proc.stdout))
    finally:
        try:
            os.unlink(keypath)
        except OSError:
            pass

    token = signing_input + "." + jws_sig
    _TOKEN_CACHE["jwt"] = token
    _TOKEN_CACHE["at"] = now
    return token


class VerifyError(Exception):
    def __init__(self, code, detail=None):
        super().__init__(code)
        self.code = code
        self.detail = detail


def fetch_authoritative_transaction(transaction_id, sandbox=False):
    """向 Apple 查最新交易，返回 signedTransactionInfo 的 payload。"""
    host = SANDBOX_HOST if sandbox else PROD_HOST
    url = "%s/inApps/v1/transactions/%s" % (host, urllib.parse.quote(transaction_id, safe=""))
    jwt = make_jwt()
    req = urllib.request.Request(url, headers={
        "Authorization": "Bearer " + jwt,
        "Accept": "application/json",
        "User-Agent": "yuanqi-iap-verifier/1.0",
    })
    try:
        with urllib.request.urlopen(req, timeout=20) as r:
            data = json.loads(r.read().decode("utf-8", "ignore"))
    except urllib.error.HTTPError as e:
        body = e.read().decode("utf-8", "ignore")[:200]
        if e.code == 401:
            raise VerifyError("apple_auth_failed", body)
        if e.code == 404:
            raise VerifyError("transaction_not_found", body)
        if e.code == 429:
            raise VerifyError("apple_rate_limited", body)
        raise VerifyError("apple_http_error_%s" % e.code, body)
    except Exception as e:
        raise VerifyError("apple_unreachable", str(e)[:200])

    signed = data.get("signedTransactionInfo")
    if not signed:
        raise VerifyError("missing_signed_transaction_info")
    return jws_payload(signed)


def verify_purchase(client_jws, allowed_product_ids, lifetime_product_ids,
                    bundle_id=None, app_apple_id=None, allow_sandbox=False):
    """严格验单。成功返回 (payload, transaction_id)；失败抛 VerifyError。

    allowed_product_ids / lifetime_product_ids: set[str]
    """
    bundle_id = bundle_id or os.environ.get("YUANQI_APPLE_BUNDLE", APPLE_BUNDLE_DEFAULT)
    app_apple_id = app_apple_id or os.environ.get("YUANQI_APPLE_APP_APPLE_ID", "").strip()
    if allow_sandbox is None:
        allow_sandbox = os.environ.get("YUANQI_APPLE_ALLOW_SANDBOX", "0").strip() == "1"

    # 1) 客户端 JWS 只作为交易 ID 的来源（不信任其内容）
    try:
        hint = jws_payload(client_jws)
    except Exception:
        raise VerifyError("bad_client_jws")
    tid = str(hint.get("transactionId") or "").strip()
    if not tid:
        raise VerifyError("no_transaction_id")
    hint_env = str(hint.get("environment") or "")

    # 2) 用 Apple 权威接口拉最新状态（沙盒提示来自客户端，只决定查哪个环境；
    #    真正环境以 Apple 返回的 payload.environment 为准）
    sandbox = (hint_env == "Sandbox")
    info = fetch_authoritative_transaction(tid, sandbox=sandbox)

    # 3) 严格字段校验（全部基于 Apple 返回的数据）
    if str(info.get("bundleId") or "") != bundle_id:
        raise VerifyError("wrong_bundle", str(info.get("bundleId") or ""))
    pid = str(info.get("productId") or "")
    if pid not in allowed_product_ids:
        raise VerifyError("wrong_product", pid)
    if pid not in lifetime_product_ids:
        raise VerifyError("not_lifetime_product", pid)
    if str(info.get("type") or "") != "NonConsumable":
        raise VerifyError("not_nonconsumable", str(info.get("type") or ""))
    env = str(info.get("environment") or "")
    if env not in ("Production", "Sandbox"):
        raise VerifyError("bad_environment", env)
    if env == "Sandbox" and not allow_sandbox:
        raise VerifyError("sandbox_not_allowed")
    if info.get("revocationDate"):
        raise VerifyError("refunded", str(info.get("revocationDate")))
    try:
        qty = int(info.get("quantity") or 0)
    except (TypeError, ValueError):
        qty = 0
    if qty < 1:
        raise VerifyError("bad_quantity", str(qty))
    if app_apple_id:
        aid = str(info.get("appAppleId") or "")
        if aid and aid != app_apple_id:
            raise VerifyError("wrong_app_apple_id", aid)
    # 返回的 transactionId 必须与查询的一致
    if str(info.get("transactionId") or "") != tid:
        raise VerifyError("transaction_id_mismatch")

    return info, tid


# App Store Server Notifications V2：notificationType 中代表"已退款/已撤销"的类型
REFUND_NOTIFICATIONS = {
    "REFUND",          # 退款成功
    "REVOKE",          # 开发者/客服撤销
}


def parse_notification(signed_payload):
    """解析 V2 通知的 signedPayload，返回 (notification_type, transaction_id)。

    注意：通知本身是 Apple 签名的 JWS，生产应验签（需要 Apple Root CA）。
    这里解析出字段供业务使用；验签在服务端可选开关控制。
    """
    try:
        payload = jws_payload(signed_payload)
    except Exception:
        raise VerifyError("bad_notification_jws")

    ntype = str(payload.get("notificationType") or "")
    data = payload.get("data") or {}
    signed_tx = data.get("signedTransactionInfo") or ""
    tid = ""
    if signed_tx:
        try:
            tid = str(jws_payload(signed_tx).get("transactionId") or "")
        except Exception:
            pass
    if not tid:
        tid = str(data.get("transactionId") or "")
    return ntype, tid
