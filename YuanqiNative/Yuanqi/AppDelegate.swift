import UIKit

final class AppDelegate: NSObject, UIApplicationDelegate {
    func application(_ application: UIApplication,
                     didFinishLaunchingWithOptions launchOptions: [UIApplication.LaunchOptionsKey: Any]? = nil) -> Bool {
        // 让 WKWebView 允许本地 file:// 页面之间的 localStorage 持久化
        // iOS 16.4+ 需要下面这个开关
        if #available(iOS 16.4, *) {
            let store = WKWebsiteDataStore.default()
            store.httpCookieStorage?.cookieAcceptPolicy = .always
        }
        return true
    }
}
