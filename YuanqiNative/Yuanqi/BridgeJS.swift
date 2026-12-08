import Foundation

/// 在页面任何脚本之前注入的桥接层。
/// 目标：让 ios-hbuilderx/hybrid/html 里的 H5 一行都不用改，
/// 就能以为自己跑在 HBuilderX/plus 环境里。
enum BridgeJS {
    static let source: String = """
    (function(){
      'use strict';
      function send(o){
        try { window.webkit.messageHandlers.yuanqi.postMessage(o); } catch(e){}
      }

      /* ---------- 1. plus.storage → localStorage（WKWebView 自带持久化） ---------- */
      var PREFIX = 'plus.';
      var storage = {
        getItem: function(k){ try { return localStorage.getItem(PREFIX + k); } catch(e){ return null; } },
        setItem: function(k,v){ try { localStorage.setItem(PREFIX + k, String(v)); } catch(e){} },
        removeItem: function(k){ try { localStorage.removeItem(PREFIX + k); } catch(e){} },
        getLength: function(){ try { return localStorage.length; } catch(e){ return 0; } },
        key: function(i){
          try {
            var real = localStorage.key(i);
            if (real && real.indexOf(PREFIX) === 0) return real.slice(PREFIX.length);
            return null;
          } catch(e){ return null; }
        },
        clear: function(){
          try {
            var del = [];
            for (var i=0;i<localStorage.length;i++){
              var k = localStorage.key(i);
              if (k && k.indexOf(PREFIX) === 0) del.push(k);
            }
            del.forEach(function(k){ localStorage.removeItem(k); });
          } catch(e){}
        }
      };

      /* ---------- 2. plus.runtime / navigator ---------- */
      var runtime = {
        openURL: function(url){ send({t:'open', url:String(url)}); },
        appInfo: function(){ return { appid: '__UNI__E57BBE1', version: '3.4.0' }; }
      };
      var navigatorPlus = {
        getSafeAreaInsets: function(){
          return { top: 0, bottom: 0, left: 0, right: 0 };
        },
        setFullscreen: function(on){ send({t:'immersive', on: !!on}); },
        closeSplashscreen: function(){},
        setStatusBarStyle: function(){},
        setStatusBarBackground: function(){}
      };

      /* ---------- 3. plus.payment.appleiap ---------- */
      function channel(){
        return {
          id: 'appleiap',
          description: 'App Store 内购',
          requestOrder: function(pids, ok, fail){
            send({t:'iap_products'});
            // 原生回传 products/ready 会走 window.__billing，
            // 这里同时把回调挂上，兼容 bridge-ios.js 的 directProducts
            window.__yqProductsOK = ok || function(){};
            window.__yqProductsFail = fail || function(){};
          },
          request: function(opt, ok, fail){
            window.__yqBuyOK = ok || function(){};
            window.__yqBuyFail = fail || function(){};
            send({t:'iap_buy', pid: String(opt && opt.productid || 'yuanqi.lifetime'),
                  obf: String(opt && opt.username || '')});
          },
          restoreComplateRequest: function(opt, ok, fail){
            window.__yqRestoreOK = ok || function(){};
            window.__yqRestoreFail = fail || function(){};
            send({t:'iap_restore'});
          },
          /* 服务端验单通过后才结算：bridge-ios.js 验单成功后调用。
             transactionId 由原生缓存校验，防止伪造 ID 误结算。 */
          finishTransaction: function(tid){
            send({t:'iap_finish', transactionId: String(tid||'')});
          },
          /* 免注册买断：请原生用 StoreKit currentEntitlements 刷新买断状态 */
          checkLifetime: function(){
            send({t:'iap_check'});
          },
          /* 本机购买记录（UserDefaults 落盘）：换机/重装对账用。
             原生回传 __nativeBilling(type:local_records) 给 H5 留存。
             只作留存参考，解锁权威仍是 StoreKit + 服务端收据校验。 */
          localRecords: function(){
            send({t:'iap_records'});
          }
        };
      }
      var payment = {
        getChannels: function(ok, fail){
          setTimeout(function(){ try { ok([channel()]); } catch(e){} }, 0);
        }
      };

      /* ---------- 4. plus.webview（uni.webview.js 需要） ---------- */
      var stubWebview = {
        id: 'yuanqi-main',
        parent: function(){ return null; },
        evalJS: function(){},
        append: function(){},
        show: function(){},
        close: function(){}
      };
      var webview = {
        currentWebview: function(){ return stubWebview; },
        getLaunchWebview: function(){ return stubWebview; },
        getWebviewById: function(){ return null; },
        postMessageToUniNView: function(){}
      };

      /* ---------- 5. 组装 window.plus ---------- */
      var plus = {
        runtime: runtime,
        navigator: navigatorPlus,
        storage: storage,
        payment: payment,
        webview: webview,
        os: { name: 'iOS' },
        device: { uuid: 'native' },
        version: { source: 'app' }
      };
      window.plus = plus;

      /* ---------- 6. Android 桥（bridge-ios.js 会补，这里给兜底） ---------- */
      window.__yqOpen = function(url){
        send({t:'open', url:String(url)});
        return true;
      };
      window.Android = window.Android || {
        openUrl: function(url){ send({t:'open', url:String(url)}); },
        setImmersive: function(on){ send({t:'immersive', on: !!on}); }
      };
      window.__billingPlatform = 'apple';

      /* ---------- 7. 原生 → H5 的内购回传处理 ----------
         注意：bridge-ios.js 自己会定义 window.__billing 处理业务回调，
         所以这里用独立入口 __nativeBilling，只驱动 plus.payment 的回调，
         后续由 bridge-ios.js 的 emitLocal → handleBilling 完成业务闭环。 */
      window.__nativeBilling = function(json){
        var obj = null;
        try { obj = typeof json === 'string' ? JSON.parse(json) : json; } catch(e){ return; }
        if (!obj || !obj.type) return;
        var t = obj.type, data = obj.data;

        if (t === 'products') {
          if (typeof window.__yqProductsOK === 'function') {
            try { window.__yqProductsOK(data); } catch(e){}
          }
        } else if (t === 'purchased') {
          if (typeof window.__yqBuyOK === 'function') {
            try { window.__yqBuyOK(data); } catch(e){}
          }
        } else if (t === 'cancelled' || t === 'error') {
          if (typeof window.__yqBuyFail === 'function') {
            try { window.__yqBuyFail({errCode: (t==='cancelled'?2:-1), message: String((data&&data.message)||t)}); } catch(e){}
          }
        } else if (t === 'restored') {
          if (typeof window.__yqRestoreOK === 'function') {
            try { window.__yqRestoreOK(data); } catch(e){}
          }
        }
      };

      /* ---------- 8. 触发 plusready，让 H5 的 plus 逻辑启动 ---------- */
      setTimeout(function(){
        try {
          document.dispatchEvent(new Event('plusready'));
          window.dispatchEvent(new Event('plusready'));
        } catch(e){}
      }, 0);
    })();
    """
}
