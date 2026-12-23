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
        /* 页面内不允许脚本自行开新窗口：外链统一走下面 open 通道交给系统浏览器，
           避免 WebView 内部加载远程页面（也就不会有远程代码执行面）。 */
        config.preferences.javaScriptCanOpenWindowsAutomatically = false

        let contentController = WKUserContentController()
        contentController.add(context.coordinator, name: "yuanqi")
        // 注入本 App 原生桥：在任何页面脚本之前执行
        /* iPadOS 13+ 会将 UA 报告为 Macintosh，仅靠 maxTouchPoints 判断平板
           个别情况会漏判 → iPad 横屏误用手机画幅。
           这里用 UIKit 的 idiom 在文档开始前显式注入 __yqIsPad，可靠识别设备类型。 */
        let isPad = UIDevice.current.userInterfaceIdiom == .pad
        let padFlag = isPad ? "window.__yqIsPad = true;" : "window.__yqIsPad = false;"
        /* 版本号唯一来源是 Info.plist（即 project.yml 的 MARKETING_VERSION），
           注入给 H5 的关于页显示，不再在 JS 里写第二份，避免两边对不上。 */
        let appVer = (Bundle.main.infoDictionary?["CFBundleShortVersionString"] as? String) ?? "1.0"
        let verFlag = "window.__yqAppVersion = \"\(appVer)\";"
        let bridgeSrc = padFlag + "\n" + verFlag + "\n" + BridgeJS.source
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

        // 权益变化（Ask to Buy 通过 / 家庭共享 / 退款）→ 立刻重查一次并刷新界面
        IAPManager.shared.onEntitlementChange = { [weak coordinator = context.coordinator] in
            coordinator?.injectLifetimeState()
        }
        IAPManager.shared.startListening()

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
                /* 只放行 http / https。其它 scheme（itms-apps:、tel:、自定义 scheme、
                   file: 等）一律丢弃，WebView 不能成为任意跳板的入口。 */
                guard let raw = body["url"] as? String,
                      let u = URL(string: raw),
                      let scheme = u.scheme?.lowercased(),
                      scheme == "http" || scheme == "https" else { break }
                DispatchQueue.main.async {
                    UIApplication.shared.open(u, options: [:], completionHandler: nil)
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
                    case .success(let purchase):
                        // 交易已在原生侧校验并结算，这里只把结果回传 H5 刷新一次性 UI
                        self.evalJS(IAPBridge.billingJSON(type: "purchased", data: [purchase.toDict()]))
                    case .cancelled:
                        self.evalJS(IAPBridge.billingJSON(type: "cancelled", data: nil))
                    case .pending:
                        self.evalJS(IAPBridge.billingJSON(type: "pending", data: nil))
                    case .failed(let msg):
                        self.evalJS(IAPBridge.billingJSON(type: "error",
                                                          data: ["where": "buy", "message": msg]))
                    }
                }

            case "iap_check":
                // H5 主动请求刷新买断状态（恢复购买后 / 付费墙打开时）
                self.injectLifetimeState()

            case "iap_restore":
                IAPManager.shared.restore { items in
                    // 恢复结果直接回传：toDict() 已带 transactionReceipt / productIdentifier
                    self.evalJS(IAPBridge.billingJSON(type: "restored", data: items))
                    self.injectLifetimeState()
                }

            default:
                break
            }
        }

        // MARK: - 导航策略
        /* 内容全部随安装包分发，主文档与 iframe 都是包内 file://；
           这里只放行 file / about，远程页面一律不在 WebView 内打开（交给系统浏览器），
           其它 scheme 直接取消。作用是保证 App 永远不执行包里以外的脚本。 */
        func webView(_ webView: WKWebView,
                     decidePolicyFor navigationAction: WKNavigationAction,
                     decisionHandler: @escaping (WKNavigationActionPolicy) -> Void) {
            guard let url = navigationAction.request.url else {
                decisionHandler(.cancel)
                return
            }
            let scheme = (url.scheme ?? "").lowercased()
            if scheme == "file" || scheme == "about" {
                decisionHandler(.allow)
                return
            }
            if scheme == "http" || scheme == "https" {
                DispatchQueue.main.async {
                    UIApplication.shared.open(url, options: [:], completionHandler: nil)
                }
            }
            decisionHandler(.cancel)
        }

        func webView(_ webView: WKWebView, didFinish navigation: WKNavigation!) {
            // 免注册买断状态：用 StoreKit currentEntitlements 作为权威，
            // 注入 window.__yqLifetime 供 H5 的 msAccess() 判定，不依赖自建账号。
            self.injectLifetimeState()

            // 启动补单：上次付款成功后进程被杀 / 崩溃，留下的未结算交易重新投递给 H5，
            // 由 H5 的 window.__yqReplayPurchase 触发一次权益复查（见 bridge-ios.js）。
            IAPManager.shared.replayUnfinished { [weak self] item in
                guard let self = self else { return }
                guard let json = try? JSONSerialization.data(withJSONObject: item),
                      let js = String(data: json, encoding: .utf8) else { return }
                self.evalJS("(function(){try{if(typeof window.__yqReplayPurchase==='function')"
                    + "window.__yqReplayPurchase(\(js));}catch(e){}})();")
            }
        }

        /// 查询 StoreKit 买断状态并注入 H5。买断权威在 Apple，不在自建账号。
        func injectLifetimeState() {
            IAPManager.shared.checkLifetime { [weak self] unlocked in
                guard let self = self else { return }
                let flag = unlocked ? "true" : "false"
                self.evalJS("(function(){try{window.__yqLifetime=\(flag);"
                    + "if(typeof window.__yqOnLifetime==='function')window.__yqOnLifetime(\(flag));"
                    + "}catch(e){}})();")
            }
        }

        func evalJS(_ script: String) {
            DispatchQueue.main.async {
                self.webView?.evaluateJavaScript(script, completionHandler: nil)
            }
        }
    }
}
