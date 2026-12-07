/* ============================================================
   源起 · 太阳系「真实比例」整合桥
   ------------------------------------------------------------
   独立太阳系 app 的完整引擎（经典版 + 真实比例）放在 ./solar-true/ 子目录。
   本脚本只做三件事：
     1. 在源起太阳系的顶部药丸区加一个「🔭 真实比例」入口；
     2. 点击后用全屏覆盖层 iframe 加载 solar-true/index.html
        （iframe 内是完整独立 app，默认直接进真实比例视图）；
     3. 处理返回键：覆盖层开着时先关覆盖层，不退出页面。

   为什么不把 trueview.js 直接并进源起 solar.js：
   · 两版 solar.js 是分叉关系（互有独有函数），合并会破坏现有经典版；
   · trueview 依赖 18 个天文/星表符号 + 独立 CSS + 卫星贴图，缺一就退化；
   · iframe 隔离能做到「全部代码一字不改 + 视觉 100% 一致 + 经典版零风险」。

   依赖：solar.js 已定义 window.__solarRefreshChips（用于菜单重绘）。
   ============================================================ */
(function () {
  'use strict';

  var OV_ID = 'solar-true-overlay';
  var SRC = 'solar-true/index.html';

  function t(zh, en) {
    try { return (typeof LANG !== 'undefined' && LANG === 'en') ? en : zh; }
    catch (_) { return zh; }
  }

  /* ---------- 立体按钮样式（只注入一次） ---------- */
  function injectStyle() {
    if (document.getElementById('stv-style')) return;
    var s = document.createElement('style');
    s.id = 'stv-style';
    s.textContent = ''
      + '.stv-btn{display:inline-flex;align-items:center;justify-content:center;gap:5px;'
      +   'padding:9px 13px;cursor:pointer;white-space:nowrap;user-select:none;-webkit-user-select:none;'
      +   '-webkit-tap-highlight-color:transparent;'
      +   'font:700 12px/1 -apple-system,"PingFang SC",sans-serif;letter-spacing:.3px;'
      +   'color:#f0fbff;text-shadow:0 1px 2px rgba(0,0,0,.55);'
      +   'border-radius:12px;border:1px solid rgba(140,210,255,.9);'
      +   'background:linear-gradient(180deg,#8fe6ff 0%,#3aa6f5 46%,#2260d8 100%);'
      +   'box-shadow:'
      +     'inset 0 1px 1px rgba(255,255,255,.85),'      /* 顶部高光 */
      +     'inset 0 -2px 3px rgba(8,26,90,.6),'          /* 底部内阴影 */
      +     '0 4px 0 #14418f,'                             /* 立体厚度 */
      +     '0 7px 12px rgba(0,0,0,.45),'                  /* 落地投影 */
      +     '0 0 14px rgba(80,180,255,.55);'               /* 光晕 */
      +   'transform:translateY(0);transition:transform .08s ease,box-shadow .08s ease;'
      +   'animation:stvBreath 2.6s ease-in-out infinite;}'
      + '.stv-btn:active{transform:translateY(3px);'
      +   'box-shadow:inset 0 1px 1px rgba(255,255,255,.7),inset 0 -1px 2px rgba(8,26,90,.5),'
      +     '0 1px 0 #14418f,0 2px 5px rgba(0,0,0,.5),0 0 8px rgba(80,180,255,.5);}'
      + '@keyframes stvBreath{0%,100%{box-shadow:inset 0 1px 1px rgba(255,255,255,.85),'
      +     'inset 0 -2px 3px rgba(8,26,90,.6),0 4px 0 #14418f,0 7px 12px rgba(0,0,0,.45),'
      +     '0 0 12px rgba(80,180,255,.45);}'
      +   '50%{box-shadow:inset 0 1px 1px rgba(255,255,255,.85),'
      +     'inset 0 -2px 3px rgba(8,26,90,.6),0 4px 0 #14418f,0 7px 12px rgba(0,0,0,.45),'
      +     '0 0 22px rgba(120,210,255,.9);}}';
    (document.head || document.documentElement).appendChild(s);
  }

  /* ---------- 注入菜单入口 ---------- */
  function injectEntry() {
    var box = document.getElementById('solar-chips');
    if (!box) return false;
    injectStyle();
    if (document.getElementById('stv-entry')) return true;

    // 新起一行放「真实比例」立体按钮，明显区别于其它小 chip
    var row = document.createElement('div');
    row.className = 'ch-row';
    row.style.cssText = 'display:flex;margin-top:7px;background:transparent;border:0;';

    var el = document.createElement('div');
    el.id = 'stv-entry';
    el.className = 'stv-btn';
    el.setAttribute('data-act', 'trueview');
    el.textContent = '🔭 ' + t('真实比例', 'True Scale');
    el.addEventListener('click', function (e) {
      e.stopPropagation();
      openOverlay();
    });
    /* 触摸/鼠标按下时加下沉态，抬起恢复 */
    el.addEventListener('touchstart', function () { el.style.transform = 'translateY(3px)'; }, { passive: true });
    el.addEventListener('touchend', function () { el.style.transform = ''; }, { passive: true });
    row.appendChild(el);
    box.appendChild(row);
    return true;
  }

  /* ---------- 语言切换后刷新入口文案 ---------- */
  function relabel() {
    var el = document.getElementById('stv-entry');
    if (el) el.textContent = '🔭 ' + t('真实比例', 'True Scale');
  }

  /* ---------- 全屏覆盖层 ---------- */
  function openOverlay() {
    if (document.getElementById(OV_ID)) return;

    var ov = document.createElement('div');
    ov.id = OV_ID;
    /* 用 dvh：横/竖屏切换时动态视口高度会跟着变（100vh 在 iOS 横屏会算错） */
    ov.style.cssText = 'position:fixed;inset:0;width:100vw;height:100dvh;z-index:9999;background:#000;';

    var bar = document.createElement('div');
    /* 顶部/左右留出安全区：状态栏常驻，标题栏不能压到状态栏图标上；
       iPad 横屏状态栏在左右两侧，用 max() 兼容两种方向。 */
    bar.style.cssText = 'position:absolute;top:max(0px,env(safe-area-inset-top));left:0;right:0;height:44px;display:flex;align-items:center;justify-content:space-between;padding:0 max(12px,env(safe-area-inset-right)) 0 max(12px,env(safe-area-inset-left));box-sizing:border-box;z-index:2;background:linear-gradient(to bottom,rgba(0,0,0,.72),transparent);font:13px/1 -apple-system,"PingFang SC",sans-serif;color:#cbd5e1;';
    var title = document.createElement('span');
    title.textContent = '🔭 ' + t('太阳系 · 真实比例', 'Solar System · True Scale');
    var close = document.createElement('span');
    close.textContent = '✕ ' + t('关闭', 'Close');
    close.style.cssText = 'padding:6px 10px;border:1px solid rgba(255,255,255,.2);border-radius:9px;cursor:pointer;color:#bfe6ff;';
    close.addEventListener('click', function (e) { e.stopPropagation(); closeOverlay(); });
    bar.appendChild(title);
    bar.appendChild(close);
    ov.appendChild(bar);

    var frame = document.createElement('iframe');
    frame.src = SRC;
    frame.title = 'solar-true';
    frame.allowFullscreen = true;
    frame.setAttribute('allow', 'fullscreen; orientation');
    frame.style.cssText = 'position:absolute;inset:0;width:100%;height:100%;border:0;background:#000;';
    ov.appendChild(frame);

    document.body.appendChild(ov);

    // 隐藏底层 UI，避免透出
    try { document.body.classList.add('stv-open'); } catch (_) {}
  }

  function closeOverlay() {
    var ov = document.getElementById(OV_ID);
    if (!ov) return false;
    ov.parentNode.removeChild(ov);
    try { document.body.classList.remove('stv-open'); } catch (_) {}
    return true;
  }

  function isOpen() { return !!document.getElementById(OV_ID); }

  /* ---------- 暴露给壳层 ---------- */
  window.solarTrueBridge = {
    open: openOverlay,
    close: closeOverlay,
    isOpen: isOpen,
    relabel: relabel
  };

  /* ---------- 返回键钩子（挂到 handleBack 链最前） ---------- */
  var prevHandleBack = window.handleBack;
  window.handleBack = function () {
    if (isOpen()) { closeOverlay(); return true; }
    if (typeof prevHandleBack === 'function') return prevHandleBack.apply(this, arguments);
    return false;
  };

  /* ---------- 语言切换钩子 ---------- */
  var prevSetLang = window.setLang;
  if (typeof prevSetLang === 'function') {
    window.setLang = function () {
      var r = prevSetLang.apply(this, arguments);
      setTimeout(relabel, 0);
      return r;
    };
  }

  /* ---------- 注入时机 ---------- */
  function tryInject() {
    // 只有在太阳系模式且 chips 已建好时才注入；solar.js 每次 startSolarCanvas 都会重建 chips
    if (document.getElementById('solar-chips') &&
        (typeof currentMode === 'undefined' || currentMode === 'solar')) {
      injectEntry();
    }
  }

  // 定时轮询只在太阳系视图存活期间注入（轻量，200ms）
  var timer = setInterval(tryInject, 200);
  // 页面卸载时清理定时器
  window.addEventListener('pagehide', function () { clearInterval(timer); });

  // 首次尝试
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', tryInject);
  } else {
    tryInject();
  }
})();
