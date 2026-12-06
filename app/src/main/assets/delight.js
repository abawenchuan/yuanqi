/* ============================================================
   Origin · 视觉增强层  v2
   独立脚本：只做视觉美化（深空极光 / 发光字标 / 探索卡 / 底栏微交互）。
   不记录探索进度、不弹窗、不生成图鉴，绝不影响主功能。
   出错时静默降级。
   ============================================================ */
(function () {
  'use strict';

  /* 注意：既有脚本里 LANG 等是 let/const 顶层声明，不会挂到 window 上，
     必须在同一全局词法作用域里直接按名字访问。
     本增强层的辅助函数一律用 curLang 等独立命名，绝不声明 var LANG 遮蔽它们。 */
  function curLang() { try { return (typeof LANG !== 'undefined') ? LANG : 'en'; } catch (e) { return 'en'; } }
  var TT = function (zh, en) {
    try { if (typeof t === 'function') return t(zh, en); } catch (e) {}
    return curLang() === 'zh' ? zh : en;
  };

  /* ---------- 欢迎页装饰 ---------- */
  function shellHTML(title, sub) {
    var zh = curLang() === 'zh';
    return ''
      + '<div class="dl-shell" style="width:100%;display:flex;flex-direction:column;align-items:center;flex:1;min-height:0;">'
      + '  <div class="dl-emblem" id="dl-emblem">'
      + '    <div class="dl-orbit dl-o1"></div><div class="dl-orbit dl-o2"></div><div class="dl-orbit dl-o3"></div>'
      + '    <div class="dl-core"></div>'
      + '  </div>'
      + '  <div class="dl-brand">' + (zh ? '源 起' : 'ORIGIN') + '</div>'
      + '  <div class="dl-tag">' + (title || (zh ? '探索万物' : 'EXPLORE EVERYTHING')) + '</div>'
      + '  <div class="dl-sub">' + (sub || '') + '</div>'
      + '  <div class="dl-grid">'
      + '    <div class="dl-card c1" data-go="element"><div class="dl-ci">⚛</div><div class="dl-ct">' + TT('元素', 'Elements') + '</div>'
      + '      <div class="dl-cd">' + TT('118 种构成世界的积木', '118 building blocks of matter') + '</div></div>'
      + '    <div class="dl-card c2" data-go="molecule"><div class="dl-ci">◈</div><div class="dl-ct">' + TT('分子', 'Molecules') + '</div>'
      + '      <div class="dl-cd">' + TT('旋转 3D 球棍模型', 'Spin 3D ball-stick models') + '</div></div>'
      + '    <div class="dl-card c3 wide" data-go="solar"><div class="dl-ci">●</div><div class="dl-ct">' + TT('太阳系', 'Solar System') + '</div>'
      + '      <div class="dl-cd">' + TT('真实位置 · 时间旅行', 'Real positions · time travel') + '</div></div>'
      + '  </div>'
      + '</div>';
  }

  function decorate() {
    var w = document.getElementById('welcome');
    if (!w || !w.querySelector || w.style.display === 'none') return;
    var titleEl = w.querySelector('.welcome-title');
    if (!titleEl || w.querySelector('.dl-shell')) return;
    var title = titleEl.textContent || '';
    /* 字标已经是「源起 / ORIGIN」，tag 再重复一次就成了两行同名，换成品牌副标 */
    if (/^(源\s*起|Origin)$/i.test(title.trim())) title = TT('探索万物 · 从原子到宇宙', 'ATOMS TO THE COSMOS');
    var sEl = w.querySelector('.welcome-sub');
    var sub = sEl ? sEl.innerHTML : '';
    w.classList.add('dl-hero');
    w.innerHTML = shellHTML(title, sub);

    var grid = w.querySelector('.dl-grid');
    if (grid) grid.addEventListener('click', function (e) {
      var card = e.target.closest('.dl-card');
      if (!card) return;
      ripple(e, card);
      var go = card.getAttribute('data-go');
      var id = go === 'molecule' ? 'btn-molecules' : (go === 'solar' ? 'btn-solar' : 'btn-element');
      var b = document.getElementById(id);
      if (b) b.click();
    });
  }

  function ripple(e, host) {
    try {
      var r = host.getBoundingClientRect();
      var d = document.createElement('div');
      d.className = 'dl-ripple';
      d.style.left = (e.clientX - r.left) + 'px';
      d.style.top = (e.clientY - r.top) + 'px';
      host.appendChild(d);
      setTimeout(function () { if (d.parentNode) d.parentNode.removeChild(d); }, 600);
    } catch (err) {}
  }

  /* ---------- 底栏涟漪 ---------- */
  function initBar() {
    var bar = document.getElementById('bottom-bar');
    if (!bar) return;
    bar.addEventListener('pointerdown', function (e) {
      var b = e.target.closest('.bb-btn');
      if (b) ripple(e, b);
    });
  }

  /* ---------- 启动：观察欢迎页内容变化 ---------- */
  function boot() {
    initBar();
    if (typeof MutationObserver !== 'undefined') {
      var mo = new MutationObserver(function () { decorate(); });
      var w = document.getElementById('welcome');
      if (w) mo.observe(w, { childList: true, subtree: false });
      var app = document.getElementById('app');
      if (app) mo.observe(app, { childList: true, subtree: false });
    }
    decorate();
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
  else boot();
})();
