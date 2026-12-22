/* ============================================================
   源起 — iOS 原生桥接层（WKWebView ↔ Swift）
   ------------------------------------------------------------
   原生桥对象 window.YQBridge 由原生在文档开始前注入（BridgeJS.swift），
   本文件把 H5 侧需要的能力包一层，并对接 App Store 内购：

     1) window.YQHost.openUrl(url)       —— 用系统浏览器开外链
     2) window.YQHost.setImmersive(on)   —— 太阳系全屏时隐藏状态栏
     3) CSS 变量 --status-h / --nav-h    —— 安全区高度
     4) window.YQBilling.{refresh,buy,restore,check}
        App Store 内购（非消耗型买断 yuanqi.lifetime）

   加载顺序：必须排在 config.js 之前。
   ============================================================ */
(function () {
  'use strict';

  var IOS_PIDS = ['yuanqi.lifetime'];   // 一次性买断（非消耗型），没有订阅
  var immersive = false;
  var busy = false;

  function bridge() {
    try { return window.YQBridge || null; } catch (e) { return null; }
  }

  /* ---------- 0. 工具 ---------- */
  function log() {
    try { console.log.apply(console, ['[yq-ios]'].concat([].slice.call(arguments))); } catch (e) {}
  }

  function envPx(name) {
    try {
      var d = document.createElement('div');
      d.style.cssText =
        'position:fixed;left:0;top:0;width:0;height:0;visibility:hidden;' +
        'pointer-events:none;padding-top:env(' + name + ');';
      document.body.appendChild(d);
      var v = parseFloat(getComputedStyle(d).paddingTop) || 0;
      if (d.parentNode) d.parentNode.removeChild(d);
      return v;
    } catch (e) { return 0; }
  }

  function setVar(name, px) {
    try {
      if (px > 0) document.documentElement.style.setProperty(name, px + 'px');
    } catch (e) {}
  }

  /* ---------- 1. 安全区（刘海 / 底部小黑条） ---------- */
  function pushInsets() {
    try {
      var top = 0, bottom = 0;
      if (!immersive) {
        top = envPx('safe-area-inset-top');
        bottom = envPx('safe-area-inset-bottom');
      }
      setVar('--status-h', top);
      setVar('--nav-h', bottom);
      if (typeof window.__insetsReady === 'function') {
        try { window.__insetsReady(Math.round(top), Math.round(bottom)); } catch (e) {}
      }
    } catch (e) {}
  }

  /* ---------- 2. 宿主桥（外链 / 全屏） ---------- */
  function openUrl(url) {
    try {
      if (!url) return;
      var s = String(url);
      var b = bridge();
      if (b && typeof b.openUrl === 'function') { b.openUrl(s); return; }
      window.open(s, '_blank');
    } catch (e) {}
  }

  var HostBridge = {
    openUrl: openUrl,
    setImmersive: function (on) {
      immersive = !!on;
      try {
        var b = bridge();
        if (b && typeof b.setImmersive === 'function') b.setImmersive(!!on);
      } catch (e) {}
      pushInsets();
      setTimeout(pushInsets, 120);
      setTimeout(pushInsets, 400);
    },
    /* 本 App 仅竖屏，保留空方法兼容旧调用点 */
    setOrientation: function () {}
  };

  window.YQHost = window.YQHost || HostBridge;
  if (!window.YQHost.openUrl) window.YQHost.openUrl = HostBridge.openUrl;
  if (!window.YQHost.setImmersive) window.YQHost.setImmersive = HostBridge.setImmersive;
  if (!window.YQHost.setOrientation) window.YQHost.setOrientation = HostBridge.setOrientation;

  /* ---------- 3. iOS 样式修正 ---------- */
  function injectCss() {
    var css =
      'html,body{overscroll-behavior:none;-webkit-touch-callout:none;}' +
      'body{-webkit-user-select:none;user-select:none;}' +
      'input,textarea{-webkit-user-select:text;user-select:text;}' +
      '#app{min-height:100%;}';
    var s = document.createElement('style');
    s.id = '__ios_fix_css__';
    s.appendChild(document.createTextNode(css));
    (document.head || document.documentElement).appendChild(s);
  }

  /* ---------- 4. 内购：原生回传入口 ----------
     原生在 IAPManager.swift 的 IAPBridge 里调用 window.__yqIAP(...)，
     事件类型：products / ready / cancelled / pending / error / purchased / restored */
  function handleBilling(msg) {
    var t = msg.type;
    var data = msg.data;
    if (t === 'products') {
      var list = [];
      (data || []).forEach(function (p) {
        if (!p) return;
        var id = p.id || p.productid || p.productIdentifier || '';
        if (!id) return;
        list.push({ id: id, price: p.price || p.localizedPrice || '' });
      });
      if (typeof window.__yqOnProducts === 'function') { try { window.__yqOnProducts(list); } catch (e) {} }
      return;
    }
    if (t === 'ready') {
      if (typeof window.__yqOnIapReady === 'function') { try { window.__yqOnIapReady(); } catch (e) {} }
      return;
    }
    if (t === 'cancelled') {
      busy = false;
      if (typeof window.__yqOnPayFail === 'function') window.__yqOnPayFail('cancelled');
      return;
    }
    if (t === 'pending') {
      busy = false;
      if (typeof window.__yqOnPayFail === 'function') window.__yqOnPayFail('pending');
      return;
    }
    if (t === 'error') {
      busy = false;
      log('billing error', data && data.where, data && data.message);
      if (typeof window.__yqOnPayFail === 'function') window.__yqOnPayFail('error');
      return;
    }
    if (t === 'purchased' || t === 'restored') {
      var arr = Array.isArray(data) ? data : [];
      if (!arr.length) {
        busy = false;
        if (t === 'restored' && typeof window.__yqOnPayFail === 'function') window.__yqOnPayFail('nothing');
        return;
      }
      busy = false;
      refreshLifetime();
      if (typeof window.__yqOnPayDone === 'function') window.__yqOnPayDone(true);
      return;
    }
  }

  window.__yqIAP = function (json) {
    var obj = null;
    try { obj = typeof json === 'string' ? JSON.parse(json) : json; } catch (e) { return; }
    if (obj && obj.type) handleBilling(obj);
  };

  /* 让原生用 StoreKit currentEntitlements 刷新买断状态（会回调 window.__yqOnLifetime） */
  function refreshLifetime() {
    try {
      var b = bridge();
      if (b && typeof b.iapCheck === 'function') b.iapCheck();
    } catch (e) {}
  }

  /* ---------- 5. 内购：H5 接口 ---------- */
  var YQBilling = {
    refresh: function () {
      try {
        var b = bridge();
        if (b && typeof b.iapProducts === 'function') { b.iapProducts(); return; }
      } catch (e) {}
      log('bridge missing: iapProducts');
    },
    buy: function (pid, obf) {
      if (busy) return;
      busy = true;
      var p = String(pid || IOS_PIDS[0]);
      if (typeof window.__yqOnPayStart === 'function') { try { window.__yqOnPayStart(p); } catch (e) {} }
      try {
        var b = bridge();
        if (b && typeof b.iapBuy === 'function') { b.iapBuy(p); return; }
      } catch (e) {}
      busy = false;
      if (typeof window.__yqOnPayFail === 'function') window.__yqOnPayFail('error');
    },
    restore: function () {
      try {
        var b = bridge();
        if (b && typeof b.iapRestore === 'function') { b.iapRestore(); return; }
      } catch (e) {}
      if (typeof window.__yqOnPayFail === 'function') window.__yqOnPayFail('error');
    },
    ack: function () {},
    check: refreshLifetime
  };

  window.YQBilling = YQBilling;

  /* 交易状态变化（Ask to Buy 通过 / 家庭共享 / 退款）时，原生会投递一条记录，
     这里只做一件事：重新问一次权益，界面跟着变。 */
  window.__yqReplayPurchase = function () {
    try { refreshLifetime(); } catch (e) {}
  };

  /* ---------- 6. 启动 ---------- */
  function boot() {
    injectCss();
    pushInsets();
    setTimeout(pushInsets, 300);
    /* 拉一次商品价目（买断卡片要显示 App Store 本地化价格） */
    setTimeout(function () { try { YQBilling.refresh(); } catch (e) {} }, 1200);
    /* 启动即确认一次权益（只读 currentEntitlements，不弹 Apple ID 登录框） */
    setTimeout(function () { try { refreshLifetime(); } catch (e) {} }, 1500);
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
  else boot();

  window.addEventListener('resize', pushInsets);
  window.addEventListener('orientationchange', function () { setTimeout(pushInsets, 320); });
})();
