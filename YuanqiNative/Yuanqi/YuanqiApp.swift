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
                .statusBar(hidden: immersive)
        }
    }
}
