/* ============ 会员 / 试用（免注册 · Apple ID 即账号）============
   规则：
     · 免注册：下载即用，首次打开起免费试用全功能 3 天（本地计时）
     · 试用到期后显示付费墙，锁定内容
     · 解锁方式只有一种：App Store 一次性买断（非消耗型内购 yuanqi.lifetime）
       权威来源是 Apple 的 Transaction.currentEntitlements，原生在启动 / 购买成功
       / 恢复购买后注入 window.__yqLifetime，换设备用同一 Apple ID「恢复购买」找回
       **没有订阅、没有自动续费**，苹果准则里属于「非消耗型项目」
     · 免注册：不设网站账号，不收邮箱与密码；解锁仅通过 App Store 内购
   依赖：lang.js（t）、bridge-ios.js（window.YQBilling）、原生注入的 __yqLifetime
   ================================================= */
const MS_FIRST_KEY = 'origin_first_run';   // 首次打开时间（毫秒）
const MS_TRIAL_MS  = 72 * 3600 * 1000;     // iOS 3 天免费试用
const MS_SOON_MS   = 3 * 3600 * 1000;      // 剩余不足 3 小时提示一次

/* iOS 内购商品：一次性买断（非消耗型 / Non-Consumable），与 App Store Connect 建的一致
   （bridge-ios.js 里也有一份 IOS_PIDS，改的时候两处一起改） */
const MS_PIDS = { life: 'yuanqi.lifetime' };
let MS_PRICES = {};         // pid -> 本地化价格字符串
let MS_BUYING = '';         // 正在购买的商品 id
let MS_LOADED = false;      // App Store 商品是否已拉取（决定「价格获取中」还是「暂不可用」）

let MS_LIFETIME = false;    // StoreKit 买断状态（由原生写入）
let MS_WALL_SHOWN = false;
let MS_SOON_TOLD = false;
let msTicker = null;

function msNow() { return Date.now(); }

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

function msCachedEnt() { return null; }

/* ---------- 权限判定：StoreKit 买断 > 本地试用 ----------
   买断的权威是 Apple 的 Transaction.currentEntitlements，
   原生在启动 / 购买成功后写入 window.__yqLifetime。不依赖任何自建账号。 */
function msAccess() {
  if (MS_LIFETIME === true || window.__yqLifetime === true) {
    return { ok: true, plan: 'lifetime', leftMs: 0, src: 'storekit' };
  }
  const left = Math.max(0, msFirstRun() + MS_TRIAL_MS - msNow());
  if (left > 0) return { ok: true, plan: 'trial', leftMs: left, src: 'local' };
  return { ok: false, plan: 'expired', leftMs: 0, src: 'local' };
}

/* 原生查询 StoreKit 权益后回调（启动 / 购买 / 恢复购买都会触发） */
window.__yqOnLifetime = function (unlocked) {
  MS_LIFETIME = unlocked === true;
  window.__yqLifetime = MS_LIFETIME;
  try { msRender(); } catch (e) {}
};

/* ---------- 文案 ---------- */
function msText() {
  return {
    title: t('试用已结束', 'Free trial ended'),
    sub: t('源起提供 3 天全功能免费试用，无需注册。开通后可无限使用全部内容。',
           'Origin includes a 3-day full-feature trial with no sign-up. Activate to keep exploring everything.'),
    b1: t('全部元素、分子、太阳系内容', 'Every element, molecule and solar-system scene'),
    b2: t('持续更新，无广告、无内购弹窗', 'Ongoing updates — no ads, no purchase prompts'),
    b3: t('无需注册，下载即用', 'No sign-up needed — just download and use'),
    left: t('试用剩余', 'Trial left'),
    life: t('永久会员', 'Lifetime access'),
    expired: t('试用已结束', 'Trial ended'),
    soon: t('试用还剩', 'Trial ends in'),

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
    terms: t('用户协议', 'Terms of Use')
  };
}

function msLeftText(ms) {
  if (ms <= 0) return '0';
  const h = Math.floor(ms / 3600000);
  const m = Math.floor((ms % 3600000) / 60000);
  if (LANG === 'en') return h > 0 ? `${h}h ${m}m` : `${m}m`;
  return h > 0 ? `${h} 小时 ${m} 分` : `${m} 分钟`;
}

/* 会员状态行（仅用于自助排查，界面不再有账号面板） */
function msStatusLine() {
  const a = msAccess();
  const L = msText();
  if (a.plan === 'lifetime') return `<span class="ms-ok">★ ${L.life}</span>`;
  if (a.ok) return `<span class="ms-trial">${L.left} ${msLeftText(a.leftMs)}</span>`;
  return `<span class="ms-exp">${L.expired}</span>`;
}

/* ---------- 付费墙 ---------- */
function msEnsureWall() {
  let w = document.getElementById('ms-wall');
  if (w) return w;
  w = document.createElement('div');
  w.id = 'ms-wall';
  /* App Store 一次性买断（非消耗型），通过 IAP 完成。
     本产品不是订阅，因此不涉及自动续期披露。
     非消耗型商品提供「恢复购买」入口，供用户在换机或重装后找回已购权益。 */
  w.innerHTML = `
    <div class="ms-card">
      <div class="ms-brand">Origin</div>
      <h2 id="ms-title"></h2>
      <p class="ms-sub" id="ms-sub"></p>
      <ul class="ms-list">
        <li id="ms-b1"></li><li id="ms-b2"></li><li id="ms-b3"></li>
      </ul>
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
      <button class="ms-restore" id="ms-restore" onclick="msRestore()"></button>
      <div class="ms-foot"></div>
    </div>`;
  document.body.appendChild(w);
  msInjectIapCss();
  return w;
}

/* 买断区样式（追加，不动 style.css） */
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
  document.getElementById('ms-title').textContent = L.subTitle;
  document.getElementById('ms-sub').textContent = L.subDesc;
  document.getElementById('ms-b1').textContent = L.b1;
  document.getElementById('ms-b2').textContent = L.b2;
  document.getElementById('ms-b3').textContent = L.b3;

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
    /* 隐私政策走 App 内置页（离线可看、内容与包内实现永远一致）；
       用户协议是法务文本，仍打开官网页面。 */
    legal.innerHTML =
      `<a onclick="msOpenLegal('agreement')">${L.terms}</a> · ` +
      `<a onclick="showPrivacy()">${t('隐私政策', 'Privacy Policy')}</a>`;
  }
  const rs = document.getElementById('ms-restore');
  if (rs) rs.textContent = L.restore;

  const foot = w.querySelector('.ms-foot');
  if (foot) {
    /* 隐私政策已经在上面 legal 那行（买断必须就近展示协议入口），底部只留语言切换 */
    foot.innerHTML = `<a onclick="msToggleLang()">${t('English', '中文')}</a>`;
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

function msToggleLang() {
  if (typeof toggleLang === 'function') toggleLang();
  /* 付费墙的文字是 JS 生成的，切语言后要重画一次，否则只有卡片外面的界面变英文 */
  try { if (document.getElementById('ms-wall')) msRenderWall(); } catch (e) {}
}

/* ============================================================
   iOS 一次性买断（App Store 非消耗型项目）
   流程：点「立即购买」→ window.YQBilling.buy(pid) → 苹果弹支付
        → 原生在设备侧校验通过后立即结算交易
        → 原生用 currentEntitlements 计算权益，注入 window.__yqLifetime
        → 回到这里刷新界面解锁
   不设本站账号、不上传收据：解锁只认用户自己的 Apple ID。
   注意：这不是订阅，没有自动续费，所以不需要 3.1.2 的续期/取消说明；
        非消耗型必须提供「恢复购买」，msRestore 就是干这个的。
   ============================================================ */

/* 打开用户协议（系统浏览器）。隐私政策不在这里，直接走 App 内置页 showPrivacy()。 */
function msOpenLegal() {
  const about = (typeof YQ_ABOUT !== 'undefined') ? YQ_ABOUT : null;
  const base = (about && about.base) ? about.base : 'https://99hpwo.com/yuanqi/';
  const url = base + 'agreement.html';
  if (typeof openUrl === 'function') openUrl(url);
  else if (window.YQHost && window.YQHost.openUrl) window.YQHost.openUrl(url);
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
    try { window.YQBilling && YQBilling.refresh(); } catch (e) {}
    return;
  }
  if (!window.YQBilling || !window.YQBilling.buy) { msMsg(L.payErr); return; }
  msBuyingStart(which);
  /* 不需要邮箱：买断归属由 Apple ID 负责，恢复购买即可换机找回 */
  try { window.YQBilling.buy(pid, ''); } catch (e) { msMsg(L.payErr); }
}

function msBuyingStart(which) {
  MS_BUYING = which;
  msSetPlanBusy(true);
  msMsg(msText().buying);
}

function msRestore() {
  const L = msText();
  if (!window.YQBilling || !window.YQBilling.restore) { msMsg(L.payErr); return; }
  msMsg(L.restoreDoing);
  try { window.YQBilling.restore(); } catch (e) { msMsg(L.payErr); }
}

/* ---------- 状态刷新 ---------- */
function msRender() {
  const a = msAccess();
  if (a.ok) {
    msHideWall();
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

/* ---------- 状态刷新（不发网络请求：解锁只看 StoreKit + 本地试用） ---------- */
function msSync() {
  try {
    if (window.YQBilling && YQBilling.check) YQBilling.check();
  } catch (e) {}
  msRender();
}

/* ---------- 启动 ---------- */
function msBoot() {
  msFirstRun();
  msRender();
  msSync();
  clearInterval(msTicker);
  msTicker = setInterval(() => { msRender(); }, 60000);   // 每分钟核对一次，跨过到期点即锁
}

document.addEventListener('DOMContentLoaded', () => { msBoot(); });
