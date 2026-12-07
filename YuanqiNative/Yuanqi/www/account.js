/* ============ 账号系统：注册 / 登录 / 退出 ============
   设计与交互沿用寰宇同辰的账号面板：遮罩卡片 + 页签（登录 / 注册）+ 邮箱密码 +
   主按钮 + 合规页脚（隐私政策 / 用户协议 / 备案号），配色改成 Origin 的深蓝冰蓝。

   后端：server/yuanqi_api.py（Flask + SQLite），接口
     POST /register {email, password} → {token, user}
     POST /login    {email, password} → {token, user}
     POST /logout   (X-Token)         → {ok}
     GET  /me       (X-Token)         → {logged_in, user}

   ★ 部署后把 YQ_API 改成真实地址（nginx 反代到 127.0.0.1:8113）：
     正式环境务必走 https，别用明文 http 传密码。
   ============================================================ */
const YQ_API = 'https://99hpwo.com/yuanqi/api';
/* 备用直连（域名解析不到 / 证书有问题时兜底；仍是同一台服务器） */
const YQ_API_BAK = 'http://47.108.220.19/yuanqi/api';

const ACCT_TOKEN_KEY = 'origin_token';
const ACCT_USER_KEY = 'origin_user';
let ACCT_USER = null;
let ACCT_TAB = 'login';
let acctBusy = false;

/* ---------- 本地凭证 ---------- */
function acctToken() {
  try { return localStorage.getItem(ACCT_TOKEN_KEY) || ''; } catch (e) { return ''; }
}
function acctSaveToken(t, user) {
  try {
    if (t) localStorage.setItem(ACCT_TOKEN_KEY, t); else localStorage.removeItem(ACCT_TOKEN_KEY);
    if (user) localStorage.setItem(ACCT_USER_KEY, JSON.stringify(user)); else localStorage.removeItem(ACCT_USER_KEY);
  } catch (e) {}
}
function acctCachedUser() {
  try { const s = localStorage.getItem(ACCT_USER_KEY); return s ? JSON.parse(s) : null; } catch (e) { return null; }
}

/* ---------- 网络层：统一返回 {status, json}，网络失败 status=0 ---------- */
/* iOS 包会自动带上 X-Platform: ios —— 服务端据此把免费试用给到 3 天
   （安卓 / 网页版仍是 24 小时，见 server/yuanqi_api.py 的 trial_hours()） */
let ACCT_PLATFORM = (typeof window !== 'undefined' && window.__billingPlatform === 'apple') ? 'ios' : 'android';

async function acctOnce(base, path, opt) {
  opt = opt || {};
  const headers = { 'Content-Type': 'application/json', 'X-Platform': ACCT_PLATFORM };
  const tk = acctToken();
  if (tk) headers['X-Token'] = tk;
  try {
    const r = await fetch(base.replace(/\/$/, '') + path, {
      method: opt.method || 'GET',
      headers,
      body: opt.body ? JSON.stringify(opt.body) : undefined,
      cache: 'no-store'
    });
    let json = null;
    try { json = await r.json(); } catch (e) {}
    return { status: r.status, json };
  } catch (e) {
    return { status: 0, json: null };
  }
}

async function acctApi(path, opt) {
  const r = await acctOnce(YQ_API, path, opt);
  if (r.status !== 0) return r;
  // 主域名不通（DNS / 证书 / CDN）→ 用 IP 直连再试一次，别让人以为「没网」
  return await acctOnce(YQ_API_BAK, path, opt);
}

/* ---------- 文案（随 APP 语言） ---------- */
function acctText() {
  return {
    titleLogin: t('登录', 'Log in'),
    titleReg: t('注册', 'Sign up'),
    descLogin: t('登录后可在多台设备上保存你的学习账号', 'Sign in to keep your account across devices'),
    descReg: t('用邮箱注册，无需手机号；我们只保存邮箱和密码哈希',
      'Sign up with an email — no phone number. We store only your email and a password hash.'),
    tabLogin: t('登录', 'Log in'),
    tabReg: t('注册', 'Sign up'),
    emailPh: t('邮箱地址', 'Email address'),
    pwdPh: t('密码（至少 6 位）', 'Password (6+ characters)'),
    goLogin: t('登录', 'Log in'),
    goReg: t('创建账号', 'Create account'),
    busy: t('请稍候…', 'Please wait…'),
    forgot: t('忘记密码？', 'Forgot password?'),
    forgotTip: t('请用注册邮箱发信到 9496352@qq.com，我们会协助重置。',
      'Email 9496352@qq.com from your registered address and we will help you reset it.'),
    emailBad: t('邮箱格式不对', 'That email address looks invalid'),
    pwdShort: t('密码至少 6 位', 'Password must be at least 6 characters'),
    noServer: t('连不上服务器，请检查网络后重试', 'Cannot reach the server — check your connection and try again'),
    badResp: t('登录失败，请稍后重试', 'Sign-in failed, please try again'),
    loginOk: t('已登录', 'Signed in'),
    regOk: t('注册成功，已登录', 'Account created — you are signed in'),
    logoutOk: t('已退出登录', 'Signed out'),
    signedAs: t('当前账号', 'Signed in as'),
    joined: t('注册时间', 'Joined'),
    signOut: t('退出登录', 'Sign out'),
    close: t('关闭', 'Close'),
    legal: t('注册即表示同意', 'By signing up you agree to our'),
    privacy: t('隐私政策', 'Privacy Policy'),
    terms: t('用户协议', 'Terms of Service'),
    justBrowse: t('先随便看看', 'Just browsing')
  };
}

/* ---------- 面板 DOM ---------- */
function ensureAcctPanel() {
  let m = document.getElementById('acct-mask');
  if (m) return m;
  m = document.createElement('div');
  m.id = 'acct-mask';
  m.className = 'acct-mask';
  m.onclick = (e) => { if (e.target === m) closeAccount(); };
  m.innerHTML = `
    <div class="acct-box">
      <h3 id="acct-title"></h3>
      <div class="acct-desc" id="acct-desc"></div>

      <div id="acct-form">
        <div class="acct-tabs">
          <button id="acct-tab-login" onclick="setAcctTab('login')"></button>
          <button id="acct-tab-reg" onclick="setAcctTab('reg')"></button>
        </div>
        <input id="acct-email" type="email" inputmode="email" autocomplete="email" autocapitalize="off" spellcheck="false">
        <input id="acct-pwd" type="password" autocomplete="current-password">
        <button class="acct-go" id="acct-go" onclick="submitAcct()"></button>
        <button class="acct-link" id="acct-forgot" onclick="acctForgot()"></button>
        <div class="acct-msg" id="acct-msg"></div>
      </div>

      <div id="acct-signed" style="display:none">
        <div class="acct-user" id="acct-user"></div>
        <button class="acct-act" id="acct-signout" onclick="doSignOut()"></button>
        <button class="acct-act" onclick="closeAccount()"></button>
      </div>

      <div class="acct-plan" id="acct-plan"></div>
      <div class="acct-legal" id="acct-legal"></div>
    </div>`;
  document.body.appendChild(m);
  return m;
}

/* ---------- 打开 / 关闭 ---------- */
function openAccount(tab) {
  const m = ensureAcctPanel();
  if (tab) ACCT_TAB = tab;
  syncAcctUI();
  m.classList.add('show');
  if (!ACCT_USER) {
    const e = document.getElementById('acct-email');
    if (e && !e.value) setTimeout(() => { try { e.focus(); } catch (_) {} }, 260);
  }
}

function closeAccount() {
  const m = document.getElementById('acct-mask');
  if (m) m.classList.remove('show');
  acctMsg('');
}

/* ---------- 界面状态 ---------- */
function syncAcctUI() {
  const m = ensureAcctPanel();
  const L = acctText();
  const signed = !!ACCT_USER;
  const tabReg = ACCT_TAB === 'reg';

  document.getElementById('acct-title').textContent = signed ? L.signedAs : (tabReg ? L.titleReg : L.titleLogin);
  document.getElementById('acct-desc').textContent = signed ? '' : (tabReg ? L.descReg : L.descLogin);
  document.getElementById('acct-form').style.display = signed ? 'none' : 'block';
  document.getElementById('acct-signed').style.display = signed ? 'block' : 'none';

  document.getElementById('acct-tab-login').textContent = L.tabLogin;
  document.getElementById('acct-tab-reg').textContent = L.tabReg;
  document.getElementById('acct-tab-login').classList.toggle('on', !tabReg);
  document.getElementById('acct-tab-reg').classList.toggle('on', tabReg);

  document.getElementById('acct-email').placeholder = L.emailPh;
  document.getElementById('acct-pwd').placeholder = L.pwdPh;
  document.getElementById('acct-go').textContent = tabReg ? L.goReg : L.goLogin;
  document.getElementById('acct-forgot').textContent = L.forgot;
  document.getElementById('acct-signout').textContent = L.signOut;
  document.getElementById('acct-signed').querySelectorAll('.acct-act')[1].textContent = L.close;

  if (signed) {
    const u = ACCT_USER;
    const joined = u.created_at ? String(u.created_at).slice(0, 10) : '';
    document.getElementById('acct-user').innerHTML =
      `<b>${(u.email || '').replace(/[<>&]/g, '')}</b>` +
      (joined ? `<br>${L.joined} ${joined}` : '');
  }

  document.getElementById('acct-legal').innerHTML =
    `${L.legal} <a onclick="showPrivacy()">${L.privacy}</a> · <a onclick="openUrl(YQ_ABOUT.base+'agreement.html')">${L.terms}</a>` +
    `<span class="legal-icp">${PRIVACY_ICP}</span>`;

  const btn = document.getElementById('acct-btn');
  if (btn) btn.classList.toggle('on', signed);

  // 会员 / 试用状态（membership.js 提供；未加载时留空）
  const planEl = document.getElementById('acct-plan');
  if (planEl) {
    planEl.innerHTML = (typeof msStatusLine === 'function') ? msStatusLine() : '';
    planEl.style.display = planEl.innerHTML ? 'block' : 'none';
  }
}

function setAcctTab(tab) {
  ACCT_TAB = (tab === 'reg') ? 'reg' : 'login';
  acctMsg('');
  syncAcctUI();
}

function acctMsg(msg, ok) {
  const el = document.getElementById('acct-msg');
  if (!el) return;
  el.textContent = msg || '';
  el.classList.toggle('ok', !!ok);
}

function acctForgot() { acctMsg(acctText().forgotTip); }

/* ---------- 提交：注册走 /register，登录走 /login ---------- */
async function submitAcct() {
  if (acctBusy) return;
  const L = acctText();
  const email = (document.getElementById('acct-email').value || '').trim().toLowerCase();
  const pwd = document.getElementById('acct-pwd').value || '';
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) { acctMsg(L.emailBad); return; }
  if (pwd.length < 6) { acctMsg(L.pwdShort); return; }

  const go = document.getElementById('acct-go');
  const label = go.textContent;
  acctBusy = true; go.disabled = true; go.textContent = L.busy; acctMsg('');

  const path = (ACCT_TAB === 'reg') ? '/register' : '/login';
  const r = await acctApi(path, { method: 'POST', body: { email, password: pwd } });

  acctBusy = false; go.disabled = false; go.textContent = label;

  if (r.status === 0) { acctMsg(L.noServer); return; }
  if (!r.json || !r.json.token) {
    // 服务端给的原因更准（邮箱已注册 / 密码不对 / 格式问题），直接显示
    acctMsg((r.json && (r.json.error_en || r.json.error)) || L.badResp);
    return;
  }
  acctSaveToken(r.json.token, r.json.user || { email });
  ACCT_USER = r.json.user || { email };
  document.getElementById('acct-pwd').value = '';
  syncAcctUI();
  acctMsg(ACCT_TAB === 'reg' ? L.regOk : L.loginOk, true);
  if (typeof onAccountChanged === 'function') onAccountChanged(ACCT_USER);
}

async function doSignOut() {
  const L = acctText();
  await acctApi('/logout', { method: 'POST' });
  acctSaveToken('', null);
  ACCT_USER = null;
  syncAcctUI();
  acctMsg(L.logoutOk, true);
  if (typeof onAccountChanged === 'function') onAccountChanged(null);
}

/* ---------- 启动：恢复登录态（静默校验 token） ---------- */
async function acctBoot() {
  const cached = acctCachedUser();
  if (cached && acctToken()) { ACCT_USER = cached; }
  syncAcctUI();
  if (!acctToken()) return;
  const r = await acctApi('/me');
  if (r.status === 200 && r.json) {
    if (r.json.logged_in && r.json.user) {
      ACCT_USER = r.json.user;
      acctSaveToken(acctToken(), ACCT_USER);
    } else {
      ACCT_USER = null;
      acctSaveToken('', null);
    }
  } else if (r.status === 401 || r.status === 403) {
    // 凭证失效：清掉本地，避免一直显示"已登录"却什么都做不了
    ACCT_USER = null;
    acctSaveToken('', null);
  }
  syncAcctUI();
}

document.addEventListener('DOMContentLoaded', () => { acctBoot(); setTimeout(acctBoot, 1200); });
