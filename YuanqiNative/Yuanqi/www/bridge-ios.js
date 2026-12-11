/* ============================================================
   源起 — iOS 原生桥接层（WKWebView ↔ Swift）
   ------------------------------------------------------------
   H5 通过本桥调用三样原生能力：

     1) window.YQHost.openUrl(url)       —— 用系统浏览器开外链（隐私政策 / 协议）
     2) window.YQHost.setImmersive(on)   —— 太阳系全屏时真隐藏状态栏
     3) CSS 变量 --status-h / --nav-h    —— 状态栏 / 底部手势条高度（style.css 第 3~5 行）

   这三样 iOS 都没有，本文件把它们补齐；另外补一套苹果内购桥：

     4) window.YQBilling.{refresh,buy,restore,ack}
        App Store 内购通道（非消耗型买断）。

   加载顺序：必须排在 config.js 之前。
   ============================================================ */
(function () {
  'use strict';

  var IOS_PIDS = ['yuanqi.lifetime'];   // 一次性买断（非消耗型），没有订阅
  var immersive = false;
  var channel = null;          // YQNative.payment 的 appleiap 渠道
  var channelTried = false;
  var productMap = {};         // pid -> {price}
  var busy = false;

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
        /* WebView 覆盖全屏但 env() 取不到时，用原生安全区兜底 */
        try {
          if (window.YQNative && YQNative.navigator && YQNative.navigator.getSafeAreaInsets) {
            var sa = YQNative.navigator.getSafeAreaInsets() || null;
            if (sa) {
              top = Math.max(top, sa.top || 0);
              bottom = Math.max(bottom, sa.bottom || 0);
            }
          }
        } catch (e) {}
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
      /* ① 壳用 evalJS 绑进来的函数（最可靠） */
      if (typeof window.__yqOpen === 'function' && window.__yqOpen(s)) return;
      /* ② 页面自己就能拿到原生桥 */
      if (window.YQNative && YQNative.runtime && YQNative.runtime.openURL) { YQNative.runtime.openURL(s); return; }
      /* ③ 交给壳（postMessage 通道） */
      if (window.YQHost && window.YQHost.postMessage) { window.YQHost.postMessage('open', s); return; }
      window.open(s, '_blank');
    } catch (e) {}
  }

  var HostBridge = {
    openUrl: openUrl,
    setImmersive: function (on) {
      immersive = !!on;
      try {
        if (window.YQNative && YQNative.navigator && YQNative.navigator.setFullscreen) {
          YQNative.navigator.setFullscreen(!!on);
        }
      } catch (e) {}
      pushInsets();
      setTimeout(pushInsets, 120);
      setTimeout(pushInsets, 400);
    }
  };

  if (!window.YQHost) window.YQHost = HostBridge;
  if (!window.YQHost.openUrl) window.YQHost.openUrl = HostBridge.openUrl;
  if (!window.YQHost.setImmersive) window.YQHost.setImmersive = HostBridge.setImmersive;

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

  /* ---------- 4. localStorage 兜底镜像 ---------- */
  var LS_PREFIX = 'ls.';

  function mirrorToNative() {
    try {
      if (!window.YQNative || !YQNative.storage) return;
      for (var i = 0; i < localStorage.length; i++) {
        var k = localStorage.key(i);
        if (!k) continue;
        var v = localStorage.getItem(k);
        if (v === null) continue;
        if (YQNative.storage.getItem(LS_PREFIX + k) !== v) YQNative.storage.setItem(LS_PREFIX + k, v);
      }
    } catch (e) {}
  }

  function restoreFromNative() {
    try {
      if (!window.YQNative || !YQNative.storage) return;
      var n = YQNative.storage.getLength ? YQNative.storage.getLength() : 0;
      for (var i = 0; i < n; i++) {
        var key = YQNative.storage.key(i);
        if (!key || key.indexOf(LS_PREFIX) !== 0) continue;
        var real = key.slice(LS_PREFIX.length);
        if (localStorage.getItem(real) === null) {
          var v = YQNative.storage.getItem(key);
          if (v !== null) localStorage.setItem(real, v);
        }
      }
    } catch (e) {}
  }

  /* ---------- 5. 内购：回传通道 ----------
     壳通过 wv.evalJS("window.__billing('{...}')") 回传；
     直连 YQNative.payment 时也走同一个处理函数，两路合一。 */
  function emitLocal(type, data) {
    handleBilling({ type: type, data: data === undefined ? null : data });
  }

  window.__billing = function (json) {
    var obj = null;
    try { obj = typeof json === 'string' ? JSON.parse(json) : json; } catch (e) { return; }
    if (obj && obj.type) handleBilling(obj);
  };

  /* 购买 / 恢复成功 → 立刻向原生要一次 StoreKit 权益，解锁只认 Apple 的记录。
     不走服务端验单：非消耗型项目的权威来源就是 Transaction.currentEntitlements，
     这样断网、服务器宕机都不会出现「付了钱没开通」。 */
  function handleBilling(msg) {
    var t = msg.type;
    var data = msg.data;
    if (t === 'products') {
      (data || []).forEach(function (p) { if (p && p.id) productMap[p.id] = p; });
      if (typeof window.__yqOnProducts === 'function') { try { window.__yqOnProducts(data); } catch (e) {} }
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
      var list = Array.isArray(data) ? data : [];
      if (!list.length) {
        busy = false;
        /* 恢复购买但没有任何历史订单：静默处理 */
        if (t === 'restored' && typeof window.__yqOnPayFail === 'function') window.__yqOnPayFail('nothing');
        return;
      }
      busy = false;
      refreshLifetime();
      if (typeof window.__yqOnPayDone === 'function') window.__yqOnPayDone(true);
      return;
    }
  }

  /* 让原生用 StoreKit currentEntitlements 刷新买断状态（会回调 window.__yqOnLifetime） */
  function refreshLifetime() {
    try {
      if (channel && typeof channel.checkLifetime === 'function') {
        channel.checkLifetime();
        return;
      }
    } catch (e) {}
    try {
      if (window.YQNative && YQNative.payment && YQNative.payment.getChannels) {
        YQNative.payment.getChannels(function (chs) {
          var c = (chs || []).filter(function (x) { return x && x.id === 'appleiap'; })[0];
          if (c && typeof c.checkLifetime === 'function') c.checkLifetime();
        });
      }
    } catch (e) {}
  }

  /* ---------- 6. 结算说明 ----------
     非消耗型项目不等待服务端：原生在 StoreKit 校验通过后立即 finish 交易，
     解锁状态以 currentEntitlements 为唯一权威。这里不再有收据上传逻辑。 */

  /* ---------- 7. 内购：H5 → 原生 ---------- */
  function shellSend(m) {
    try {
      if (window.YQHost && window.YQHost.postMessage) { window.YQHost.postMessage('msg', m); return true; }
    } catch (e) {}
    return false;
  }

  /* 直连 YQNative.payment（页面里能拿到原生能力时首选，避开 postMessage 的时机坑） */
  function directChannel(cb) {
    if (channel) { cb(channel); return true; }
    if (!window.YQNative || !YQNative.payment || !YQNative.payment.getChannels) return false;
    if (channelTried) return false;
    channelTried = true;
    try {
      YQNative.payment.getChannels(function (chs) {
        var c = (chs || []).filter(function (x) { return x && x.id === 'appleiap'; })[0] || null;
        channel = c;
        if (c) cb(c);
        else emitLocal('error', { where: 'channel', message: 'appleiap missing' });
      }, function (err) {
        emitLocal('error', { where: 'channel', message: (err && err.message) || 'getChannels failed' });
      });
      return true;
    } catch (e) { return false; }
  }

  function directProducts(c) {
    var ask = c.requestOrder || c.getProducts;
    if (typeof ask !== 'function') { emitLocal('error', { where: 'products', message: 'no requestOrder' }); return; }
    ask.call(c, IOS_PIDS, function (list) {
      var arr = [];
      (list || []).forEach(function (p) {
        var id = p.productid || p.productIdentifier || '';
        if (IOS_PIDS.indexOf(id) >= 0) arr.push({ id: id, price: p.localizedPrice || p.price || '' });
      });
      emitLocal('products', arr);
      emitLocal('ready', null);
    }, function (err) {
      emitLocal('error', { where: 'products', message: (err && err.message) || 'getProducts failed' });
    });
  }

  var YQBilling = {
    refresh: function () {
      if (directChannel(function (c) { directProducts(c); })) return;
      shellSend({ t: 'refresh' });
    },
    buy: function (pid, obf) {
      if (busy) return;
      busy = true;
      var p = String(pid || IOS_PIDS[0]);
      if (typeof window.__yqOnPayStart === 'function') { try { window.__yqOnPayStart(p); } catch (e) {} }
      if (directChannel(function (c) { directBuy(c, p, obf); })) return;
      if (!shellSend({ t: 'buy', pid: p, obf: String(obf || '') })) {
        busy = false;
        emitLocal('error', { where: 'buy', message: 'no native channel' });
      }
    },
    restore: function () {
      if (directChannel(function (c) { directRestore(c); })) return;
      shellSend({ t: 'restore' });
    },
    ack: function () { shellSend({ t: 'ack' }); }
  };

  function directBuy(c, pid, obf) {
    try {
      if (typeof c.request !== 'function') { shellSend({ t: 'buy', pid: pid, obf: String(obf || '') }); return; }
      c.request({ productid: pid, username: String(obf || '') }, function (ev) {
        var r = Array.isArray(ev) ? (ev[0] || {}) : (ev || {});
        var receipt = r.transactionReceipt
          || (r.orderInfo && r.orderInfo.transactionReceipt)
          || r.rawReceipt || '';
        if (!receipt) { emitLocal('error', { where: 'buy', message: 'receipt missing' }); return; }
        emitLocal('purchased', [{ token: receipt, products: [pid], acknowledged: false }]);
      }, function (err) {
        var code = err && (err.errCode !== undefined ? err.errCode : err.code);
        if (code === 2 || code === '2') emitLocal('cancelled', null);
        else emitLocal('error', { where: 'buy', message: (err && err.message) || ('pay failed ' + code) });
      });
    } catch (e) {
      shellSend({ t: 'buy', pid: pid, obf: String(obf || '') });
    }
  }

  function directRestore(c) {
    var ask = c.restoreComplateRequest || c.restoreCompleted;
    if (typeof ask !== 'function') { shellSend({ t: 'restore' }); return; }
    try {
      ask.call(c, {}, function (items) {
        var out = [];
        (items || []).forEach(function (it) {
          var pid = it.productid || it.productIdentifier || '';
          var receipt = it.transactionReceipt || '';
          if (IOS_PIDS.indexOf(pid) >= 0 && receipt) out.push({ token: receipt, products: [pid], acknowledged: true });
        });
        emitLocal('restored', out);
      }, function () { emitLocal('restored', []); });
    } catch (e) { shellSend({ t: 'restore' }); }
  }

  window.YQBilling = YQBilling;

  /* 交易状态变化（Ask to Buy 通过 / 家庭共享 / 退款）时，原生会投递一条记录，
     这里只做一件事：重新问一次权益，界面跟着变。 */
  window.__yqReplayPurchase = function () {
    try { refreshLifetime(); } catch (e) {}
  };

  /* 主动刷新权益（付费墙打开、回到前台时调用） */
  YQBilling.check = refreshLifetime;

  /* ---------- 8. 启动 ---------- */
  function boot() {
    injectCss();
    restoreFromNative();
    pushInsets();
    setTimeout(pushInsets, 300);
    setTimeout(mirrorToNative, 2000);
    setTimeout(mirrorToNative, 8000);
    /* 拉一次商品价目（买断卡片要显示 App Store 本地化价格） */
    setTimeout(function () { try { YQBilling.refresh(); } catch (e) {} }, 1200);
    /* 启动即确认一次权益（只读 currentEntitlements，不弹 Apple ID 登录框） */
    setTimeout(function () { try { refreshLifetime(); } catch (e) {} }, 1500);
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
  else boot();

  window.addEventListener('resize', pushInsets);
  window.addEventListener('orientationchange', function () { setTimeout(pushInsets, 320); });
  document.addEventListener('visibilitychange', function () {
    if (document.visibilityState === 'hidden') mirrorToNative();
  });
  window.addEventListener('pagehide', mirrorToNative);

  document.addEventListener('yqready', function () {
    pushInsets();
    setTimeout(pushInsets, 200);
    try { YQBilling.refresh(); } catch (e) {}
  }, false);

  setTimeout(function () {
    try { if (window.YQNative && YQNative.navigator) YQNative.navigator.closeSplashscreen(); } catch (e) {}
  }, 1500);
})();
