import SwiftUI

@main
struct YuanqiApp: App {
    @UIApplicationDelegateAdaptor(AppDelegate.self) var delegate
    @State private var immersive = false

    var body: some Scene {
        WindowGroup {
            WebViewContainer(immersive: $immersive)
                .edgesIgnoringSafeArea(.all)
                .preferredColorScheme(.dark)
                /* 状态栏常驻：H5 全屏（trueview / 经典版）会发 immersive=true，
                   旧逻辑在这里把状态栏藏掉，画面就顶到状态栏上、与信号/电量图标重合。
                   现在忽略该请求，状态栏永远显示；H5 侧用 env(safe-area-inset-top)
                   自行避开，画面不再压状态栏。 */
                .statusBar(hidden: false)
        }
    }
}
