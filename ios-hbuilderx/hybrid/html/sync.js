/* ============ 讲课模式：多人同步 + 注册登录 + 聊天 ============
   服务器：ws://47.108.220.19/ptable_ws/（nginx 反代到 127.0.0.1:8010）
   流程：注册/登录 → 老师开课得房间码 / 学生输码进课堂 → 画面实时同步 → 聊天/举手
   ============================================================ */

const SYNC_WS_URL = 'ws://47.108.220.19/ptable_ws/';
let syncWs = null;
let syncRole = null;      // 'teacher' | 'student' | null
let syncName = null;      // 登录用户名
let syncRoom = null;      // 房间码
let syncConnected = false;
let syncStateTimer = null;
let lastSentView = '';
let chatLog = [];

window.__syncRole = null;   // 其他模块读取判断身份

// ---------- 底部栏第三按钮 ----------
function initSync() {
  const btn = document.getElementById('btn-sync');
  if (!btn) return;
  btn.addEventListener('click', openSyncPanel);
  // 自动重连
  setInterval(() => {
    if (syncRole && (!syncWs || syncWs.readyState > 1)) {
      connectWs(() => {
        // 重连后老师自动重新开课/学生重新进房
        if (syncRole === 'teacher') wsHello('teacher', { pass: '' });
        else if (syncRoom) wsHello('student', { room: syncRoom });
      });
    }
  }, 5000);
}

// ---------- WebSocket ----------
let __pingTimer = null;

function connectWs(onOpen) {
  try { if (syncWs) { syncWs.onclose = null; syncWs.close(); } } catch (e) {}
  syncWs = new WebSocket(SYNC_WS_URL);
  syncWs.onopen = () => {
    syncConnected = true;
    updateSyncBadge();
    if (onOpen) onOpen();
  };
  syncWs.onmessage = (e) => {
    let m = null;
    try { m = JSON.parse(e.data); } catch (err) { return; }
    handleSyncMsg(m);
  };
  syncWs.onclose = () => { syncConnected = false; updateSyncBadge(); };
  syncWs.onerror = () => { syncConnected = false; updateSyncBadge(); };
  // 心跳只挂一次（否则每次重连都叠加一个 interval）
  if (!__pingTimer) {
    __pingTimer = setInterval(() => {
      if (syncWs && syncWs.readyState === 1) wsSend({ type: 'ping' });
    }, 25000);
  }
}

function wsSend(obj) {
  if (syncWs && syncWs.readyState === 1) syncWs.send(JSON.stringify(obj));
}

function wsHello(role, extra) {
  wsSend(Object.assign({ type: 'hello', role, name: syncName }, extra));
}

// ---------- 消息处理 ----------
function handleSyncMsg(m) {
  switch (m.type) {
    case 'register_ok':
      syncPanelMsg('注册成功！' + (m.is_teacher ? '（教师身份）' : '（学生身份）'), '#69db7c');
      // 注册成功自动登录
      doLogin(__lastReg.u, __lastReg.p);
      break;
    case 'register_fail':
      syncPanelMsg('注册失败：' + m.msg, '#ff8787');
      break;
    case 'login_ok':
      syncRole = m.is_teacher ? 'teacher' : 'student';
      window.__syncRole = syncRole;
      syncName = m.name;
      syncPanelMsg('登录成功：' + m.name + (m.is_teacher ? '（教师）' : '（学生）'), '#69db7c');
      renderSyncPanel();
      break;
    case 'login_fail':
      syncPanelMsg('登录失败：' + m.msg, '#ff8787');
      break;
    case 'room_created':
      syncRoom = m.code;
      chatLog = [];
      renderSyncPanel();
      startStatePush();
      addChat('系统', 'sys', '课堂已开始，房间码 ' + m.code + '。学生输入房间码即可进入（免注册）。');
      addChat('系统', 'sys', '你切换元素/放大原子时，学生的画面会跟着你同步。');
      startRobot();
      updateSyncBadge();
      renderChatLog();
      break;
    case 'joined':
      syncRoom = m.code;
      chatLog = [];
      renderSyncPanel();
      addChat('系统', 'sys', '已进入课堂 ' + m.code + '，正在同步老师画面…');
      break;
    case 'error':
      syncPanelMsg(m.msg, '#ff8787');
      // 免注册试讲失败（连上服务器但开课被拒）→ 本地演示兜底
      if (window.__quickTrying) {
        window.__quickTrying = false;
        demoFallback();
      }
      break;
    case 'error':
      syncPanelMsg(m.msg, '#ff8787');
      break;
    case 'join':
      addChat('系统', 'sys', m.name + ' 进入了课堂（' + m.count + ' 人在线）');
      renderChatLog();
      break;
    case 'leave':
      addChat('系统', 'sys', m.name + ' 离开了（' + m.count + ' 人在线）');
      renderChatLog();
      break;
    case 'chat':
      addChat(m.from, m.role, m.text);
      renderChatLog();
      break;
    case 'raise':
      addChat('系统', 'sys', '✋ ' + m.from + ' 举手了！');
      renderChatLog();
      break;
    case 'state':
      if (syncRole === 'student') applyState(m);
      break;
    case 'closed':
      syncRoom = null;
      stopStatePush();
      addChat('系统', 'sys', m.msg);
      renderChatLog();
      break;
  }
}

// ---------- 老师端：状态采集与推送 ----------
function currentState() {
  // 优先取视图实时状态（atom/molecule/solar 有旋转缩放）
  const v = window.__viewInfo;
  if (currentLevel === 'table') return { level: 'table' };
  if (currentLevel === 'atom' && currentElement) {
    return Object.assign({ level: 'atom', el: currentElement.number },
      v ? { rotX: v.rotX, rotY: v.rotY, zoom: v.zoom } : {});
  }
  if (currentLevel === 'solar') {
    return Object.assign({ level: 'solar' },
      v ? { rotX: v.rotX, rotY: v.rotY, zoom: v.zoom } : {});
  }
  // nucleus/nucleon/quark 层由 pushLevel 时上报
  return null;
}

function startStatePush() {
  stopStatePush();
  syncStateTimer = setInterval(() => {
    if (syncRole !== 'teacher' || !syncConnected) return;
    if (currentLevel !== 'atom' && currentLevel !== 'molecule' && currentLevel !== 'solar') return; // 深层由切换时上报
    const s = currentState();
    if (!s) return;
    const key = JSON.stringify([s.level, s.el, s.formula,
      s.rotX && Math.round(s.rotX * 20), s.rotY && Math.round(s.rotY * 20),
      s.zoom && Math.round(s.zoom * 50)]);
    if (key === lastSentView) return;
    lastSentView = key;
    wsSend(Object.assign({ type: 'state' }, s));
  }, 150);
}

function stopStatePush() {
  if (syncStateTimer) { clearInterval(syncStateTimer); syncStateTimer = null; }
  lastSentView = '';
}

// 各模块在层级切换时调用（老师端）
function reportState(state) {
  if (syncRole !== 'teacher' || !syncConnected) return;
  wsSend(Object.assign({ type: 'state' }, state));
}

// ---------- 学生端：应用老师状态 ----------
function applyState(s) {
  window.__applying = true;   // 防止回传
  try {
    if (s.level === 'table') {
      if (currentMode !== 'element') backToElement();
    } else if (s.level === 'atom' && s.el) {
      const el = ELEMENTS.find(e => e.number === s.el);
      if (el) {
        if (currentMode !== 'element') backToElement();
        if (!currentElement || currentElement.number !== s.el || currentLevel !== 'atom') openElement(el);
        window.__applyView = { rotX: s.rotX, rotY: s.rotY, zoom: s.zoom };
      }
    } else if (s.level === 'nucleus' && s.el) {
      const el = ELEMENTS.find(e => e.number === s.el);
      if (el) { currentElement = el; currentLevel = 'nucleus'; document.getElementById('welcome').style.display='none';
        document.getElementById('zoom-view').classList.add('active'); startNucleusView(el); }
    } else if (s.level === 'nucleon' && s.el) {
      const el = ELEMENTS.find(e => e.number === s.el);
      if (el) { currentElement = el; currentLevel = 'nucleon'; document.getElementById('welcome').style.display='none';
        document.getElementById('zoom-view').classList.add('active'); startNucleonView(el, s.ntype); }
    } else if (s.level === 'molecule' && s.formula) {
      const mol = MOLECULES.find(x => x.formula === s.formula);
      if (mol) {
        if (currentMode !== 'molecule') openMoleculeList();
        openMolecule(mol);
        window.__applyView = { rotX: s.rotX, rotY: s.rotY, zoom: s.zoom };
      }
    } else if (s.level === 'solar') {
      if (currentMode !== 'solar') openSolarView(s.planet || undefined);
      if (s.rotX !== undefined) window.__applyView = { rotX: s.rotX, rotY: s.rotY, zoom: s.zoom };
    }
  } finally {
    setTimeout(() => { window.__applying = false; }, 50);
  }
}

// ---------- 面板 UI ----------
// 悬浮窗：默认显示小悬浮球（不遮挡模型），点开才展开；面板可拖动、可收起
let syncDrag = null;

function openSyncPanel() {
  let p = document.getElementById('sync-panel');
  if (p) { p.remove(); return; }  // 再点一次关闭
  p = document.createElement('div');
  p.id = 'sync-panel';
  document.getElementById('app').appendChild(p);
  renderSyncPanel();
  // 悬浮窗默认收起为小球（若有课堂进行中则直接展开）
  if (!syncRoom) collapseSyncPanel();
  makeDraggable(p, document.getElementById('sync-head'));
}

function collapseSyncPanel() {
  const p = document.getElementById('sync-panel');
  if (!p) return;
  p.classList.add('collapsed');
}
function expandSyncPanel() {
  const p = document.getElementById('sync-panel');
  if (!p) return;
  p.classList.remove('collapsed');
  renderSyncPanel();
  makeDraggable(p, document.getElementById('sync-head'));
}

function makeDraggable(p, handle) {
  if (!p || !handle) return;
  handle.addEventListener('pointerdown', e => {
    e.preventDefault();
    const rect = p.getBoundingClientRect();
    const ox = e.clientX - rect.left, oy = e.clientY - rect.top;
    syncDrag = { ox, oy };
    handle.setPointerCapture(e.pointerId);
  });
  handle.addEventListener('pointermove', e => {
    if (!syncDrag) return;
    const app = document.getElementById('app');
    const aw = app.clientWidth, ah = app.clientHeight;
    let x = e.clientX - syncDrag.ox, y = e.clientY - syncDrag.oy;
    x = Math.max(0, Math.min(aw - p.offsetWidth, x));
    y = Math.max(0, Math.min(ah - p.offsetHeight, y));
    p.style.left = x + 'px';
    p.style.top = y + 'px';
    p.style.right = 'auto';
    p.style.bottom = 'auto';
  });
  handle.addEventListener('pointerup', () => { syncDrag = null; });
  handle.addEventListener('pointercancel', () => { syncDrag = null; });
}

function syncPanelUser() {
  const i = document.getElementById('sync-user');
  return i ? i.value.trim() : '';
}
function syncPanelPass() {
  const i = document.getElementById('sync-pass');
  return i ? i.value : '';
}
function syncPanelMsg(text, color) {
  const el = document.getElementById('sync-msg');
  if (el) { el.textContent = text; el.style.color = color || '#ffc078'; }
}

function renderSyncPanel() {
  const p = document.getElementById('sync-panel');
  if (!p) return;
  const inClass = !!syncRoom;
  let html = `<div class="sync-head" id="sync-head">
      <span class="sync-grip">⠿</span>
      <span>📡 讲课${inClass ? ' · ' + (syncRoom === 'DEMO' ? '演示' : '直播') : ''}</span>
      <span class="sync-dot ${syncConnected ? 'on' : ''}"></span>
      <span class="sync-min" onclick="collapseSyncPanel()">—</span>
      <span class="sync-close" onclick="openSyncPanel()">✕</span>
    </div>`;

  if (!syncName) {
    // 未登录：免注册试玩 / 注册登录
    html += `
      <div class="sync-body">
        <div class="sync-tip">老师点「免注册试讲」立即开课；学生输房间码直接进。也可以注册账号长期使用（用户名是「老师/admin/建武/teacher」的自动成为教师）。</div>
        <button class="sync-btn primary wide" onclick="quickTeach()">🎬 免注册试讲（老师看互动）</button>
        <div class="sync-row">
          <input id="sync-room" class="sync-input" placeholder="学生：输6位房间码" maxlength="6">
          <button class="sync-btn" onclick="quickJoin()">进入</button>
        </div>
        <div class="sync-tip" style="text-align:center;">—— 或注册/登录长期账号 ——</div>
        <input id="sync-user" class="sync-input" placeholder="用户名（2-20字）">
        <input id="sync-pass" class="sync-input" type="password" placeholder="密码（4-32位）">
        <div class="sync-row">
          <button class="sync-btn" onclick="doRegister()">注 册</button>
          <button class="sync-btn primary" onclick="doLoginClick()">登 录</button>
        </div>
        <div id="sync-msg" class="sync-msg"></div>
      </div>`;
  } else if (syncRole === 'teacher') {
    html += `<div class="sync-body">
      <div class="sync-tip">教师：${syncName} ${inClass ? '· 课堂进行中' : ''}</div>`;
    if (inClass) {
      const isDemo = syncRoom === 'DEMO';
      html += `
        <div class="sync-code">${isDemo ? '本地演示' : syncRoom}</div>
        <div class="sync-tip">${isDemo
          ? '当前是本地演示：机器人小明在聊天里模拟学生提问/举手。真实讲课需要服务器连接正常（学生输房间码进入）。'
          : '把房间码告诉学生，他们免注册输码即可进入'}</div>
        <button class="sync-btn primary wide" onclick="openChat()">💬 聊天 / 学生举手</button>
        <button class="sync-btn wide" onclick="${isDemo ? 'closeClass()' : 'closeClass()'}">${isDemo ? '退出演示' : '结束课堂'}</button>`;
    } else {
      html += `<button class="sync-btn primary wide" onclick="startClass()">▶ 开始讲课</button>
        <div id="sync-msg" class="sync-msg"></div>`;
    }
    html += `</div>`;
    } else {
      // 学生
    html += `<div class="sync-body">
      <div class="sync-tip">学生：${syncName} ${inClass ? '· 已在课堂' + syncRoom : ''}</div>`;
    if (inClass) {
      html += `
        <div class="sync-tip">正在同步老师画面…</div>
        <button class="sync-btn primary wide" onclick="openChat()">💬 聊天 / 举手提问</button>
        <button class="sync-btn wide" onclick="leaveClass()">退出课堂</button>`;
    } else {
      html += `
        <input id="sync-room" class="sync-input" placeholder="输入老师给的房间码（6位数字）" maxlength="6">
        <button class="sync-btn primary wide" onclick="joinClass()">进入课堂</button>
        <div id="sync-msg" class="sync-msg"></div>`;
    }
    html += `</div>`;
  }
  p.innerHTML = html;
}

let __lastReg = { u: '', p: '' };

function doRegister() {
  const u = syncPanelUser(), pw = syncPanelPass();
  if (!u || !pw) { syncPanelMsg('先填用户名和密码'); return; }
  __lastReg = { u, p: pw };
  ensureWsThen(() => wsSend({ type: 'register', name: u, pass: pw }));
}
function doLoginClick() { doLogin(syncPanelUser(), syncPanelPass()); }
function doLogin(u, pw) {
  if (!u || !pw) { syncPanelMsg('先填用户名和密码'); return; }
  syncName = u;   // 先记住，login_ok 确认
  ensureWsThen(() => wsSend({ type: 'login', name: u, pass: pw }));
}

// ---------- 免注册试玩 ----------
// 老师：用服务器教师兜底密码直接开课（不用注册）
function quickTeach() {
  syncName = '老师' + String(Math.floor(Math.random()*900)+100);
  syncRole = 'teacher'; window.__syncRole = 'teacher';
  window.__quickTrying = true;
  ensureWsThen(() => wsHello('teacher', { pass: '123456' }), () => {
    window.__quickTrying = false;
    demoFallback();
  });
}
// 学生：输房间码免注册直接进
function quickJoin() {
  const r = document.getElementById('sync-room');
  const code = r ? r.value.trim() : '';
  if (!/^\d{6}$/.test(code)) { syncPanelMsg('先输老师的 6 位房间码'); return; }
  syncName = '同学' + String(Math.floor(Math.random()*900)+100);
  syncRole = 'student'; window.__syncRole = 'student';
  ensureWsThen(() => wsHello('student', { room: code }), () => syncPanelMsg('连不上服务器，检查网络'));
}

// 连不上服务器时：纯本地演示（机器人小明模拟互动逻辑）
function demoFallback() {
  syncRoom = 'DEMO';
  syncConnected = false;
  updateSyncBadge();
  renderSyncPanel();
  chatLog = [];
  addChat('系统', 'sys', '（本地演示模式：连不上服务器，用机器人学生演示互动。真实讲课需要网络正常。）');
  addChat('系统', 'sys', '你现在的操作画面就是"老师的画面"。真实场景里，学生进入课堂后会实时看到你切换元素、放大原子、翻页。');
  startRobot();
}

// 机器人小明：模拟学生的互动（提问 / 举手），让单机也能看懂讲课逻辑
let robotTimers = [];
function startRobot() {
  stopRobot();
  const script = [
    [2500, () => { addChat('小明', 'student', '老师好！'); renderChatLog(); }],
    [7000, () => { addChat('小明', 'student', '老师，太阳系里最大的行星是哪个呀？'); renderChatLog(); }],
    [13000, () => { addChat('系统', 'sys', '✋ 小明 举手了！'); renderChatLog(); }],
    [19000, () => { addChat('小明', 'student', '我想看木星，能放大给我看看吗？'); renderChatLog(); }],
  ];
  script.forEach(([t, fn]) => robotTimers.push(setTimeout(fn, t)));
}
function stopRobot() {
  robotTimers.forEach(clearTimeout);
  robotTimers = [];
}

function ensureWsThen(fn, onFail) {
  if (syncWs && syncWs.readyState === 1) { fn(); return; }
  const opened = { done: false };
  const oldOnopen = null;
  connectWs(() => {
    if (opened.done) return;
    opened.done = true;
    setTimeout(fn, 200);
  });
  // 5 秒连不上 → 走失败兜底
  setTimeout(() => {
    if (!opened.done && (!syncWs || syncWs.readyState !== 1)) {
      opened.done = true;
      if (onFail) onFail();
    }
  }, 5000);
}

function startClass() {
  ensureWsThen(() => wsHello('teacher', { pass: '' }));
}
function joinClass() {
  const r = document.getElementById('sync-room');
  const code = r ? r.value.trim() : '';
  if (!/^\d{6}$/.test(code)) { syncPanelMsg('房间码是 6 位数字'); return; }
  ensureWsThen(() => wsHello('student', { room: code }));
}
function closeClass() {
  try { syncWs.close(); } catch (e) {}
  syncWs = null; syncRoom = null; syncRole = null; window.__syncRole = null;
  window.__applyView = null; window.__viewInfo = null;
  stopStatePush(); stopRobot(); renderSyncPanel(); updateSyncBadge();
}
function leaveClass() {
  try { syncWs.close(); } catch (e) {}
  syncWs = null; syncRoom = null; syncRole = null; window.__syncRole = null;
  window.__applyView = null; window.__viewInfo = null;
  stopStatePush(); stopRobot(); renderSyncPanel(); updateSyncBadge();
}

// ---------- 聊天 ----------
function openChat() {
  let c = document.getElementById('chat-panel');
  if (c) { c.remove(); return; }
  c = document.createElement('div');
  c.id = 'chat-panel';
  c.innerHTML = `
    <div id="chat-list"></div>
    <div class="chat-foot">
      ${syncRole === 'student' ? '<button class="chat-raise" onclick="raiseHand()">✋ 举手</button>' : ''}
      <input id="chat-input" placeholder="${syncRole === 'teacher' ? '回答学生或讲课…' : '输入问题…'}">
      <button class="chat-send" onclick="sendChat()">发送</button>
    </div>
  `;
  document.getElementById('app').appendChild(c);
  renderChatLog();
  const i = document.getElementById('chat-input');
  if (i) i.addEventListener('keydown', e => { if (e.key === 'Enter') sendChat(); });
}
function addChat(from, role, text) {
  chatLog.push({ from, role, text, t: Date.now() });
  if (chatLog.length > 100) chatLog.shift();
}
function renderChatLog() {
  const list = document.getElementById('chat-list');
  if (!list) return;
  list.innerHTML = chatLog.map(m => {
    if (m.role === 'sys') return `<div class="chat-sys">${escapeHtml(m.text)}</div>`;
    const mine = m.from === syncName;
    return `<div class="chat-msg ${mine ? 'mine' : ''}">
      <span class="chat-from">${escapeHtml(m.from)}${m.role === 'teacher' ? '（师）' : ''}</span>
      <span class="chat-text">${escapeHtml(m.text)}</span></div>`;
  }).join('');
  list.scrollTop = list.scrollHeight;
}
function sendChat() {
  const i = document.getElementById('chat-input');
  const t = i ? i.value.trim() : '';
  if (!t) return;
  wsSend({ type: 'chat', text: t });
  i.value = '';
}
function raiseHand() {
  wsSend({ type: 'raise' });
  addChat('我', 'me', '✋ 已举手，等老师看你');
  renderChatLog();
}

// ---------- 底部栏角标 ----------
function updateSyncBadge() {
  const d = document.getElementById('sync-badge');
  if (!d) return;
  const inClass = !!syncRoom;
  d.className = 'sync-badge ' + (inClass ? 'live' : (syncConnected ? 'conn' : ''));
  d.textContent = inClass ? (syncRoom === 'DEMO' ? '演示中' : '直播中')
                : (syncConnected ? '已登录' : '');
}

initSync();
