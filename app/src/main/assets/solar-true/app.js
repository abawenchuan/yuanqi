/* ============================================================
   太阳系 · 独立版 —— 壳层
   菜单一「经典版」：直接复用源起的太阳系引擎（solar.js，原样未改）
   菜单二「真实比例」：真实透视相机 + 真实大小 + 真实轨道（trueview.js）
   本文件只做两件事：
   1. 给源起引擎补齐它在主 App 里依赖的环境（t()、setupHiDPI 等适配层）
   2. 顶部两个菜单的切换逻辑
   ============================================================ */

/* ---------- 语言适配层：中 / EN 可切换（存在本地，下次打开还是上次的语言）----------
   引擎里所有文案都已经写成 t('中文','English')，这里只要让 t 真的按 LANG 返回就行；
   切换时不去重建画布（会把视角/缩放扔掉），而是让各视图刷新自己的文字。 */
let LANG = 'zh';
try {
  const saved = localStorage.getItem('taiyangxi_lang');
  if (saved === 'en' || saved === 'zh') LANG = saved;
} catch (_) {}
function t(zh, en) { return LANG === 'en' ? en : zh; }
/* 英文资料词典占位（openPlanetDetail 在 LANG!=='en' 时不读取，给出空对象兜底） */
const PLANET_EN = {}, SUN_EN = {}, GALLERY_EN = {}, STATS_KEY_EN = {};

/* ---------- 源起 main.js 里的全局状态与工具（引擎有引用） ---------- */
let currentLevel = 'solar';
let currentMode = 'solar';
function reportState() {}
function destroyMoleculeScene() {}
function goBack() {}   // 经典版总览左上角的 ‹ 在独立版里没有上级页面，置空

/* 高分屏适配：canvas 按物理像素建立（DPR 倍），绘制坐标系保持 CSS 像素 */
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

/* ---------- 菜单切换 ---------- */
let currentMenu = 0;   // 0 = 尚未打开

/* 底部两个菜单 + 语言键的文案（语言切换后要原地刷一遍） */
function paintTabLabels() {
  const a = document.querySelector('#tab-classic .tab-label');
  const b = document.querySelector('#tab-true .tab-label');
  if (a) a.textContent = t('经典版', 'Classic');
  if (b) b.textContent = t('真实比例', 'True Scale');
  const lb = document.getElementById('lang-btn');
  if (lb) {
    /* 按钮上写的是「点了会变成哪种语言」的反面：现在中文 → 显示 EN */
    lb.textContent = LANG === 'en' ? '中' : 'EN';
    lb.title = LANG === 'en' ? '切换到中文' : 'Switch to English';
  }
  document.documentElement.lang = LANG === 'en' ? 'en' : 'zh-CN';
}

function setLang(next) {
  const l = next === 'en' ? 'en' : 'zh';
  if (l === LANG) return;
  LANG = l;
  try { localStorage.setItem('taiyangxi_lang', l); } catch (_) {}
  paintTabLabels();
  /* 视图自己刷新文字（不重建画布，视角/缩放都留着） */
  if (currentMenu === 2 && typeof window.tvRelabel === 'function') window.tvRelabel();
  if (currentMenu === 1 && typeof window.solarRelabel === 'function') window.solarRelabel();
}

function toggleLang() { setLang(LANG === 'en' ? 'zh' : 'en'); }

function setTab(n) {
  const t1 = document.getElementById('tab-classic');
  const t2 = document.getElementById('tab-true');
  if (t1) t1.classList.toggle('active', n === 1);
  if (t2) t2.classList.toggle('active', n === 2);
}

/* 菜单一：源起版太阳系（右侧栏显示时间线） */
function showMenu1() {
  stopTrueView();
  document.body.classList.remove('true-mode');
  setTab(1);
  if (currentMenu === 1) return;          // 已在经典版：不重建，保留当前视角/时间线
  currentMenu = 1;
  openSolarView();
}

/* 菜单二：真实比例（右侧栏隐藏，全画布给透视相机） */
function showMenu2() {
  destroySolarScene();
  document.body.classList.add('true-mode');
  setTab(2);
  if (currentMenu === 2) return;
  currentMenu = 2;
  openTrueView();
}

window.addEventListener('DOMContentLoaded', function () {
  paintTabLabels();
  const lb = document.getElementById('lang-btn');
  if (lb) lb.addEventListener('click', function (e) { e.stopPropagation(); toggleLang(); });
  /* 默认打开就是「真实比例」：和源起一样，打开即画面，不用先过一遍菜单 */
  showMenu2();
});

/* ---------- 安卓返回键 ----------
   返回优先级：星球详情页 → 退出全屏 → 真实比例里退出选中 → 交给系统退出 App */
window.handleBack = function () {
  const zv = document.getElementById('zoom-view');
  if (currentMenu === 1) {
    /* 星球详情页开着：回到总览 */
    if (zv && zv.querySelector('.planet-doc')) { backToSolarOverview(); return true; }
    /* 全屏中：先退出全屏 */
    if (document.body.classList.contains('solar-fs-on')) {
      const fs = document.getElementById('solar-fs');
      if (fs) { fs.click(); return true; }
    }
    return false;
  }
  if (currentMenu === 2 && typeof window.tvBack === 'function') return window.tvBack();
  return false;
};
