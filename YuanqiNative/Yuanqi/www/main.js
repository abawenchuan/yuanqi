/* ============ 主入口：渲染周期表 + 层级导航 ============ */

/* 设备形态检测：iPad / 平板打上 body.is-pad，CSS 据此切到大屏布局。
   iPadOS 13+ 会将 UA 报告为 Macintosh，用 maxTouchPoints > 1 识别平板；
   iOS 原生层也可注入 window.__yqIsPad 显式声明设备类型。 */
(function () {
  try {
    var ua = navigator.userAgent || '';
    var pad = /iPad/.test(ua)
      || (/Macintosh/.test(ua) && (navigator.maxTouchPoints || 0) > 1);
    if (pad || window.__yqIsPad === true) document.body.classList.add('is-pad');
  } catch (e) {}
})();

// 电子层排布（用于原子动画）：使用真实电子构型
function getShells(number) {
  return SHELL_DATA[number] || (function() {
    let n = number;
    const caps = [2, 8, 18, 32, 32, 18, 8];
    const result = [];
    for (let cap of caps) {
      if (n <= 0) break;
      const fill = Math.min(n, cap);
      result.push(fill);
      n -= fill;
    }
    return result;
  })();
}

// 获取最稳定同位素的中子数
function getNeutrons(number) {
  return (ISOTOPE_MASS[number] || Math.round(number * 2.5)) - number;
}

// 当前状态
let currentLevel = 'table'; // table -> atom -> nucleus -> nucleon -> quark -> string
let currentElement = null;

// 讲课同步已移除，这里留空占位，避免遗留调用报错
function reportState() {}

// 高分屏适配：canvas 按物理像素建立（DPR 倍），绘制坐标系保持 CSS 像素 → 文字线条锐利无锯齿
function setupHiDPI(canvas, ctx, w, h) {
  const dpr = window.devicePixelRatio || 1;
  const pw = Math.round(w * dpr), ph = Math.round(h * dpr);
  if (canvas.width !== pw || canvas.height !== ph) {
    canvas.width = pw;
    canvas.height = ph;
  }
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  return { w: w, h: h, dpr: dpr };
}

// ============ 朗读科普卡片（小喇叭，可切换 朗读/停止）============
let ttsSpeaking = false;

// 轻量提示条（自动消失）
function showToast(msg) {
  let t = document.getElementById('toast-msg');
  if (!t) {
    t = document.createElement('div');
    t.id = 'toast-msg';
    t.style.cssText = 'position:fixed;left:50%;bottom:80px;transform:translateX(-50%);max-width:86%;'
      + 'background:rgba(20,26,42,.95);color:#e8eefc;font-size:12px;line-height:1.5;'
      + 'padding:9px 14px;border-radius:10px;border:1px solid rgba(126,200,255,.3);'
      + 'z-index:9999;transition:opacity .3s;text-align:center;';
    document.body.appendChild(t);
  }
  t.textContent = msg;
  t.style.opacity = '1';
  clearTimeout(t._timer);
  t._timer = setTimeout(() => { t.style.opacity = '0'; }, 3200);
}

// 语音朗读功能已取消（保留空函数，避免残留引用报错）
function speakCard(btn) {}
function stopSpeak() {}

// 导航栈：记录每一层的状态，用于正确返回
let navStack = []; // 每一项 {level, el, type, quarkIdx}

function init() {
  // 星空背景已取消（纯黑背景）
  // 恢复上次语言（默认英文；用户切过中文则记住中文）
  try { const s = localStorage.getItem('yuanqi_lang'); if (s === 'zh' || s === 'en') LANG = s; } catch(e) {}
  buildTable();
  initTouchScroll();
  initBottomBar();
  updateLangBtn();
  applyLanguage(); // 按当前语言刷新欢迎页 / 底部栏文案
}

// 语言切换
function toggleLang() {
  setLang(LANG === 'zh' ? 'en' : 'zh');
}

function updateLangBtn() {
  // 语言键：显示「可切换到的语言」（英文界面显示 中，中文界面显示 EN）
  const txt = document.getElementById('lang-btn-txt');
  if (txt) txt.textContent = (LANG === 'en') ? '中' : 'EN';
  const lb = document.getElementById('lang-btn-label');
  if (lb) lb.textContent = (LANG === 'en') ? 'LANG' : '语言';
  // 关于键的小标签跟随语言
  const bl = document.getElementById('about-btn-label');
  if (bl) bl.textContent = (LANG === 'en') ? 'INFO' : '关于';
}

// ============ 关于 / 合规信息 ============
// 备案号拿到真实值后，只改这里即可（同时改 product-site 四个网页页脚）
const YQ_ABOUT = {
  /* 版本号动态取自安装包（原生注入的 YQBridge.version / __yqAppVersion），不再手写，避免和
     Info.plist / App Store Connect 对不上 */
  ver: (function () {
    try {
      if (window.YQBridge && window.YQBridge.version) return 'V' + window.YQBridge.version;
    } catch (e) {}
    try { if (window.__yqAppVersion) return 'V' + window.__yqAppVersion; } catch (e) {}
    return 'V1.0';
  })(),
  pkg: 'com.jianwu.yuanqi',
  icp: '蜀ICP备2026054247号-4A',
  /* 公安备案号尚未取得，取得后再补这一行；不放占位号，避免展示虚假备案信息 */
  ga:  '',
  mail:'9496352@qq.com',
  base:'https://99hpwo.com/yuanqi/'
};
let aboutOpen = false;

// 用系统浏览器打开外链（原生提供了 YQHost.openUrl 桥接）
function openUrl(u) {
  try {
    if (window.YQHost && window.YQHost.openUrl) { window.YQHost.openUrl(u); return; }
  } catch(e) {}
  window.open(u, '_blank');
}

function showAbout() {
  const m = document.getElementById('about-modal');
  if (!m) return;
  const row = (label, value, url) => `
    <div class="ab-row"${url ? ` data-url="${url}"` : ''}>
      <span class="ab-k">${label}</span>
      <span class="ab-v">${value}</span>
    </div>`;
  m.innerHTML = `
    <div class="about-card">
      <div class="ab-head">
        <div class="ab-title">${t('源起','Origin')} <span class="ab-ver">${YQ_ABOUT.ver}</span></div>
        <div class="ab-close" onclick="closeAbout()">✕</div>
      </div>
      <div class="ab-sub">${t('微观世界科普软件','Micro-world science app')}</div>
      <div class="ab-body">
        ${row(t('开发者','Developer'), t('王建武','Wang Jianwu'))}
        ${row(t('应用包名','Package'), YQ_ABOUT.pkg)}
        ${row(t('APP 备案号','APP filing No.'), YQ_ABOUT.icp)}
        ${YQ_ABOUT.ga ? row(t('公安备案号','Public security filing'), YQ_ABOUT.ga) : ''}
        ${row(t('客服邮箱','Support email'), YQ_ABOUT.mail)}
      </div>
      <div class="ab-links">
        <div class="ab-btn" onclick="showPrivacy()">${t('隐私政策','Privacy Policy')}</div>
        <div class="ab-btn" onclick="openUrl('${YQ_ABOUT.base}agreement.html')">${t('用户服务协议','Terms of Service')}</div>
        <div class="ab-btn ghost" onclick="openUrl('${YQ_ABOUT.base}permissions.html')">${t('权限与信息清单','Permissions')}</div>
        <div class="ab-btn ghost" onclick="openUrl('${YQ_ABOUT.base}index.html')">${t('产品官网','Website')}</div>
        ${typeof msRestore === 'function' ? `<div class="ab-btn" onclick="closeAbout();msRestore()">${t('恢复购买','Restore Purchases')}</div>` : ''}
      </div>
      <div class="ab-foot">${t('免注册，下载即用；无广告、无订阅，一次买断永久使用。','No sign-up needed. No ads, no subscription — one-time purchase for lifetime use.')}</div>
    </div>`;
  m.classList.add('show');
  aboutOpen = true;
}

function closeAbout() {
  const m = document.getElementById('about-modal');
  if (m) m.classList.remove('show');
  aboutOpen = false;
}

// ============ 底部功能栏 ============
let currentMode = 'element'; // element | molecule | solar
let currentMolecule = null;

function initBottomBar() {
  document.getElementById('btn-molecules').addEventListener('click', () => {
    exitPeriodicTableLayout();
    openMoleculeList();
  });
  document.getElementById('btn-element').addEventListener('click', () => {
    exitPeriodicTableLayout();
    backToElement();
  });
  const bs = document.getElementById('btn-solar');
  if (bs) bs.addEventListener('click', () => {
    exitPeriodicTableLayout();
    if (currentMode !== 'solar') openSolarView();
  });
  const bt = document.getElementById('btn-true');
  if (bt) bt.addEventListener('click', () => {
    try { if (window.solarTrueBridge && window.solarTrueBridge.open) window.solarTrueBridge.open(); } catch (e) {}
  });
}

// 进入分子模式：右侧栏切换成分子列表，左侧显示提示
function openMoleculeList() {
  currentMode = 'molecule';
  destroySolarScene();
  document.getElementById('btn-molecules').classList.add('active');
  document.getElementById('btn-element').classList.remove('active');
  document.getElementById('btn-solar').classList.remove('active');
  document.getElementById('element-bar').classList.add('mol-mode');
  document.getElementById('element-bar').classList.remove('solar-mode');

  destroyMoleculeScene();
  buildMoleculeTable('');

  // 左侧：隐藏元素动画，显示欢迎提示
  document.getElementById('zoom-view').classList.remove('active');
  document.getElementById('welcome').style.display = 'flex';
  document.getElementById('welcome').innerHTML = `
    <div class="welcome-title">${t('常见物质分子式','Common Molecules')}</div>
    <div class="welcome-sub">${t('右侧选一种物质','Pick a substance on the right')}<br>${t('查看它的 3D 球棍模型','and view its 3D ball-stick model')}</div>
  `;
}

// 渲染右侧分子列表（复用右侧栏）
function buildMoleculeTable(keyword) {
  const bar = document.getElementById('periodic-table');
  const kw = (keyword || '').trim().toLowerCase();

  const cats = [];
  MOLECULES.forEach(m => { if (!cats.includes(m.cat)) cats.push(m.cat); });

  let html = `<div class="mol-search-wrap"><input id="mol-search" type="text" placeholder="${t('搜索…','Search...')}" value="${escapeHtml(keyword||'')}"></div>`;

  cats.forEach(cat => {
    const items = MOLECULES.filter(m => m.cat === cat && matchMolecule(m, kw));
    if (items.length === 0) return;
    html += `<div class="mol-cat">${molCat(cat)}</div>`;
    items.forEach(m => {
      html += `
        <div class="mol-item" data-formula="${escapeHtml(m.formula)}">
          <span class="m-name">${escapeHtml(molName(m))}</span>
        </div>
      `;
    });
  });

  if (html.indexOf('mol-item') === -1) {
    html += `<div style="text-align:center;color:#5a6478;padding:20px 0;font-size:11px;">${t('无匹配','No match')}</div>`;
  }

  bar.innerHTML = html;

  // 搜索框
  const search = document.getElementById('mol-search');
  if (search) {
    search.addEventListener('input', () => buildMoleculeTable(search.value));
  }

  // 点击分子
  bar.querySelectorAll('.mol-item').forEach(item => {
    item.addEventListener('click', () => {
      const formula = item.dataset.formula;
      const mol = MOLECULES.find(m => m.formula === formula);
      if (mol) openMolecule(mol);
    });
  });

  // 高亮当前分子
  if (currentMolecule) {
    bar.querySelectorAll('.mol-item').forEach(item => {
      if (item.dataset.formula === currentMolecule.formula) item.classList.add('selected');
    });
  }
}

function matchMolecule(m, kw) {
  if (!kw) return true;
  return m.name.toLowerCase().includes(kw) || m.formula.toLowerCase().includes(kw);
}

function escapeHtml(s) {
  return String(s).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;');
}

// 打开单个分子：左侧显示 3D 模型，右侧栏保持不动
function openMolecule(mol) {
  currentMolecule = mol;
  document.getElementById('welcome').style.display = 'none';
  const zv = document.getElementById('zoom-view');
  zv.classList.add('active');
  startMoleculeView(mol);
  // 高亮
  document.querySelectorAll('#periodic-table .mol-item').forEach(item => {
    item.classList.toggle('selected', item.dataset.formula === mol.formula);
  });
  // 讲课同步
  if (!window.__applying && typeof reportState === 'function') {
    reportState({ level: 'molecule', formula: mol.formula });
  }
}

// 底部栏"元素"按钮：切回元素周期表模式
function backToElement() {
  currentMode = 'element';
  currentMolecule = null;
  destroySolarScene();
  document.getElementById('btn-element').classList.add('active');
  document.getElementById('btn-molecules').classList.remove('active');
  document.getElementById('btn-solar').classList.remove('active');
  document.getElementById('element-bar').classList.remove('mol-mode');
  document.getElementById('element-bar').classList.remove('solar-mode');

  destroyMoleculeScene();
  buildTable(); // 右侧栏恢复元素周期表

  if (currentElement) {
    document.getElementById('zoom-view').classList.add('active');
    startAtomView(currentElement);
  } else {
    document.getElementById('zoom-view').classList.remove('active');
    document.getElementById('welcome').style.display = 'flex';
    document.getElementById('welcome').innerHTML = `
      <div class="welcome-title">${t('源起','Origin')}</div>
      <div class="welcome-sub">${t('右侧选一个元素','Pick an element on the right')}<br>${t('探索它的微观世界','and explore its micro world')}</div>
    `;
  }
  // 讲课同步：回到欢迎页
  if (!window.__applying && typeof reportState === 'function') {
    reportState({ level: 'table' });
  }
}

// 自定义触摸滚动（兼容部分 WebView 原生滚动失效的情况）
// 原理：touchmove 手动更新 scrollTop，松手带惯性滑动；拖动后抑制误触点击
function initTouchScroll() {
  const scroller = document.getElementById('periodic-table');
  if (scroller) makeTouchScrollable(scroller);

  // 动态生成的科普卡片（.info-card）也支持手动滚动（事件委托）
  document.addEventListener('touchstart', (e) => {
    const t = e.target;
    const card = t && t.closest ? t.closest('.info-card') : null;
    if (card && !card.__touchScroll) {
      card.__touchScroll = true;
      makeTouchScrollable(card);
    }
  }, { passive: true, capture: true });
}

function makeTouchScrollable(scroller) {
  if (!scroller || scroller.__touchScrollInit) return;
  scroller.__touchScrollInit = true;

  let startY = 0, startScroll = 0;
  let lastY = 0, lastT = 0, vel = 0;
  let state = 'idle'; // idle | press | moved
  let dragElapsed = 0;

  scroller.addEventListener('touchstart', (e) => {
    state = 'press';
    startY = lastY = e.touches[0].clientY;
    startScroll = scroller.scrollTop;
    lastT = Date.now();
    vel = 0;
  }, { passive: true });

  scroller.addEventListener('touchmove', (e) => {
    // 没有可滚动内容就不管
    if (scroller.scrollHeight <= scroller.clientHeight + 2) return;
    const y = e.touches[0].clientY;
    const dy = y - startY;
    if (state === 'press' && Math.abs(dy) > 8) state = 'moved';
    if (state === 'moved') {
      if (e.cancelable) e.preventDefault(); // 接管滚动，避免和原生滚动叠加
      scroller.scrollTop = startScroll - dy;
      const now = Date.now();
      const dt = now - lastT;
      if (dt > 0) vel = (lastY - y) / dt; // px/ms，正数=向下滚
      lastY = y;
      lastT = now;
    }
  }, { passive: false });

  function endTouch() {
    dragElapsed = (state === 'moved') ? Date.now() : 0;
    // 惯性滑动（松手后速度衰减）
    if (state === 'moved' && Math.abs(vel) > 0.05) {
      let v = vel * 16; // 每帧位移
      (function glide() {
        scroller.scrollTop += v;
        v *= 0.94;
        if (Math.abs(v) > 1) requestAnimationFrame(glide);
      })();
    }
    state = 'idle';
  }
  scroller.addEventListener('touchend', endTouch);
  scroller.addEventListener('touchcancel', () => { state = 'idle'; });

  // 拖动后 200ms 内的 click 视为误触，拦截
  scroller.addEventListener('click', (e) => {
    if (dragElapsed && Date.now() - dragElapsed < 200) {
      e.stopPropagation();
      e.preventDefault();
      dragElapsed = 0;
    }
  }, true);
}

// 进入某一层
function pushLevel(level, el, extra) {
  navStack.push({ level, el, type: extra && extra.type, quarkIdx: extra && extra.quarkIdx, isProton: extra && extra.isProton });
  currentLevel = level;
  currentElement = el;
  // 讲课同步：老师进入 nucleus/nucleon/quark 层 → 推给学生
  if (!window.__applying && typeof reportState === 'function' && el) {
    if (level === 'nucleus') reportState({ level: 'nucleus', el: el.number });
    else if (level === 'nucleon') reportState({ level: 'nucleon', el: el.number, ntype: extra && extra.type });
    else if (level === 'quark') reportState({ level: 'quark', el: el.number });
  }
}

// 星空背景
function buildStars() {
  const c = document.getElementById('stars');
  const ctx = c.getContext('2d');
  function resize() {
    c.width = window.innerWidth;
    c.height = window.innerHeight;
    draw();
  }
  const stars = [];
  for (let i=0;i<120;i++) {
    stars.push({
      x: Math.random(), y: Math.random(),
      r: Math.random()*1.4+0.3,
      a: Math.random(), sp: Math.random()*0.008+0.002
    });
  }
  function draw() {
    ctx.clearRect(0,0,c.width,c.height);
    for (let s of stars) {
      s.a += s.sp;
      const alpha = 0.3 + Math.abs(Math.sin(s.a))*0.7;
      ctx.fillStyle = `rgba(180,200,255,${alpha})`;
      ctx.beginPath();
      ctx.arc(s.x*c.width, s.y*c.height, s.r, 0, Math.PI*2);
      ctx.fill();
    }
  }
  resize();
  window.addEventListener('resize', resize);
  setInterval(draw, 50);
}

// 渲染周期表（右侧单排竖列，按原子序数 1-118）
function buildTable() {
  const grid = document.getElementById('periodic-table');
  grid.innerHTML = '';

  // 按原子序数升序竖排
  const sorted = [...ELEMENTS].sort((a,b) => a.number - b.number);
  for (const el of sorted) {
    addCell(grid, el);
  }
}

// 标准元素周期表布局：全屏横向覆盖层（18 列横向铺满，元素格子缩小）
let ptTableOpen = false;

function buildPeriodicTable() {
  let overlay = document.getElementById('pt-overlay');
  if (!overlay) {
    overlay = document.createElement('div');
    overlay.id = 'pt-overlay';
    overlay.innerHTML = `
      <div class="pt-top">
        <div class="pt-back" onclick="exitPeriodicTableLayout()">‹</div>
        <div class="pt-title">${t('元素周期表','Periodic Table')}</div>
        <div class="pt-tip">${t('点元素查看 · 左右滑动','Tap to view · swipe sideways')}</div>
      </div>
      <div class="pt-scroll" id="pt-scroll"></div>
    `;
    document.body.appendChild(overlay);
  }
  const scroll = document.getElementById('pt-scroll');
  scroll.innerHTML = '';

  const rows = [1,2,3,4,5,6,7,8,9];
  rows.forEach(r => {
    // 镧系(8)、锕系(9)前插入分隔说明
    if (r === 8 || r === 9) {
      const note = document.createElement('div');
      note.className = 'pt-note';
      note.textContent = r === 8 ? t('—— 镧系 ——','— Lanthanides —') : t('—— 锕系 ——','— Actinides —');
      scroll.appendChild(note);
    }
    for (let c = 1; c <= 18; c++) {
      const el = ELEMENTS.find(x => x.row === r && x.col === c);
      if (el) {
        const cell = document.createElement('div');
        cell.className = 'pt-cell cat-' + el.category;
        cell.dataset.number = el.number;
        cell.innerHTML = `
          <span class="p-num">${el.number}</span>
          <span class="p-sym">${el.symbol}</span>
          <span class="p-nm">${elName(el)}</span>
        `;
        cell.addEventListener('click', () => {
          openElement(el);
          exitPeriodicTableLayout();
        });
        scroll.appendChild(cell);
      } else {
        const sp = document.createElement('div');
        sp.className = 'pt-cell pt-empty';
        scroll.appendChild(sp);
      }
    }
  });

  overlay.classList.add('show');
  ptTableOpen = true;
}

function exitPeriodicTableLayout() {
  const overlay = document.getElementById('pt-overlay');
  if (overlay) overlay.classList.remove('show');
  ptTableOpen = false;
}

// 切换周期表布局（原子视图上的按钮触发）
function togglePeriodicTable() {
  if (ptTableOpen) {
    exitPeriodicTableLayout();
  } else {
    buildPeriodicTable();
  }
}

function addSpacer(grid) {
  const d = document.createElement('div');
  d.className = 'spacer';
  grid.appendChild(d);
}

function addRowLabel(grid, text) {
  const d = document.createElement('div');
  d.className = 'row-label';
  d.textContent = text;
  grid.appendChild(d);
}

function addCell(grid, el) {
  const d = document.createElement('div');
  d.className = 'el cat-' + el.category;
  d.dataset.number = el.number;
  d.innerHTML = `
    <span class="num">${el.number}</span>
    <span class="sym">${el.symbol}</span>
  `;
  d.addEventListener('click', () => openElement(el));
  grid.appendChild(d);
}
function openElement(el) {
  currentElement = el;
  currentLevel = 'atom';
  navStack = [];
  pushLevel('atom', el);

  // 切换到元素模式（若之前在分子/太阳系模式）
  currentMode = 'element';
  currentMolecule = null;
  destroySolarScene();
  document.getElementById('btn-element').classList.add('active');
  document.getElementById('btn-molecules').classList.remove('active');
  document.getElementById('btn-solar').classList.remove('active');
  document.getElementById('bb-element-label').textContent = elName(el) + ' ' + el.symbol;
  destroyMoleculeScene();
  document.getElementById('element-bar').classList.remove('mol-mode');
  document.getElementById('element-bar').classList.remove('solar-mode');
  buildTable(); // 右侧栏恢复元素周期表

  // 高亮当前元素（元素栏常驻，只做高亮）
  document.querySelectorAll('#periodic-table .el').forEach(c => {
    c.classList.toggle('selected', c.dataset.number == el.number);
  });

  // 隐藏欢迎页，显示动画区
  document.getElementById('welcome').style.display = 'none';
  const zv = document.getElementById('zoom-view');
  zv.classList.add('active');
  startAtomView(el);

  // 讲课同步：老师切换元素 → 推给学生
  if (!window.__applying && typeof reportState === 'function') {
    reportState({ level: 'atom', el: el.number });
  }
}

// 返回上一级（基于导航栈）
function goBack() {
  // 模式页（太阳系/分子）按返回：回到元素欢迎页
  if (currentMode === 'solar' || currentMode === 'molecule') {
    currentLevel = 'table';
    backToElement();
    return;
  }

  // 弹出当前层
  navStack.pop();
  const prev = navStack[navStack.length - 1];

  if (!prev) {
    // 回到欢迎页（元素栏保持常驻）
    currentLevel = 'table';
    currentElement = null;
    document.getElementById('zoom-view').classList.remove('active');
    document.getElementById('welcome').style.display = 'flex';
    document.getElementById('welcome').innerHTML = `
      <div class="welcome-title">${t('源起','Origin')}</div>
      <div class="welcome-sub">${t('右侧选一个元素','Pick an element on the right')}<br>${t('探索它的微观世界','and explore its micro world')}</div>
    `;
    document.querySelectorAll('#periodic-table .el').forEach(c => c.classList.remove('selected'));
    return;
  }

  currentLevel = prev.level;
  currentElement = prev.el;

  switch (prev.level) {
    case 'atom': startAtomView(prev.el); break;
    case 'nucleus': startNucleusView(prev.el); break;
    case 'nucleon': startNucleonView(prev.el, prev.type); break;
  }
}

// 返回键桥接
window.handleBack = function() {
  // 关于弹窗打开时，先关弹窗
  if (aboutOpen) { closeAbout(); return true; }
  // 若周期表全屏层打开，先关掉它
  if (ptTableOpen) {
    exitPeriodicTableLayout();
    return true;
  }
  if (currentLevel !== 'table' || currentMode === 'solar' || currentMode === 'molecule') {
    goBack();
    return true;
  }
  return false; // 让 app 退出
};

init();
