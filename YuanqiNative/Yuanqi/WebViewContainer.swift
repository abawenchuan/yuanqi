import SwiftUI
import WebKit

// MARK: - WebView 容器
struct WebViewContainer: UIViewRepresentable {
    @Binding var immersive: Bool

    func makeCoordinator() -> Coordinator {
        Coordinator(immersive: $immersive)
    }

    func makeUIView(context: Context) -> WKWebView {
        let config = WKWebViewConfiguration()
        config.allowsInlineMediaPlayback = true
        config.mediaTypesRequiringUserActionForPlayback = []
        config.preferences.javaScriptCanOpenWindowsAutomatically = true

        let contentController = WKUserContentController()
        contentController.add(context.coordinator, name: "yuanqi")
        // 注入 mock 桥：在任何页面脚本之前执行
        /* iPadOS 13+ 的 UA 伪装成 Macintosh，H5 只能靠 maxTouchPoints 猜平板，
           个别情况会漏判 → iPad 横屏误套 460px 手机画幅（显示成居中的竖屏）。
           这里用 UIKit 的 idiom 在文档开始前显式注入 __yqIsPad，100% 可靠。 */
        let isPad = UIDevice.current.userInterfaceIdiom == .pad
        let padFlag = isPad ? "window.__yqIsPad = true;" : "window.__yqIsPad = false;"
        let bridgeSrc = padFlag + "\n" + BridgeJS.source
        let bridge = WKUserScript(source: bridgeSrc,
                                  injectionTime: .atDocumentStart,
                                  forMainFrameOnly: false)
        contentController.addUserScript(bridge)
        config.userContentController = contentController

        let webView = WKWebView(frame: .zero, configuration: config)
        webView.navigationDelegate = context.coordinator
        webView.scrollView.bounces = false
        webView.backgroundColor = UIColor(red: 0.043, green: 0.071, blue: 0.125, alpha: 1)

        context.coordinator.webView = webView

        if let root = Bundle.main.url(forResource: "www", withExtension: nil) {
            let index = root.appendingPathComponent("index.html")
            webView.loadFileURL(index, allowingReadAccessTo: root)
        }
        return webView
    }

    func updateUIView(_ webView: WKWebView, context: Context) {
        context.coordinator.immersive = $immersive
    }

    // MARK: - Coordinator
    final class Coordinator: NSObject, WKScriptMessageHandler, WKNavigationDelegate {
        weak var webView: WKWebView?
        var immersive: Binding<Bool>

        init(immersive: Binding<Bool>) {
            self.immersive = immersive
        }

        // H5 → 原生
        func userContentController(_ controller: WKUserContentController,
                                   didReceive message: WKScriptMessage) {
            guard let body = message.body as? [String: Any],
                  let type = body["t"] as? String else { return }

            switch type {
            case "open":
                if let url = body["url"] as? String, let u = URL(string: url) {
                    DispatchQueue.main.async {
                        UIApplication.shared.open(u, options: [:], completionHandler: nil)
                    }
                }

            case "immersive":
                let on = body["on"] as? Bool ?? false
                DispatchQueue.main.async { self.immersive.wrappedValue = on }

            case "iap_products":
                IAPManager.shared.fetchProducts { products in
                    let payload = IAPBridge.billingJSON(type: "products", data: products)
                    self.evalJS(payload)
                    self.evalJS(IAPBridge.billingJSON(type: "ready", data: nil))
                }

            case "iap_buy":
                let pid = body["pid"] as? String ?? "yuanqi.lifetime"
                IAPManager.shared.buy(pid) { result in
                    switch result {
                    case .success(let token):
                        // bridge-ios.js 的 directBuy 从 transactionReceipt 取 token
                        let item: [String: Any] = [
                            "transactionReceipt": token,
                            "token": token,
                            "products": [pid],
                            "acknowledged": true
                        ]
                        self.evalJS(IAPBridge.billingJSON(type: "purchased", data: [item]))
                    case .cancelled:
                        self.evalJS(IAPBridge.billingJSON(type: "cancelled", data: nil))
                    case .pending:
                        self.evalJS(IAPBridge.billingJSON(type: "pending", data: nil))
                    case .failed(let msg):
                        self.evalJS(IAPBridge.billingJSON(type: "error",
                                                          data: ["where": "buy", "message": msg]))
                    }
                }

            case "iap_restore":
                IAPManager.shared.restore { items in
                    // bridge-ios.js 的 directRestore 从 transactionReceipt 取
                    let out: [[String: Any]] = items.map { it in
                        var d = it
                        if let pid = it["productid"] as? String, let receipt = it["transactionReceipt"] as? String {
                            d["transactionReceipt"] = receipt
                            d["productIdentifier"] = pid
                        }
                        return d
                    }
                    self.evalJS(IAPBridge.billingJSON(type: "restored", data: out))
                }

            default:
                break
            }
        }

        func webView(_ webView: WKWebView, didFinish navigation: WKNavigation!) {
            // uni.webview.js 在页面脚本里会覆盖 window.uni，这里重新指回原生通道
            let bind = """
            (function(){
              try {
                if (!window.uni) window.uni = {};
                window.uni.postMessage = function(m){
                  try { window.webkit.messageHandlers.yuanqi.postMessage({t:'uni', data:m}); } catch(e){}
                };
              } catch(e){}
            })();
            """
            webView.evaluateJavaScript(bind, completionHandler: nil)
        }

        func evalJS(_ script: String) {
            DispatchQueue.main.async {
                self.webView?.evaluateJavaScript(script, completionHandler: nil)
            }
        }
    }
}
