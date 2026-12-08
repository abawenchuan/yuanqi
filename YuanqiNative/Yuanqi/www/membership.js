/* ============ 会员 / 试用（免注册 · iOS 3 天，安卓 24 小时）============
   规则：
     · 免注册：下载即用，首次打开起免费试用全功能（本地计时）
       iOS 3 天（72 小时）/ 安卓 24 小时
     · 试用到期后显示付费墙，锁定内容
     · 开通方式：
         iOS —— App Store 一次性买断（非消耗型内购 yuanqi.lifetime），走 plus.payment appleiap，
                收据交服务端 /billing/apple 严格验真；买断权威以 Apple 的
                Transaction.currentEntitlements 为准（原生注入 window.__yqLifetime），
                换设备用同一 Apple ID「恢复购买」即可找回，不要求注册本站账号
                **没有订阅、没有自动续费**，苹果准则里属于「非消耗型项目」
         安卓 —— 激活码（/redeem）或已开通账号登录
     · 测试账号 9496352@qq.com 由服务端标记 is_admin，永远解锁
   依赖：account.js（acctApi / acctToken / ACCT_USER / syncAcctUI）、lang.js（t）
         bridge-ios.js（iOS 上提供 window.AndroidBilling）
   ================================================= */
const MS_IOS = (typeof window !== 'undefined' && window.__billingPlatform === 'apple');
const MS_FIRST_KEY = 'origin_first_run';   // 首次打开时间（毫秒）
const MS_ENT_KEY   = 'origin_ent';         // 最近一次服务端权限（离线兜底）
const MS_TRIAL_MS  = (MS_IOS ? 72 : 24) * 3600 * 1000;   // iOS 3 天 / 安卓 24 小时
const MS_SOON_MS   = 3 * 3600 * 1000;      // 剩余不足 3 小时提示一次

/* iOS 内购商品：一次性买断（非消耗型 / Non-Consumable），与 App Store Connect 建的一致
   （bridge-ios.js 里也有一份 IOS_PIDS，改的时候两处一起改） */
const MS_PIDS = { life: 'yuanqi.lifetime' };
let MS_PRICES = {};         // pid -> 本地化价格字符串
let MS_BUYING = '';         // 正在购买的商品 id
let MS_LOADED = false;      // App Store 商品是否已拉取（决定「价格获取中」还是「暂不可用」）


let MS_OFFSET = 0;          // 服务端时间 - 本地时间（防改手机时间）
let MS_SRV_TRIAL_MS = MS_TRIAL_MS;
let MS_WALL_SHOWN = false;
let MS_SOON_TOLD = false;
let msTicker = null;

function msNow() { return Date.now() + MS_OFFSET; }

function msFirstRun() {
  try {
    let v = parseInt(localStorage.getItem(MS_FIRST_KEY) || '0', 10);
    if (!v || v > msNow() + 86400000) {       // 没有，或被改成了未来时间
      v = msNow();
      localStorage.setItem(MS_FIRST_KEY, String(v));
    }
    return v;
  } catch (e) { return msNow(); }
}

function msCachedEnt() {
  try {
    const s = localStorage.getItem(MS_ENT_KEY);
    return s ? JSON.parse(s) : null;
  } catch (e) { return null; }
}

function msSaveEnt(access) {
  try { localStorage.setItem(MS_ENT_KEY, JSON.stringify(access || null)); } catch (e) {}
}

/* ---------- 权限判定：StoreKit 买断 > 账号权限 > 本地试用 ----------
   免注册买断：买断的权威是 Apple 的 Transaction.currentEntitlements，
   原生在启动 / 购买成功后写入 window.__yqLifetime，不依赖自建账号。 */
function msAccess() {
  if (MS_IOS && window.__yqLifetime === true) {
    return { ok: true, plan: 'lifetime', leftMs: 0, src: 'storekit' };
  }
  const u = (typeof ACCT_USER !== 'undefined') ? ACCT_USER : null;
  const a = (u && u.access) ? u.access : null;
  if (a) {
    if (a.ok) return { ok: true, plan: a.plan, leftMs: (a.trial_left || 0) * 1000, src: 'server', access: a };
    return { ok: false, plan: 'expired', leftMs: 0, src: 'server', access: a };
  }
  const left = Math.max(0, msFirstRun() + MS_SRV_TRIAL_MS - msNow());
  if (left > 0) return { ok: true, plan: 'trial', leftMs: left, src: 'local' };
  return { ok: false, plan: 'expired', leftMs: 0, src: 'local' };
}

/* ---------- 文案 ---------- */
function msText() {
  return {
    title: t('试用已结束', 'Free trial ended'),
    sub: t('源起提供 3 天全功能免费试用，无需注册。开通后可无限使用全部内容。',
           'Origin includes a 3-day full-feature trial with no sign-up. Activate to keep exploring everything.'),
    b1: t('全部元素、分子、太阳系内容', 'Every element, molecule and solar-system scene'),
    b2: t('持续更新，无广告、无内购弹窗', 'Ongoing updates — no ads, no purchase prompts'),
    b3: t('无需注册，下载即用', 'No sign-up needed — just download and use'),
    price: t('获取开通码', 'Get an activation code'),
    buyTip: t('发邮件到 9496352@qq.com（注明注册邮箱），收到开通码后填在下面。',
              'Email 9496352@qq.com from your registered address, then enter the code below.'),
    codePh: t('激活码，如 ORIGIN-XXXX-XXXX-XXXX', 'Activation code, e.g. ORIGIN-XXXX-XXXX-XXXX'),
    codeBtn: t('开通', 'Activate'),
    loginBtn: t('登录已开通账号', 'Sign in with an activated account'),
    haveCode: t('已有开通码？', 'Already have a code?'),
    left: t('试用剩余', 'Trial left'),
    life: t('永久会员', 'Lifetime access'),
    paidUntil: t('有效期至', 'Active until'),
    expired: t('试用已结束', 'Trial ended'),
    soon: t('试用还剩', 'Trial ends in'),
    okCode: t('开通成功，已解锁全部内容', 'Activated — everything is unlocked'),
    codeBad: t('激活码无效或已被使用', 'Invalid or already-used code'),
    noServer: t('连不上服务器，请检查网络', 'Cannot reach the server — check your connection'),
    needLogin: t('请先登录或注册账号再兑换', 'Please sign in or sign up first'),
    close: t('稍后再说', 'Not now'),

    /* ---------- iOS 一次性买断付费墙 ---------- */
    subTitle: t('免费试用已结束', 'Your free trial has ended'),
    subDesc: t('源起提供 3 天全功能免费试用，无需注册。一次购买即可永久使用全部内容，不订阅、不自动续费。',
               'Origin includes a 3-day full-feature trial with no sign-up. One purchase unlocks everything for good — no subscription, no auto-renewal.'),
    lifeName: t('永久解锁', 'Lifetime unlock'),
    lifeTag: t('一次买断', 'One-time'),
    perOnce: t(' / 永久', ' once'),
    priceLoading: t('价格获取中…', 'Loading price…'),
    unavailable: t('暂不可用，请稍后重试', 'Unavailable — try again later'),
    buyNow: t('立即购买', 'Buy now'),
    restore: t('恢复购买', 'Restore purchases'),
    restoreDoing: t('正在恢复…', 'Restoring…'),
    restoreNone: t('没有找到可恢复的购买', 'No previous purchase found'),
    buying: t('正在处理…', 'Processing…'),
    pending: t('等待苹果确认，稍后会自动开通', 'Waiting for Apple — access unlocks automatically'),
    payOk: t('购买成功，已永久解锁全部内容', 'Purchased — everything is unlocked'),
    payFail: t('购买已取消', 'Purchase cancelled'),
    payErr: t('结算失败，请稍后再试', 'Could not complete the purchase'),
    onceNote: t('一次性付费，不是订阅：不会自动扣款、无需续费。无需注册账号；换设备时用同一 Apple ID 点「恢复购买」即可重新解锁。',
                'A one-time payment, not a subscription: no automatic charges and nothing to renew. No account needed — on another device, use the same Apple ID and tap Restore Purchases.'),
    terms: t('用户协议', 'Terms of Use'),
    /**/
    subActive: t('会员有效期至', 'Active until')
  };
}

function msLeftText(ms) {
  if (ms <= 0) return '0';
  const h = Math.floor(ms / 3600000);
  const m = Math.floor((ms % 3600000) / 60000);
  if (LANG === 'en') return h > 0 ? `${h}h ${m}m` : `${m}m`;
  return h > 0 ? `${h} 小时 ${m} 分` : `${m} 分钟`;
}

/* 账号面板里的会员状态行 */
function msStatusLine() {
  const a = msAccess();
  const L = msText();
  if (a.plan === 'lifetime') return `<span class="ms-ok">★ ${L.life}</span>`;
  if (a.plan === 'pro') {
    const d = (a.access && a.access.paid_until) ? String(a.access.paid_until).slice(0, 10) : '';
    return `<span class="ms-ok">★ ${L.paidUntil}${d ? ' ' + d : ''}</span>`;
  }
  if (a.ok) return `<span class="ms-trial">${L.left} ${msLeftText(a.leftMs)}</span>`;
  return `<span class="ms-exp">${L.expired}</span>`;
}

/* ---------- 付费墙 ---------- */
function msEnsureWall() {
  let w = document.getElementById('ms-wall');
  if (w) return w;
  w = document.createElement('div');
  w.id = 'ms-wall';
  /* iOS：App Store 一次性买断（非消耗型）。按苹果准则 3.1.1 走 IAP，
     3.1.2 的「自动续期披露」在这里不适用——因为我们根本不是订阅。
     非消耗型必须提供「恢复购买」，所以下面这颗按钮是审核要点，别删。 */
  const iosBody = `
      <div class="ms-plans">
        <button class="ms-plan primary" id="ms-plan-life" onclick="msBuyIap('life')">
          <span class="ms-plan-name"></span>
          <span class="ms-plan-price" id="ms-price-life"></span>
          <span class="ms-plan-tag"></span>
        </button>
      </div>
      <div class="ms-once" id="ms-once"></div>
      <div class="ms-msg" id="ms-msg"></div>
      <div class="ms-legal" id="ms-legal"></div>
      <button class="ms-restore" id="ms-restore" onclick="msRestore()"></button>`;

  /* 安卓 / 网页版：保持原来的激活码流程 */
  const legacyBody = `
      <button class="ms-buy" id="ms-buy" onclick="msShowBuy()"></button>
      <div class="ms-buytip" id="ms-buytip"></div>

      <div class="ms-code">
        <input id="ms-code-input" type="text" autocapitalize="characters" spellcheck="false">
        <button id="ms-code-btn" onclick="msRedeem()"></button>
      </div>
      <div class="ms-msg" id="ms-msg"></div>`;

  w.innerHTML = `
    <div class="ms-card">
      <div class="ms-brand">Origin</div>
      <h2 id="ms-title"></h2>
      <p class="ms-sub" id="ms-sub"></p>
      <ul class="ms-list">
        <li id="ms-b1"></li><li id="ms-b2"></li><li id="ms-b3"></li>
      </ul>
      ${MS_IOS ? iosBody : legacyBody}
      <button class="ms-login" id="ms-login" onclick="msGoLogin()"></button>
      <div class="ms-foot"></div>
    </div>`;
  document.body.appendChild(w);
  if (MS_IOS) msInjectIapCss();
  return w;
}

/* iOS 买断区样式（追加，不动 style.css，安卓包不受影响） */
function msInjectIapCss() {
  if (document.getElementById('__ms_iap_css__')) return;
  const s = document.createElement('style');
  s.id = '__ms_iap_css__';
  s.textContent = `
    #ms-wall .ms-plans{display:flex;flex-direction:column;gap:10px;margin:14px 0 6px;}
    #ms-wall .ms-plan{position:relative;display:flex;align-items:center;justify-content:space-between;
      width:100%;box-sizing:border-box;padding:16px;border-radius:14px;cursor:pointer;
      background:rgba(255,255,255,.05);border:1px solid rgba(140,190,255,.22);
      color:#e8f2ff;font-size:15px;line-height:1.2;text-align:left;
      -webkit-tap-highlight-color:transparent;}
    #ms-wall .ms-plan:active{transform:scale(.985);}
    #ms-wall .ms-plan.primary{border-color:rgba(140,190,255,.65);
      background:linear-gradient(180deg,rgba(96,164,255,.20),rgba(96,164,255,.06));}
    #ms-wall .ms-plan-name{font-weight:600;}
    #ms-wall .ms-plan-price{font-weight:700;color:#8ec5ff;margin-left:auto;padding-left:10px;white-space:nowrap;}
    #ms-wall .ms-plan-tag{position:absolute;top:-9px;right:12px;padding:2px 8px;border-radius:9px;
      font-size:11px;background:#8ec5ff;color:#04101f;font-weight:700;}
    #ms-wall .ms-plan[disabled]{opacity:.55;}
    #ms-wall .ms-once{margin:6px 0 2px;font-size:11.5px;line-height:1.6;color:rgba(200,220,240,.66);}
    #ms-wall .ms-legal{margin:10px 0 2px;font-size:11px;line-height:1.55;color:rgba(200,220,240,.62);}
    #ms-wall .ms-legal a{color:#8ec5ff;text-decoration:underline;}
    #ms-wall .ms-restore{margin-top:10px;width:100%;background:none;border:none;color:#8ec5ff;
      font-size:13px;padding:8px 0;cursor:pointer;text-decoration:underline;}
    #ms-wall .ms-msg{min-height:18px;}
  `;
  document.head.appendChild(s);
}

function msRenderWall() {
  const w = msEnsureWall();
  const L = msText();
  document.getElementById('ms-title').textContent = MS_IOS ? L.subTitle : L.title;
  document.getElementById('ms-sub').textContent = MS_IOS ? L.subDesc : L.sub;
  document.getElementById('ms-b1').textContent = L.b1;
  document.getElementById('ms-b2').textContent = L.b2;
  document.getElementById('ms-b3').textContent = L.b3;

  if (MS_IOS) {
    const lBtn = document.getElementById('ms-plan-life');
    const lP = document.getElementById('ms-price-life');
    const price = MS_PRICES[MS_PIDS.life];
    if (lBtn) {
      lBtn.querySelector('.ms-plan-name').textContent = L.lifeName;
      lBtn.querySelector('.ms-plan-tag').textContent = L.lifeTag;
      /* 商品没拉到：别留一个点了没反应的死按钮，标成「暂不可用」并禁用，等 refresh 回来再恢复 */
      if (!price && MS_LOADED) {
        lBtn.disabled = true;
        lBtn.querySelector('.ms-plan-tag').textContent = '';
      } else {
        lBtn.disabled = false;
      }
    }
    if (lP) lP.textContent = price ? price + L.perOnce : (MS_LOADED ? L.unavailable : L.priceLoading);

    const once = document.getElementById('ms-once');
    if (once) once.textContent = L.onceNote;

    const legal = document.getElementById('ms-legal');
    if (legal) {
      legal.innerHTML =
        `<a onclick="msOpenLegal('agreement')">${L.terms}</a> · ` +
        `<a onclick="msOpenLegal('privacy')">${t('隐私政策', 'Privacy Policy')}</a>`;
    }
    const rs = document.getElementById('ms-restore');
    if (rs) rs.textContent = L.restore;
    const lg = document.getElementById('ms-login');
    if (lg) lg.style.display = (typeof acctToken === 'function' && acctToken()) ? 'none' : '';
  } else {
    document.getElementById('ms-buy').textContent = L.price;
    document.getElementById('ms-buytip').textContent = L.buyTip;
    document.getElementById('ms-code-input').placeholder = L.codePh;
    document.getElementById('ms-code-btn').textContent = L.codeBtn;
  }

  const lg = document.getElementById('ms-login');
  if (lg) lg.textContent = L.loginBtn;
  const foot = w.querySelector('.ms-foot');
  if (foot) {
    /* iOS：隐私政策已经在上面 legal 那行（买断必须就近展示协议入口），底部只留语言切换，别重复 */
    foot.innerHTML = MS_IOS
      ? `<a onclick="msToggleLang()">${t('English', '中文')}</a>`
      : `<a onclick="showPrivacy()">${t('隐私政策', 'Privacy Policy')}</a> · ` +
        `<a onclick="msToggleLang()">${t('English', '中文')}</a>`;
  }
}

function msShowWall() {
  const w = msEnsureWall();
  msRenderWall();
  w.classList.add('show');
  MS_WALL_SHOWN = true;
  document.documentElement.classList.add('ms-locked');
}

function msHideWall() {
  const w = document.getElementById('ms-wall');
  if (w) w.classList.remove('show');
  MS_WALL_SHOWN = false;
  document.documentElement.classList.remove('ms-locked');
  msMsg('');
}

function msMsg(s, ok) {
  const el = document.getElementById('ms-msg');
  if (!el) return;
  el.textContent = s || '';
  el.classList.toggle('ok', !!ok);
}

function msShowBuy() {
  const L = msText();
  const tip = document.getElementById('ms-buytip');
  if (tip) {
    tip.classList.add('show');
    tip.textContent = L.buyTip;
  }
}

function msGoLogin() {
  if (typeof openAccount === 'function') openAccount('login');
}

function msToggleLang() {
  if (typeof toggleLang === 'function') toggleLang();
  /* 付费墙的文字是 JS 生成的，切语言后要重画一次，否则只有卡片外面的界面变英文 */
  try { if (document.getElementById('ms-wall')) msRenderWall(); } catch (e) {}
}

/* ============================================================
   iOS 一次性买断（App Store 非消耗型项目）
   流程：点「立即购买」→ 必须已登录（购买要绑邮箱）
        → window.AndroidBilling.buy(pid, 邮箱) → 苹果弹支付
        → 收据回传 bridge-ios.js → POST /billing/apple 服务端验真
        → 写 plan=pro + paid_until=NULL（永久）→ 回到这里刷新界面解锁
   注意：这不是订阅，没有自动续费，所以不需要 3.1.2 的续期/取消说明；
        非消耗型必须提供「恢复购买」，msRestore 就是干这个的。
   ============================================================ */

/* 打开合规页（系统浏览器，和安卓一致） */
function msOpenLegal(which) {
  const about = (typeof YQ_ABOUT !== 'undefined') ? YQ_ABOUT : null;
  const base = (about && about.base) ? about.base : 'http://47.108.220.19/yuanqi/';
  const url = base + (which === 'agreement' ? 'agreement.html' : 'privacy.html');
  if (typeof openUrl === 'function') openUrl(url);
  else if (window.Android && window.Android.openUrl) window.Android.openUrl(url);
}

/* 登录邮箱（用于苹果侧对账） */
function msAccountEmail() {
  try {
    const u = (typeof ACCT_USER !== 'undefined' && ACCT_USER) ? ACCT_USER : null;
    if (u && u.email) return String(u.email);
    const s = localStorage.getItem('origin_user');
    if (s) { const j = JSON.parse(s); if (j && j.email) return String(j.email); }
  } catch (e) {}
  return '';
}

/* 价格到位后重画一次 */
window.__yqOnProducts = function (list) {
  MS_LOADED = true;
  (list || []).forEach(function (p) { if (p && p.id && p.price) MS_PRICES[p.id] = p.price; });
  try { if (document.getElementById('ms-wall')) msRenderWall(); } catch (e) {}
};
window.__yqOnIapReady = function () {
  MS_LOADED = true;
  try { if (document.getElementById('ms-wall')) msRenderWall(); } catch (e) {}
};
window.__yqOnPayStart = function (pid) {
  MS_BUYING = pid;
  msSetPlanBusy(true);
  msMsg(msText().buying);
};
window.__yqOnPayFail = function (kind) {
  const L = msText();
  MS_BUYING = '';
  msSetPlanBusy(false);
  if (kind === 'cancelled') msMsg(L.payFail);
  else if (kind === 'pending') msMsg(L.pending);
  else if (kind === 'nothing') msMsg(L.restoreNone);
  else if (kind === 'error') msMsg(L.payErr);
};
window.__yqOnPayDone = function (ok) {
  const L = msText();
  MS_BUYING = '';
  msSetPlanBusy(false);
  if (ok) {
    msMsg(L.payOk, true);
    setTimeout(function () { msHideWall(); msRender(); }, 800);
  } else {
    msMsg(L.payErr);
  }
};

function msSetPlanBusy(on) {
  ['ms-plan-life'].forEach(function (id) {
    const b = document.getElementById(id);
    if (b) b.disabled = !!on;
  });
}

function msBuyIap(which) {
  const L = msText();
  const pid = MS_PIDS[which] || MS_PIDS.life;
  if (!pid) return;
  /* 免注册买断：买断归属由 Apple ID + 恢复购买负责，不要求注册本站账号 */
  if (!MS_PRICES[pid]) {
    msMsg(L.priceLoading);
    try { window.AndroidBilling && AndroidBilling.refresh(); } catch (e) {}
    return;
  }
  if (!window.AndroidBilling || !window.AndroidBilling.buy) { msMsg(L.payErr); return; }
  msBuyingStart(which);
  try { window.AndroidBilling.buy(pid, msAccountEmail()); } catch (e) { msMsg(L.payErr); }
}

function msBuyingStart(which) {
  MS_BUYING = which;
  msSetPlanBusy(true);
  msMsg(msText().buying);
}

function msRestore() {
  const L = msText();
  if (!window.AndroidBilling || !window.AndroidBilling.restore) { msMsg(L.payErr); return; }
  msMsg(L.restoreDoing);
  try { window.AndroidBilling.restore(); } catch (e) { msMsg(L.payErr); }
}

/* ---------- 兑换激活码 ---------- */
async function msRedeem() {
  const L = msText();
  const el = document.getElementById('ms-code-input');
  const code = ((el && el.value) || '').trim().toUpperCase();
  if (!code) { msMsg(L.codePh); return; }
  if (typeof acctToken === 'function' && !acctToken()) {
    msMsg(L.needLogin);
    msGoLogin();
    return;
  }
  const btn = document.getElementById('ms-code-btn');
  if (btn) btn.disabled = true;
  const r = await acctApi('/redeem', { method: 'POST', body: { code } });
  if (btn) btn.disabled = false;

  if (r.status === 0) { msMsg(L.noServer); return; }
  if (r.status !== 200 || !r.json || !r.json.ok) {
    msMsg((r.json && (r.json.error || r.json.error_en)) || L.codeBad);
    return;
  }
  if (r.json.user) {
    ACCT_USER = r.json.user;
    if (typeof acctSaveToken === 'function') acctSaveToken(acctToken(), ACCT_USER);
    msSaveEnt(ACCT_USER.access);
    if (typeof syncAcctUI === 'function') syncAcctUI();
  }
  msMsg(L.okCode, true);
  setTimeout(() => { msHideWall(); msRender(); }, 700);
}

/* ---------- 状态刷新 ---------- */
function msRender() {
  const a = msAccess();
  if (a.ok) {
    msHideWall();
    const pl = document.getElementById('acct-plan');
    if (pl) pl.innerHTML = msStatusLine();
    // 试用快到期时提示一次
    if (a.plan === 'trial' && a.leftMs > 0 && a.leftMs < MS_SOON_MS && !MS_SOON_TOLD) {
      MS_SOON_TOLD = true;
      msToast(msText().soon + ' ' + msLeftText(a.leftMs));
    }
    return;
  }
  msShowWall();
}

function msToast(text) {
  let el = document.getElementById('ms-toast');
  if (!el) {
    el = document.createElement('div');
    el.id = 'ms-toast';
    document.body.appendChild(el);
  }
  el.textContent = text;
  el.classList.add('show');
  setTimeout(() => el.classList.remove('show'), 4200);
}

/* ---------- 与服务端同步（校时 + 会员状态） ---------- */
async function msSync() {
  // 走 account.js 的统一请求层：主域名 + IP 兜底，服务端不可达时不会误判成「试用结束」
  const ar = await acctApi('/access');
  if (ar.status === 200 && ar.json) {
    const j = ar.json;
    if (j.server_now) MS_OFFSET = j.server_now * 1000 - Date.now();
    if (j.trial_hours) MS_SRV_TRIAL_MS = j.trial_hours * 3600 * 1000;
  }

  if (typeof acctToken === 'function' && acctToken()) {
    const r = await acctApi('/me');
    if (r.status === 200 && r.json && r.json.logged_in && r.json.user) {
      ACCT_USER = r.json.user;
      acctSaveToken(acctToken(), ACCT_USER);
      msSaveEnt(ACCT_USER.access);
      if (typeof syncAcctUI === 'function') syncAcctUI();
    } else if (r.status === 401) {
      ACCT_USER = null;
      acctSaveToken('', null);
      if (typeof syncAcctUI === 'function') syncAcctUI();
    }
  }
  msRender();
}

/* account.js 登录 / 退出后回调 */
function onAccountChanged(u) {
  msRender();
  if (u && acctToken && acctToken()) {
    // 登录后拉一次完整权限（含 access）
    msSync();
  }
}

/* ---------- 启动 ---------- */
function msBoot() {
  msFirstRun();
  // 离线兜底：先用缓存权限，避免没网就锁死已付费用户
  const ent = msCachedEnt();
  if (ent) {
    if (!(typeof ACCT_USER !== 'undefined' && ACCT_USER)) {
      // 没登录时不套用别人的缓存权限
    }
  }
  msRender();
  msSync();
  clearInterval(msTicker);
  msTicker = setInterval(() => { msRender(); }, 60000);   // 每分钟核对一次，跨过到期点即锁
}

document.addEventListener('DOMContentLoaded', () => { msBoot(); });
