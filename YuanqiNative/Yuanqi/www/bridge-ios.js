/* ============================================================
   源起 — iOS 桥接层（HBuilderX 云打包 / uni-app web-view）
   ------------------------------------------------------------
   原工程是照 Android WebView 写的，H5 里依赖三样原生能力：

     1) window.Android.openUrl(url)      —— 用系统浏览器开外链（隐私政策 / 协议）
     2) window.Android.setImmersive(on)  —— 太阳系全屏时真隐藏状态栏
     3) CSS 变量 --status-h / --nav-h    —— 状态栏 / 底部手势条高度（style.css 第 3~5 行）

   这三样 iOS 都没有，本文件把它们补齐；另外补一套苹果内购桥：

     4) window.AndroidBilling.{refresh,buy,restore,ack}
        与安卓 Google Play 那套协议同名同参数，H5 侧只按平台分流付款通道。

   加载顺序：必须排在 uni.webview.js 之后、config.js 之前。
   ============================================================ */
(function () {
  'use strict';

  var IOS_PIDS = ['yuanqi.lifetime'];   // 一次性买断（非消耗型），没有订阅
  var immersive = false;
  var channel = null;          // plus.payment 的 appleiap 渠道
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
          if (window.plus && plus.navigator && plus.navigator.getSafeAreaInsets) {
            var sa = plus.navigator.getSafeAreaInsets() || null;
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

  /* ---------- 2. 补出安卓桥 ---------- */
  function openUrl(url) {
    try {
      if (!url) return;
      var s = String(url);
      /* ① 壳用 evalJS 绑进来的函数（最可靠） */
      if (typeof window.__yqOpen === 'function' && window.__yqOpen(s)) return;
      /* ② 页面自己就能拿到 plus */
      if (window.plus && plus.runtime && plus.runtime.openURL) { plus.runtime.openURL(s); return; }
      /* ③ 交给壳（uni.postMessage 通道） */
      if (window.uni && window.uni.postMessage) { window.uni.postMessage({ data: { t: 'open', url: s } }); return; }
      window.open(s, '_blank');
    } catch (e) {}
  }

  var AndroidBridge = {
    openUrl: openUrl,
    setImmersive: function (on) {
      immersive = !!on;
      try {
        if (window.plus && plus.navigator && plus.navigator.setFullscreen) {
          plus.navigator.setFullscreen(!!on);
        }
      } catch (e) {}
      pushInsets();
      setTimeout(pushInsets, 120);
      setTimeout(pushInsets, 400);
    }
  };

  if (!window.Android) window.Android = AndroidBridge;
  if (!window.Android.openUrl) window.Android.openUrl = AndroidBridge.openUrl;
  if (!window.Android.setImmersive) window.Android.setImmersive = AndroidBridge.setImmersive;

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
      if (!window.plus || !plus.storage) return;
      for (var i = 0; i < localStorage.length; i++) {
        var k = localStorage.key(i);
        if (!k) continue;
        var v = localStorage.getItem(k);
        if (v === null) continue;
        if (plus.storage.getItem(LS_PREFIX + k) !== v) plus.storage.setItem(LS_PREFIX + k, v);
      }
    } catch (e) {}
  }

  function restoreFromNative() {
    try {
      if (!window.plus || !plus.storage) return;
      var n = plus.storage.getLength ? plus.storage.getLength() : 0;
      for (var i = 0; i < n; i++) {
        var key = plus.storage.key(i);
        if (!key || key.indexOf(LS_PREFIX) !== 0) continue;
        var real = key.slice(LS_PREFIX.length);
        if (localStorage.getItem(real) === null) {
          var v = plus.storage.getItem(key);
          if (v !== null) localStorage.setItem(real, v);
        }
      }
    } catch (e) {}
  }

  /* ---------- 5. 内购：回传通道 ----------
     壳通过 wv.evalJS("window.__billing('{...}')") 回传；
     直连 plus.payment 时也走同一个处理函数，两路合一。 */
  function emitLocal(type, data) {
    handleBilling({ type: type, data: data === undefined ? null : data });
  }

  window.__billing = function (json) {
    var obj = null;
    try { obj = typeof json === 'string' ? JSON.parse(json) : json; } catch (e) { return; }
    if (obj && obj.type) handleBilling(obj);
  };

  /* 购买成功 → 把收据交给服务端验单 → 开通会员 */
  function handleBilling(msg) {
    var t = msg.type;
    var data = msg.data;
    if (t === 'products') {
      (data || []).forEach(function (p) { if (p && p.id) productMap[p.id] = p; });
      if (typeof window.__yqOnProducts === 'function') { try { window.__yqOnProducts(data); } catch (e) {} }
      return;
    }
    if (t === 'local_records') {
      /* 本机购买记录（原生 UserDefaults 落盘）：镜像到 H5 仅供对账/客服排查，
         不参与解锁判定 —— 解锁权威是 StoreKit currentEntitlements + 服务端收据校验。 */
      try { localStorage.setItem('yuanqi_local_purchases', JSON.stringify(Array.isArray(data) ? data : [])); } catch (e) {}
      if (typeof window.__yqOnLocalRecords === 'function') { try { window.__yqOnLocalRecords(data); } catch (e) {} }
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
      var token = '', tid = '';
      for (var i = 0; i < list.length; i++) {
        if (list[i] && list[i].token) {
          token = list[i].token;
          tid = list[i].transactionId || '';
          break;
        }
      }
      if (!token) {
        busy = false;
        /* 恢复购买但没有任何历史订单：静默处理 */
        if (t === 'restored' && typeof window.__yqOnPayFail === 'function') window.__yqOnPayFail('nothing');
        return;
      }
      verifyReceipt(token, tid);
      return;
    }
  }

  /* ---------- 6. 服务端验单（严格：只有 Apple 权威确认才结算交易） ---------- */
  /* 服务端确认成功后，才通知原生 finish 交易；transactionId 由原生缓存校验防伪造 */
  function finishNativeTransaction(tid) {
    if (!tid) return;
    try {
      if (channel && typeof channel.finishTransaction === 'function') {
        channel.finishTransaction(tid);
        return;
      }
    } catch (e) {}
    try {
      if (window.plus && plus.payment && plus.payment.getChannels) {
        plus.payment.getChannels(function (chs) {
          var c = (chs || []).filter(function (x) { return x && x.id === 'appleiap'; })[0];
          if (c && typeof c.finishTransaction === 'function') c.finishTransaction(tid);
        });
      }
    } catch (e) {}
  }

  function verifyReceipt(token, tid) {
    function done(ok, json) {
      busy = false;
      try {
        if (ok) {
          /* 免注册买断：有账号就更新账号信息；没账号（匿名买断）也不影响解锁 */
          if (json && json.user) {
            if (typeof ACCT_USER !== 'undefined') ACCT_USER = json.user;
            if (typeof acctSaveToken === 'function' && typeof acctToken === 'function') {
              acctSaveToken(acctToken(), json.user);
            }
            if (typeof msSaveEnt === 'function' && json.user.access) msSaveEnt(json.user.access);
            if (typeof syncAcctUI === 'function') syncAcctUI();
          }
          /* ★ 服务端验单通过 → 现在才结算（finish）交易 */
          finishNativeTransaction(tid);
          /* ★ 免注册买断：让原生用 StoreKit currentEntitlements 注入 __yqLifetime。
             这样即使没登录账号，msAccess() 也能立即判定为已买断。 */
          try {
            if (channel && typeof channel.checkLifetime === 'function') channel.checkLifetime();
            else if (window.plus && plus.payment && plus.payment.getChannels) {
              plus.payment.getChannels(function (chs) {
                var c = (chs || []).filter(function (x) { return x && x.id === 'appleiap'; })[0];
                if (c && typeof c.checkLifetime === 'function') c.checkLifetime();
              });
            }
          } catch (e) {}
        }
      } catch (e) {}
      if (typeof window.__yqOnPayDone === 'function') window.__yqOnPayDone(!!ok, json);
      /* 无论成败都刷一次权限，把 paid_until 落到界面上 */
      try { if (typeof msSync === 'function') msSync(); } catch (e) {}
      try { if (typeof msRender === 'function') msRender(); } catch (e) {}
    }

    /* 优先用 account.js 的统一请求层（带 X-Token、主域名 + IP 兜底） */
    if (typeof acctApi === 'function') {
      acctApi('/billing/apple', { method: 'POST', body: { purchase_token: token } }).then(function (r) {
        done(r.status === 200 && r.json && r.json.ok, r.json);
      }).catch(function () { done(false, null); });
      return;
    }

    /* 兜底：account.js 还没加载完时的裸请求 */
    var base = (typeof YQ_API !== 'undefined') ? YQ_API : 'https://99hpwo.com/yuanqi/api';
    var headers = { 'Content-Type': 'application/json', 'X-Platform': 'ios' };
    try { var tk = localStorage.getItem('origin_token'); if (tk) headers['X-Token'] = tk; } catch (e) {}
    fetch(base.replace(/\/$/, '') + '/billing/apple', {
      method: 'POST', headers: headers, cache: 'no-store',
      body: JSON.stringify({ purchase_token: token })
    }).then(function (r) { return r.json().catch(function () { return null; }); })
      .then(function (j) { done(!!(j && j.ok), j); })
      .catch(function () { done(false, null); });
  }

  /* ---------- 7. 内购：H5 → 原生 ---------- */
  function shellSend(m) {
    try {
      if (window.uni && window.uni.postMessage) { window.uni.postMessage({ data: m }); return true; }
    } catch (e) {}
    return false;
  }

  /* 直连 plus.payment（页面里能拿到原生能力时首选，避开 uni.postMessage 的时机坑） */
  function directChannel(cb) {
    if (channel) { cb(channel); return true; }
    if (!window.plus || !plus.payment || !plus.payment.getChannels) return false;
    if (channelTried) return false;
    channelTried = true;
    try {
      plus.payment.getChannels(function (chs) {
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

  var AndroidBilling = {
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

  window.AndroidBilling = AndroidBilling;

  /* 启动补单入口：原生把上次"扣款成功但没走到服务端确认"的未结算交易重新投递，
     这里再走一遍严格验单；成功才 finish，避免用户付了钱拿不到会员。 */
  window.__yqReplayPurchase = function (item) {
    if (!item || !item.token) return;
    try { verifyReceipt(item.token, item.transactionId || ''); } catch (e) {}
  };

  /* 标记平台：account.js 靠它带 X-Platform: ios，服务端据此给 3 天试用 */
  window.__billingPlatform = 'apple';

  /* ---------- 8. 启动 ---------- */
  function boot() {
    injectCss();
    restoreFromNative();
    pushInsets();
    setTimeout(pushInsets, 300);
    setTimeout(mirrorToNative, 2000);
    setTimeout(mirrorToNative, 8000);
    /* 拉一次商品价目（买断卡片要显示 App Store 本地化价格） */
    setTimeout(function () { try { AndroidBilling.refresh(); } catch (e) {} }, 1200);
    /* 拉一次本机购买记录（原生 UserDefaults 落盘）镜像到 localStorage，供换机对账。
       解锁不依赖它；仅作本地留存，真正权威是 StoreKit + 服务端收据校验。 */
    setTimeout(function () {
      try {
        if (channel && typeof channel.localRecords === 'function') channel.localRecords();
      } catch (e) {}
    }, 1600);
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
  else boot();

  window.addEventListener('resize', pushInsets);
  window.addEventListener('orientationchange', function () { setTimeout(pushInsets, 320); });
  document.addEventListener('visibilitychange', function () {
    if (document.visibilityState === 'hidden') mirrorToNative();
  });
  window.addEventListener('pagehide', mirrorToNative);

  document.addEventListener('plusready', function () {
    pushInsets();
    setTimeout(pushInsets, 200);
    try { AndroidBilling.refresh(); } catch (e) {}
  }, false);

  setTimeout(function () {
    try { if (window.plus && plus.navigator) plus.navigator.closeSplashscreen(); } catch (e) {}
  }, 1500);
})();
