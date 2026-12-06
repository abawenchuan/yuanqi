package com.jianwu.periodic;

import android.annotation.SuppressLint;
import android.app.Activity;
import android.content.Intent;
import android.net.Uri;
import android.os.Bundle;
import android.webkit.JavascriptInterface;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;

public class MainActivity extends Activity {

    private WebView webView;

    @SuppressLint("SetJavaScriptEnabled")
    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);

        // 全屏 edge-to-edge：内容延伸到状态栏/手势条后面
        if (android.os.Build.VERSION.SDK_INT >= 30) {
            getWindow().setDecorFitsSystemWindows(false);
        } else {
            getWindow().getDecorView().setSystemUiVisibility(
                android.view.View.SYSTEM_UI_FLAG_LAYOUT_STABLE
                | android.view.View.SYSTEM_UI_FLAG_LAYOUT_HIDE_NAVIGATION
                | android.view.View.SYSTEM_UI_FLAG_LAYOUT_FULLSCREEN);
        }
        getWindow().setNavigationBarColor(android.graphics.Color.TRANSPARENT);
        getWindow().setStatusBarColor(android.graphics.Color.TRANSPARENT);

        webView = new WebView(this);
        // Enable remote debugging (chrome://inspect)
        android.webkit.WebView.setWebContentsDebuggingEnabled(true);
        WebSettings settings = webView.getSettings();
        settings.setJavaScriptEnabled(true);
        settings.setDomStorageEnabled(true);
        settings.setAllowFileAccess(true);
        settings.setAllowContentAccess(true);
        settings.setUseWideViewPort(true);
        settings.setLoadWithOverviewMode(true);
        settings.setSupportZoom(false);
        settings.setBuiltInZoomControls(false);
        settings.setDisplayZoomControls(false);
        settings.setTextZoom(100);
        if (android.os.Build.VERSION.SDK_INT >= android.os.Build.VERSION_CODES.O) {
            settings.setSafeBrowsingEnabled(false);
        }
        try {
            settings.setMixedContentMode(WebSettings.MIXED_CONTENT_ALWAYS_ALLOW);
        } catch (Exception ignored) {}
        webView.setLayerType(android.view.View.LAYER_TYPE_HARDWARE, null);
        webView.setScrollBarStyle(android.view.View.SCROLLBARS_INSIDE_OVERLAY);

        // JS 桥接：页面里 Android.openUrl(url) 用系统浏览器打开外链（隐私政策 / 协议等）
        //          Android.setImmersive(true/false) 进入/退出沉浸式（隐藏状态栏），供太阳系全屏用
        webView.addJavascriptInterface(new Object() {
            @JavascriptInterface
            public void setImmersive(final boolean on) {
                runOnUiThread(new Runnable() {
                    @Override public void run() { applyImmersive(on); }
                });
            }

            @JavascriptInterface
            public void openUrl(final String url) {
                runOnUiThread(new Runnable() {
                    @Override public void run() {
                        try {
                            Intent it = new Intent(Intent.ACTION_VIEW, Uri.parse(url));
                            it.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
                            startActivity(it);
                        } catch (Exception ignored) {}
                    }
                });
            }
        }, "Android");

        webView.setWebViewClient(new WebViewClient() {
            @Override
            public void onPageFinished(WebView view, String url) {
                // 页面加载完成后，注入真实的系统 insets（状态栏/导航栏高度，单位 px）
                pushInsets();
            }
            @Override
            public void onScaleChanged(WebView view, float oldScale, float newScale) {
                // 双指缩放整个界面的兜底：任何系统级缩放都强制复位为 1.0
                // （模型缩放已在 JS 层处理，这里防止 MIUI 等 ROM 双指缩放整个页面）
                if (newScale != 1.0f) {
                    view.evaluateJavascript(
                        "document.documentElement.style.zoom='1';" +
                        "document.body.style.transform='none';", null);
                }
            }
        });
        webView.setBackgroundColor(0xFF000000);
        webView.loadUrl("file:///android_asset/index.html");

        setContentView(webView);

        // 精确拿到状态栏/导航栏 insets，注入给页面做适配
        webView.setOnApplyWindowInsetsListener(new android.view.View.OnApplyWindowInsetsListener() {
            @Override
            public android.view.WindowInsets onApplyWindowInsets(android.view.View v, android.view.WindowInsets insets) {
                if (android.os.Build.VERSION.SDK_INT >= 30) {
                    android.graphics.Insets statusBars = insets.getInsets(android.view.WindowInsets.Type.statusBars());
                    android.graphics.Insets navBars = insets.getInsets(android.view.WindowInsets.Type.navigationBars());
                    pendingStatus = statusBars.top;
                    pendingNav = navBars.bottom;
                    pushInsets();
                }
                return insets;
            }
        });
        // 兼容旧版本：用 getWindowInsets
        if (android.os.Build.VERSION.SDK_INT >= 30) {
            webView.requestApplyInsets();
        } else if (android.os.Build.VERSION.SDK_INT >= 23) {
            // 旧版本直接取 decorView 的 insets
            webView.postDelayed(new Runnable() { @Override public void run() {
                android.view.View decor = getWindow().getDecorView();
                android.view.WindowInsets wi = decor.getRootWindowInsets();
                if (wi != null) {
                    pendingStatus = wi.getSystemWindowInsetTop();
                    pendingNav = wi.getSystemWindowInsetBottom();
                    pushInsets();
                }
            }}, 300);
        }
    }

    // 状态栏/导航栏 inset 缓存（px）
    private int pendingStatus = 0;
    private int pendingNav = 0;
    // 是否处于「页面全屏」：状态栏已隐藏。窗口重新获得焦点时（下拉通知栏、切后台回来）要再藏一次
    private boolean immersive = false;

    private void pushInsets() {
        if (webView == null) return;
        final float d = getResources().getDisplayMetrics().density; // dp 转换用
        final int statusPx = pendingStatus;
        final int navPx = pendingNav;
        webView.post(new Runnable() { @Override public void run() {
            evaluateInsets(statusPx, navPx);
        }});
    }

    private void evaluateInsets(final int statusPx, final int navPx) {
        // WindowInsets 是物理像素，CSS 需要逻辑像素：除以 density
        final float density = getResources().getDisplayMetrics().density;
        final int statusCss = Math.round(statusPx / density);
        final int navCss = Math.round(navPx / density);
        webView.evaluateJavascript(
            "(function(){ try { " +
            "document.documentElement.style.setProperty('--status-h', '" + statusCss + "px'); " +
            "document.documentElement.style.setProperty('--nav-h', '" + navCss + "px'); " +
            "window.__insetsReady && window.__insetsReady(" + statusCss + "," + navCss + "); } catch(e){} })()",
            null);
    }

    /**
     * 沉浸式开关：太阳系「全屏」时把系统状态栏真正藏起来。
     * 只靠 CSS 把画布铺到 0 是不行的 —— 状态栏图标会压在画面和按钮上。
     */
    private void applyImmersive(boolean on) {
        immersive = on;
        if (android.os.Build.VERSION.SDK_INT >= 30) {
            android.view.WindowInsetsController c = getWindow().getInsetsController();
            if (c != null) {
                if (on) {
                    c.hide(android.view.WindowInsets.Type.statusBars());
                    // 从顶部边缘上滑可临时唤出状态栏，松手自动隐藏
                    c.setSystemBarsBehavior(
                        android.view.WindowInsetsController.BEHAVIOR_SHOW_TRANSIENT_BARS_BY_SWIPE);
                } else {
                    c.show(android.view.WindowInsets.Type.statusBars());
                }
            }
        } else {
            int base = android.view.View.SYSTEM_UI_FLAG_LAYOUT_STABLE
                     | android.view.View.SYSTEM_UI_FLAG_LAYOUT_HIDE_NAVIGATION
                     | android.view.View.SYSTEM_UI_FLAG_LAYOUT_FULLSCREEN;
            getWindow().getDecorView().setSystemUiVisibility(on
                ? (base | android.view.View.SYSTEM_UI_FLAG_FULLSCREEN
                        | android.view.View.SYSTEM_UI_FLAG_IMMERSIVE_STICKY)
                : base);
        }
        // 状态栏高度变了：把新的 inset 推给页面（隐藏后应为 0），并稍后再推一次兜底
        webView.postDelayed(new Runnable() { @Override public void run() { pushInsets(); } }, 60);
        webView.postDelayed(new Runnable() { @Override public void run() { pushInsets(); } }, 300);
    }

    @Override
    public void onWindowFocusChanged(boolean hasFocus) {
        super.onWindowFocusChanged(hasFocus);
        // 通知栏下拉 / 切换应用回来时系统会把状态栏放回来，这里补一次隐藏
        if (hasFocus && immersive) applyImmersive(true);
    }

    @Override
    protected void onDestroy() {
        super.onDestroy();
    }

    @Override
    public void onBackPressed() {
        if (webView != null) {
            // JS 返回 true = WebView 消费了返回（层级后退）；false = 退出 App
            webView.evaluateJavascript(
                "(window.handleBack&&window.handleBack())?'1':'0'",
                new android.webkit.ValueCallback<String>() {
                    @Override
                    public void onReceiveValue(String value) {
                        if (!"\"1\"".equals(value)) {
                            finish();
                        }
                    }
                });
        } else {
            super.onBackPressed();
        }
    }
}
