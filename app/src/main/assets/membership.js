/* ============ 会员 / 试用（24 小时）============
   规则：
     · 新用户首次打开起 24 小时全功能试用（本地计时 + 服务端按注册时间计时，取服务端为准）
     · 试用到期后显示付费墙，锁定内容；注册并开通后解锁
     · 开通方式：激活码（/redeem）或已开通账号登录；Google Play 内购走 /billing/ack（见 server 注释）
     · 测试账号 9496352@qq.com 由服务端标记 is_admin，永远解锁
   依赖：account.js（acctApi / acctToken / ACCT_USER / syncAcctUI）、lang.js（t）
   ================================================= */
const MS_FIRST_KEY = 'origin_first_run';   // 首次打开时间（毫秒）
const MS_ENT_KEY   = 'origin_ent';         // 最近一次服务端权限（离线兜底）
const MS_TRIAL_MS  = 24 * 3600 * 1000;     // 24 小时
const MS_SOON_MS   = 3 * 3600 * 1000;      // 剩余不足 3 小时提示一次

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

/* ---------- 权限判定：账号权限优先，其次本地试用 ---------- */
function msAccess() {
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
    sub: t('Origin 提供 24 小时全功能免费试用。开通后可无限使用全部内容。',
           'Origin includes a 24-hour full-feature trial. Activate to keep exploring everything.'),
    b1: t('全部元素、分子、太阳系内容', 'Every element, molecule and solar-system scene'),
    b2: t('持续更新，无广告、无内购弹窗', 'Ongoing updates — no ads, no purchase prompts'),
    b3: t('同一邮箱可多设备登录', 'Sign in on several devices with one email'),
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
    close: t('稍后再说', 'Not now')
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
  w.innerHTML = `
    <div class="ms-card">
      <div class="ms-brand">Origin</div>
      <h2 id="ms-title"></h2>
      <p class="ms-sub" id="ms-sub"></p>
      <ul class="ms-list">
        <li id="ms-b1"></li><li id="ms-b2"></li><li id="ms-b3"></li>
      </ul>
      <button class="ms-buy" id="ms-buy" onclick="msShowBuy()"></button>
      <div class="ms-buytip" id="ms-buytip"></div>

      <div class="ms-code">
        <input id="ms-code-input" type="text" autocapitalize="characters" spellcheck="false">
        <button id="ms-code-btn" onclick="msRedeem()"></button>
      </div>
      <div class="ms-msg" id="ms-msg"></div>

      <button class="ms-login" id="ms-login" onclick="msGoLogin()"></button>
      <div class="ms-foot"></div>
    </div>`;
  document.body.appendChild(w);
  return w;
}

function msRenderWall() {
  const w = msEnsureWall();
  const L = msText();
  document.getElementById('ms-title').textContent = L.title;
  document.getElementById('ms-sub').textContent = L.sub;
  document.getElementById('ms-b1').textContent = L.b1;
  document.getElementById('ms-b2').textContent = L.b2;
  document.getElementById('ms-b3').textContent = L.b3;
  document.getElementById('ms-buy').textContent = L.price;
  document.getElementById('ms-buytip').textContent = L.buyTip;
  document.getElementById('ms-code-input').placeholder = L.codePh;
  document.getElementById('ms-code-btn').textContent = L.codeBtn;
  document.getElementById('ms-login').textContent = L.loginBtn;
  const foot = w.querySelector('.ms-foot');
  if (foot) {
    foot.innerHTML = `<a onclick="showPrivacy()">${t('隐私政策', 'Privacy Policy')}</a> · ` +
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
