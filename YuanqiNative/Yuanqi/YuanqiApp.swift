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
                   状态栏常驻显示，H5 侧用 env(safe-area-inset-top)
                   避开安全区，画面不会压到信号/电量图标。 */
                .statusBar(hidden: false)
        }
    }
}
