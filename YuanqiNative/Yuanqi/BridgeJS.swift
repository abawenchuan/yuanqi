import Foundation

/// 在页面任何脚本之前注入的桥接层。
/// 为 H5 提供本 App 自己的原生桥：外链、全屏状态栏、App Store 内购。
/// 全部能力走 WKWebView 的 messageHandler，接口为本 App 自定义的简洁对象。
enum BridgeJS {
    static let source: String = """
    (function(){
      'use strict';
      function post(msg){
        try { window.webkit.messageHandlers.yuanqi.postMessage(msg); } catch(e){}
      }

      /* ---------- 本 App 的原生桥 ---------- */
      window.YQBridge = {
        platform: 'ios',
        version: (typeof window.__yqAppVersion === 'string' && window.__yqAppVersion) || '1.0',

        /* 用系统浏览器打开 http/https 外链 */
        openUrl: function(url){ post({ t: 'open', url: String(url) }); },

        /* 全屏时隐藏 / 恢复状态栏 */
        setImmersive: function(on){ post({ t: 'immersive', on: !!on }); },

        /* App Store 内购（非消耗型买断 yuanqi.lifetime） */
        iapProducts: function(){ post({ t: 'iap_products' }); },
        iapBuy: function(pid){ post({ t: 'iap_buy', pid: String(pid || 'yuanqi.lifetime') }); },
        iapRestore: function(){ post({ t: 'iap_restore' }); },
        iapCheck: function(){ post({ t: 'iap_check' }); }
      };

      /* 原生 → H5 的内购结果回调入口（由 bridge-ios.js 实现具体逻辑） */
      window.__yqIAP = window.__yqIAP || function(){};

      /* 宿主能力（主页面与包内 iframe 通用；bridge-ios.js 会补齐其余能力） */
      window.YQHost = window.YQHost || {
        openUrl: function(url){ post({ t: 'open', url: String(url) }); },
        setImmersive: function(on){ post({ t: 'immersive', on: !!on }); },
        setOrientation: function(){}
      };
    })();
    """
}
