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

  /* ---------- 注入菜单入口 ---------- */
  function injectEntry() {
    var box = document.getElementById('solar-chips');
    if (!box) return false;
    if (document.getElementById('stv-entry')) return true;

    // 新起一行放「真实比例」入口，视觉上与压缩视图切换区分开
    var row = document.createElement('div');
    row.className = 'ch-row';
    row.style.cssText = 'display:flex;margin-top:2px;background:linear-gradient(135deg,rgba(255,190,90,.22),rgba(120,160,255,.18));border:1px solid rgba(255,190,90,.38);border-radius:11px;overflow:hidden;';

    var el = document.createElement('div');
    el.id = 'stv-entry';
    el.className = 'chip';
    el.setAttribute('data-act', 'trueview');
    el.textContent = '🔭 ' + t('真实比例', 'True Scale');
    el.style.cssText = 'padding:6px 9px;cursor:pointer;white-space:nowrap;color:#ffd48a;font-weight:600;';
    el.addEventListener('click', function (e) {
      e.stopPropagation();
      openOverlay();
    });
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
    ov.style.cssText = 'position:fixed;inset:0;z-index:9999;background:#000;';

    var bar = document.createElement('div');
    bar.style.cssText = 'position:absolute;top:0;left:0;right:0;height:44px;display:flex;align-items:center;justify-content:space-between;padding:0 12px;box-sizing:border-box;z-index:2;background:linear-gradient(to bottom,rgba(0,0,0,.72),transparent);font:13px/1 -apple-system,"PingFang SC",sans-serif;color:#cbd5e1;';
    var title = document.createElement('span');
    title.textContent = '🔭 ' + t('太阳系 · 真实比例', 'Solar System · True Scale');
    var close = document.createElement('span');
    close.textContent = '✕ ' + t('关闭', 'Close');
    close.style.cssText = 'padding:6px 10px;border:1px solid rgba(255,255,255,.2);border-radius:9px;cursor:pointer;color:#ffd48a;';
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
