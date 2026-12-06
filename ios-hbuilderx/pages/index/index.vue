<template>
  <!-- 全屏 web-view：加载 hybrid/html 里的同一份 H5（与安卓 APK 同源）
       启动地址不带任何参数：语言 / 上次选择全部由 H5 自己的 localStorage 决定，
       带参数会把用户手动切过的设置又掰回去。 -->
  <web-view src="/hybrid/html/index.html" @message="onMessage"></web-view>
</template>

<script>
/* ============================================================================
   源起 · iOS 壳（HBuilderX 云打包 + appleiap 内购模块）
   ----------------------------------------------------------------------------
   壳只做四件事，其它全交给 H5：
     1. 方向控制：iPhone 锁竖屏；iPad 横竖自由（+ manifest 四方向配置）
     2. 把 iOS 安全区（刘海 / 底部小黑条 / 横屏左右圆角）写成
        --status-h / --nav-h / --safe-l / --safe-r 给 H5
     3. 把「用系统浏览器打开外链」绑到 H5（window.__yqOpen）
     4. 苹果内购：H5 的 window.AndroidBilling.buy(pid, obf) → plus.payment(appleiap)
        → transactionReceipt → H5 POST /billing/apple 服务端验单 → 开通会员

   商品 ID 必须与 App Store Connect 里建的一致，也要和服务端 APPLE_IDS 对得上：
     yuanqi.lifetime —— 非消耗型项目（一次性买断，永久使用）
   ⚠️ 本工程**不做订阅**：不建自动续期订阅、没有自动续费，
   App Store 那边只需要建一个「非消耗型项目」。
   ============================================================================ */

const PIDS = ['yuanqi.lifetime'];

/* 安全区注入：
   · 竖屏要 top / bottom；iPad 横屏还要 left / right（刘海侧 / Home 指示条侧）
   · 沉浸式时 webview 占满整屏，状态栏浮在内容上 → 让出状态栏高度
   · 非沉浸式时 webview 已经在状态栏下方 → 再让就多空一条，写 0 反而错，
     所以拿不到/不该让时**不写**，交给 H5 里 env() 的兜底 */
const SAFE_AREA_JS = [
  '(function(){',
  '  var d = document.documentElement; if (!d) return;',
  '  function put(n, px){ if (px > 0) d.style.setProperty(n, px + "px"); }',
  '  function envPx(prop, vertical){',
  '    var p = document.createElement("div");',
  '    p.style.cssText = "position:fixed;left:0;top:0;width:0;height:0;visibility:hidden;pointer-events:none;";',
  '    p.style[vertical ? "height" : "width"] = "env(" + prop + ", 0px)";',
  '    (document.body || d).appendChild(p);',
  '    var r = p.getBoundingClientRect();',
  '    var v = vertical ? r.height : r.width;',
  '    if (p.parentNode) p.parentNode.removeChild(p);',
  '    return v || 0;',
  '  }',
  '  var eTop = 0, eBottom = 0, eLeft = 0, eRight = 0;',
  '  try {',
  '    eTop = envPx("safe-area-inset-top", true);',
  '    eBottom = envPx("safe-area-inset-bottom", true);',
  '    eLeft = envPx("safe-area-inset-left", false);',
  '    eRight = envPx("safe-area-inset-right", false);',
  '  } catch (e) {}',
  '  var sTop = 0, sBottom = 0, sLeft = 0, sRight = 0;',
  '  try {',
  '    var sa = (plus.navigator.getSafeAreaInsets && plus.navigator.getSafeAreaInsets()) || null;',
  '    if (sa) {',
  '      sTop = sa.top || 0; sBottom = sa.bottom || 0;',
  '      sLeft = sa.left || 0; sRight = sa.right || 0;',
  '    }',
  '  } catch (e) {}',
  '  var immersed = true;',
  '  try {',
  '    if (plus.navigator.isImmersedStatusbar) {',
  '      var im = plus.navigator.isImmersedStatusbar();',
  '      if (im === false || im === "false") immersed = false;',
  '    }',
  '  } catch (e) {}',
  '  var top = immersed ? Math.max(eTop, sTop) : 0;',
  '  put("--status-h", top);',
  '  put("--nav-h", Math.max(eBottom, sBottom));',
  '  put("--safe-l", Math.max(eLeft, sLeft));',
  '  put("--safe-r", Math.max(eRight, sRight));',
  '})();'
].join('\n');

/* H5 侧能力注入（幂等，可反复 evalJS）：
   · window.__yqOpen        —— 必成的「系统浏览器打开外链」
   · window.Android.openUrl —— 源起 H5 原本只认安卓的这个桥
   · window.__yqShellReady  —— 告诉 H5「壳在，内购走壳通道」 */
const SHIM_JS = [
  '(function(){',
  '  window.__yqOpen = function(u){',
  '    try { if (window.plus && plus.runtime && plus.runtime.openURL) { plus.runtime.openURL(String(u)); return true; } } catch (e) {}',
  '    try { if (window.plus && plus.runtime && plus.runtime.openWeb) { plus.runtime.openWeb(String(u)); return true; } } catch (e) {}',
  '    return false;',
  '  };',
  '  if (!window.Android) window.Android = {};',
  '  if (!window.Android.openUrl) window.Android.openUrl = function(u){ window.__yqOpen(u); };',
  '  window.__yqShellReady = true;',
  '  /* iPad 标记（H5 的 UA 检测兜底；iPadOS 13+ UA 伪装 Mac，这里用壳的 deviceType 覆盖） */',
  '  window.__yqIsPad = window.__yqIsPad || __PAD_FLAG__;',
  '  if (window.__yqIsPad) document.body.classList.add("is-pad");',
  '})();'
].join('\n');

export default {
  data() {
    return {
      channel: null,        // appleiap 支付渠道
      products: {},         // pid -> 商品对象
      injectTimer: null,
      lastPid: ''
    };
  },
  onReady() {
    // #ifdef APP-PLUS
    this.syncOrientation();
    this.styleStatusBar();
    this.setupIap();
    // 轮询注入（页面可能重载/首帧未就绪 / 横竖屏切换后）；脚本幂等
    this.injectTimer = setInterval(() => this.injectBridge(), 500);
    setTimeout(() => { if (this.injectTimer) clearInterval(this.injectTimer); }, 30000);
    // #endif
  },
  onShow() {
    // #ifdef APP-PLUS
    this.syncOrientation();
    this.styleStatusBar();
    // #endif
  },
  onUnload() {
    if (this.injectTimer) clearInterval(this.injectTimer);
  },
  methods: {
    /* 设备形态：uni 的 deviceType 在 App 端返回 phone / pad；
       兜底按屏幕短边判断（iPad mini 也有 744pt，远大于任何手机）。 */
    isPad() {
      // #ifdef APP-PLUS
      try {
        const info = uni.getSystemInfoSync();
        if (info.deviceType === 'pad') return true;
        if (info.platform === 'ios' && Math.min(info.screenWidth || 0, info.screenHeight || 0) >= 700) return true;
      } catch (e) {}
      // #endif
      return false;
    },
    /* 方向：iPhone 锁竖屏保持手机体验；iPad 跟随系统横竖自由。
       manifest 已声明四方向，iPad 上 'all' 即解锁到系统当前方向。 */
    syncOrientation() {
      // #ifdef APP-PLUS
      try {
        plus.screen.lockOrientation(this.isPad() ? 'all' : 'portrait-primary');
      } catch (e) {}
      // #endif
    },
    /* 深色底 + 白色状态栏文字（云打包生成的 Info.plist 不受本地控制，运行时强改） */
    styleStatusBar() {
      // #ifdef APP-PLUS
      try { if (plus.navigator.setStatusBarStyle) plus.navigator.setStatusBarStyle('light'); } catch (e) {}
      try { if (plus.navigator.setStatusBarBackground) plus.navigator.setStatusBarBackground('#000000'); } catch (e) {}
      // #endif
    },
    /* 找到加载 H5 的那个子 webview（多 webview 时不能写死取最后一个） */
    wv() {
      // #ifdef APP-PLUS
      const HIT = 'index.html';
      const urlOf = (w) => { try { return (w && w.getURL) ? (w.getURL() || '') : ''; } catch (e) { return ''; } };
      try {
        const cur = plus.webview.currentWebview();
        const kids = (cur && cur.children) ? cur.children() : [];
        for (let i = 0; i < kids.length; i++) if (urlOf(kids[i]).indexOf(HIT) >= 0) return kids[i];
      } catch (e) {}
      try {
        const all = plus.webview.all() || [];
        for (let i = 0; i < all.length; i++) if (urlOf(all[i]).indexOf(HIT) >= 0) return all[i];
      } catch (e) {}
      return null;
      // #endif
      // #ifndef APP-PLUS
      return null;
      // #endif
    },
    injectBridge() {
      const wv = this.wv();
      if (!wv || !wv.evalJS) return;
      wv.evalJS(SAFE_AREA_JS);
      wv.evalJS(SHIM_JS.replace('__PAD_FLAG__', this.isPad() ? 'true' : 'false'));
    },
    /* ── 回传 H5 ───────────────────────────────── */
    emit(type, data) {
      const wv = this.wv();
      if (!wv || !wv.evalJS) return;
      const payload = JSON.stringify({ type, data: data === undefined ? null : data });
      const safe = payload.replace(/\\/g, '\\\\').replace(/'/g, "\\'");
      wv.evalJS("window.__billing && window.__billing('" + safe + "')");
    },
    /* ── 渠道与商品 ─────────────────────────────── */
    setupIap() {
      // #ifdef APP-PLUS
      plus.payment.getChannels((chs) => {
        const c = (chs || []).find(x => x.id === 'appleiap');
        if (!c) {
          this.emit('error', { where: 'channel', message: 'appleiap channel missing（manifest 是否加了 Payment 模块）' });
          return;
        }
        this.channel = c;
        this.loadProducts();
      }, (err) => {
        this.emit('error', { where: 'channel', message: (err && err.message) || 'getChannels failed' });
      });
      // #endif
    },
    loadProducts() {
      // #ifdef APP-PLUS
      if (!this.channel) return;
      /* 苹果渠道取商品的方法名各 SDK 版本不同，两个都认；都不会就报错，
         免得付费墙永远停在「价格获取中」 */
      const ask = this.channel.requestOrder || this.channel.getProducts;
      if (typeof ask !== 'function') {
        this.emit('error', { where: 'products', message: 'no requestOrder/getProducts' });
        return;
      }
      ask.call(this.channel, PIDS, (list) => {
        const arr = [];
        (list || []).forEach((p) => {
          const id = p.productid || p.productIdentifier || '';
          this.products[id] = p;
          if (PIDS.indexOf(id) >= 0) arr.push({ id, price: p.localizedPrice || p.price || '' });
        });
        this.emit('products', arr);
        this.emit('ready', null);
      }, (err) => {
        this.emit('error', { where: 'products', message: (err && err.message) || 'getProducts failed' });
      });
      // #endif
    },
    /* ── 购买 ───────────────────────────────────── */
    buy(pid, obf) {
      // #ifdef APP-PLUS
      if (!this.channel) { this.emit('error', { where: 'buy', message: 'iap not ready' }); return; }
      this.lastPid = pid;
      /* username = 账号标识（邮箱），苹果侧用于对账 / 防共享。
         ⚠️ 不开 manualFinishTransaction：DCloud 内部管收据，开了反而会
            因为 shell 拿不到 ack 导致交易长期悬挂。 */
      const order = { productid: pid, username: String(obf || '') };
      plus.payment.request(this.channel, order, (ev) => {
        const r = Array.isArray(ev) ? (ev[0] || {}) : (ev || {});
        const receipt = r.transactionReceipt
          || (r.orderInfo && r.orderInfo.transactionReceipt)
          || r.rawReceipt || '';
        if (!receipt) { this.emit('error', { where: 'buy', message: 'receipt missing' }); return; }
        this.emit('purchased', [{ token: receipt, products: [pid], acknowledged: false }]);
      }, (err) => {
        const code = err && (err.errCode !== undefined ? err.errCode : err.code);
        if (code === 2 || code === '2') this.emit('cancelled', null);
        else this.emit('error', { where: 'buy', message: (err && err.message) || ('pay failed ' + code) });
      });
      // #endif
    },
    /* ── 恢复购买 ───────────────────────────────── */
    restore() {
      // #ifdef APP-PLUS
      if (!this.channel) { this.emit('restored', []); return; }
      const ask = this.channel.restoreComplateRequest || this.channel.restoreCompleted;
      if (typeof ask !== 'function') { this.emit('restored', []); return; }
      /* 官方签名 restoreComplateRequest(options, successCB)，options 必传 */
      ask.call(this.channel, {}, (items) => {
        const out = [];
        (items || []).forEach((it) => {
          const pid = it.productid || it.productIdentifier || '';
          const receipt = it.transactionReceipt || '';
          if (PIDS.indexOf(pid) >= 0 && receipt) out.push({ token: receipt, products: [pid], acknowledged: true });
        });
        this.emit('restored', out);
      }, (err) => {
        // 没有历史购买时苹果会报「不能恢复」，按空处理，不惊扰用户
        this.emit('restored', []);
        if (err) { try { console.warn('[restore]', err); } catch (e) {} }
      });
      // #endif
    },
    /* ── 合规页：一律系统浏览器（有返回、能看到内容，审核也认） ── */
    openUrl(url) {
      // #ifdef APP-PLUS
      if (!url) return;
      try { if (plus.runtime && plus.runtime.openURL) { plus.runtime.openURL(String(url)); return; } } catch (e) {}
      try { if (plus.runtime && plus.runtime.openWeb) plus.runtime.openWeb(String(url)); } catch (e) {}
      // #endif
    },
    /* ── H5 → 壳 消息（uni.postMessage 通道，兜底用） ── */
    onMessage(e) {
      const list = (e && e.detail && e.detail.data) || [];
      const arr = Array.isArray(list) ? list : [list];
      arr.forEach((m) => {
        if (!m || typeof m !== 'object') return;
        const t = m.t;
        if (!t) return;
        switch (t) {
          case 'refresh': this.setupIap(); break;
          case 'buy': this.buy(String(m.pid || ''), String(m.obf || '')); break;
          case 'restore': this.restore(); break;
          case 'open': this.openUrl(String(m.url || '')); break;
          case 'ack': break;   // DCloud 内部管交易，无需显式 finish
          default: break;
        }
      });
    }
  }
};
</script>
