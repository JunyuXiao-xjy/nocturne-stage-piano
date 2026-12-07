package com.pianostage.app;

import android.app.Activity;
import android.graphics.Color;
import android.net.Uri;
import android.os.Bundle;
import android.text.method.ScrollingMovementMethod;
import android.util.Log;
import android.view.Gravity;
import android.view.View;
import android.view.ViewGroup;
import android.webkit.ConsoleMessage;
import android.webkit.ValueCallback;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceError;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.FrameLayout;
import android.widget.TextView;

import java.io.ByteArrayInputStream;
import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.InetSocketAddress;
import java.net.Socket;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.List;
import java.util.zip.ZipEntry;
import java.util.zip.ZipFile;

public class MainActivity extends Activity {
    private static final String TAG = "PianoStage";
    private static final String ASSET_ROOT = "www";
    private static final String HOST = "127.0.0.1";
    private static final String ASSET_HOST = "appassets.androidplatform.net";
    private static final long BOOT_TIMEOUT_MS = 60000;
    private static final long BOOT_POLL_MS = 5000;
    private static final int LOG_LIMIT = 14;

    private WebView webView;
    private TextView diagnostics;
    private volatile AssetHttpServer server;
    private String apkPath;
    private boolean assetMode;
    private volatile String assetSource = "未读取";
    private String selfTestFailure;
    private String mainFrameError;
    private final List<String> recentLog = new ArrayList<>();

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);

        FrameLayout root = new FrameLayout(this);
        webView = new WebView(this);
        diagnostics = new TextView(this);
        diagnostics.setVisibility(View.GONE);
        diagnostics.setTextColor(Color.WHITE);
        diagnostics.setBackgroundColor(0xEE000000);
        diagnostics.setTextSize(12f);
        diagnostics.setPadding(32, 48, 32, 48);
        diagnostics.setMovementMethod(new ScrollingMovementMethod());
        root.addView(webView, new FrameLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT));
        root.addView(diagnostics, new FrameLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT, Gravity.TOP));
        setContentView(root);
        applyImmersive();

        WebSettings settings = webView.getSettings();
        settings.setJavaScriptEnabled(true);
        settings.setDomStorageEnabled(true);
        settings.setLoadWithOverviewMode(true);
        settings.setUseWideViewPort(true);
        settings.setBuiltInZoomControls(false);
        settings.setSupportZoom(false);
        webView.setBackgroundColor(0xFF060505);

        webView.setWebChromeClient(new WebChromeClient() {
            @Override
            public boolean onConsoleMessage(ConsoleMessage message) {
                note("console " + message.messageLevel() + "：" + message.message());
                return true;
            }
        });

        webView.setWebViewClient(new WebViewClient() {
            @Override
            public WebResourceResponse shouldInterceptRequest(WebView view, WebResourceRequest request) {
                return assetMode ? serveAsset(request.getUrl()) : null;
            }

            @Override
            public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
                // 只允许访问应用内置的本地来源，避免任何外发请求。
                String host = request.getUrl().getHost();
                return !HOST.equals(host) && !ASSET_HOST.equals(host);
            }

            @Override
            public void onReceivedError(WebView view, WebResourceRequest request, WebResourceError error) {
                String line = request.getUrl() + " 错误码 " + error.getErrorCode() + "：" + error.getDescription();
                if (!request.isForMainFrame()) {
                    note("资源失败 " + line);
                    return;
                }
                mainFrameError = line;
                if (!assetMode) {
                    assetMode = true;
                    webView.loadUrl("https://" + ASSET_HOST + "/index.html");
                    return;
                }
                showDiagnostics("页面加载失败\n" + line + "\n\n" + status());
            }
        });

        // 建服务、读资源、自检都要做网络与磁盘 IO，必须离开主线程，否则会抛 NetworkOnMainThreadException。
        new Thread(new Runnable() {
            @Override
            public void run() {
                startup(getApplicationInfo().sourceDir);
            }
        }, "piano-boot").start();
    }

    private void startup(String apkPath) {
        this.apkPath = apkPath;
        String assetProblem = checkAssets();
        if (assetProblem != null) {
            selfTestFailure = assetProblem;
            postDiagnostics("应用内资源无法读取\n" + status());
            return;
        }

        try {
            server = new AssetHttpServer(new AssetHttpServer.Source() {
                @Override
                public byte[] read(String path) throws IOException {
                    return readAsset(path);
                }
            });
        } catch (IOException error) {
            selfTestFailure = "无法启动本地服务：" + error;
            postDiagnostics(status());
            return;
        }

        final int port = server.port();
        selfTestFailure = selfTest(port);
        final boolean useServer = selfTestFailure == null;
        webView.post(new Runnable() {
            @Override
            public void run() {
                if (useServer) {
                    webView.loadUrl("http://" + HOST + ":" + port + "/index.html");
                } else {
                    assetMode = true;
                    webView.loadUrl("https://" + ASSET_HOST + "/index.html");
                }
                startBootWatchdog();
            }
        });
    }

    private void postDiagnostics(final String text) {
        webView.post(new Runnable() {
            @Override
            public void run() {
                showDiagnostics(text);
            }
        });
    }

    /** 直接读 APK 压缩包里的资源；AssetManager 在部分设备上取不到同名条目时作为兜底。 */
    private byte[] readAsset(String path) throws IOException {
        String entryName = "assets/" + ASSET_ROOT + "/" + path;
        try (ZipFile zip = new ZipFile(apkPath)) {
            ZipEntry entry = zip.getEntry(entryName);
            if (entry != null) {
                assetSource = "APK 压缩包";
                try (InputStream in = zip.getInputStream(entry)) {
                    return readAll(in);
                }
            }
        } catch (IOException error) {
            // APK 读取失败时退回 AssetManager
        }
        try (InputStream in = getAssets().open(ASSET_ROOT + "/" + path)) {
            assetSource = "AssetManager";
            return readAll(in);
        }
    }

    private String checkAssets() {
        try {
            byte[] index = readAsset("index.html");
            if (index.length < 1000) return "index.html 内容异常（" + index.length + " 字节）";
            return null;
        } catch (IOException error) {
            return "读取 index.html 失败：" + error;
        }
    }

    /** 向内置服务发起一次真实请求，返回 null 表示自检通过。 */
    private String selfTest(int port) {
        try (Socket probe = new Socket()) {
            probe.connect(new InetSocketAddress(HOST, port), 3000);
            OutputStream out = probe.getOutputStream();
            out.write(("GET /index.html HTTP/1.1\r\nHost: " + HOST + "\r\nConnection: close\r\n\r\n")
                    .getBytes(StandardCharsets.US_ASCII));
            out.flush();
            byte[] buffer = new byte[64];
            int read = probe.getInputStream().read(buffer);
            String head = read > 0 ? new String(buffer, 0, read, StandardCharsets.ISO_8859_1) : "";
            return head.startsWith("HTTP/1.1 200") ? null : "响应异常：" + head.trim();
        } catch (IOException error) {
            return String.valueOf(error);
        }
    }

    /** 慢设备上主文档可能要十几秒才解析完，所以轮询到截止时间再判定，避免误报遮住正常画面。 */
    private void startBootWatchdog() {
        checkBoot(System.currentTimeMillis() + BOOT_TIMEOUT_MS);
    }

    private void checkBoot(final long deadline) {
        webView.evaluateJavascript("!!document.querySelector('#start-button')",
                new ValueCallback<String>() {
                    @Override
                    public void onReceiveValue(String value) {
                        if ("true".equals(value)) return;
                        if (System.currentTimeMillis() >= deadline) {
                            showDiagnostics("页面没有进入开始界面\n" + status());
                            return;
                        }
                        webView.postDelayed(new Runnable() {
                            @Override
                            public void run() {
                                checkBoot(deadline);
                            }
                        }, BOOT_POLL_MS);
                    }
                });
    }

    private WebResourceResponse serveAsset(Uri url) {
        if (!ASSET_HOST.equals(url.getHost())) return null;
        String path = url.getPath();
        if (path == null) return null;
        while (path.startsWith("/")) path = path.substring(1);
        if (path.isEmpty()) path = "index.html";
        if (path.contains("..")) return emptyResponse();
        try {
            String mime = AssetHttpServer.mimeOf(path);
            return new WebResourceResponse(mime, AssetHttpServer.charsetOf(mime),
                    new ByteArrayInputStream(readAsset(path)));
        } catch (IOException error) {
            note("资源缺失 " + path);
            return emptyResponse();
        }
    }

    private WebResourceResponse emptyResponse() {
        return new WebResourceResponse("text/plain", "utf-8", new ByteArrayInputStream(new byte[0]));
    }

    private static byte[] readAll(InputStream in) throws IOException {
        ByteArrayOutputStream buffer = new ByteArrayOutputStream(1 << 16);
        byte[] chunk = new byte[1 << 16];
        int read;
        while ((read = in.read(chunk)) > 0) buffer.write(chunk, 0, read);
        return buffer.toByteArray();
    }

    private void note(String message) {
        Log.i(TAG, message);
        synchronized (recentLog) {
            recentLog.add(message);
            if (recentLog.size() > LOG_LIMIT) recentLog.remove(0);
        }
    }

    private String status() {
        StringBuilder text = new StringBuilder();
        text.append("加载方式：").append(assetMode ? "资源拦截" : "本地服务").append('\n');
        text.append("资源来源：").append(assetSource).append('\n');
        text.append("服务自检：").append(selfTestFailure == null ? "通过" : selfTestFailure).append('\n');
        if (mainFrameError != null) text.append("主文档错误：").append(mainFrameError).append('\n');
        text.append("最近日志：");
        synchronized (recentLog) {
            if (recentLog.isEmpty()) text.append("（无）");
            for (String line : recentLog) text.append('\n').append(line);
        }
        return text.toString();
    }

    private void showDiagnostics(String text) {
        Log.e(TAG, text);
        diagnostics.setText(text);
        diagnostics.setVisibility(View.VISIBLE);
    }

    private void applyImmersive() {
        getWindow().getDecorView().setSystemUiVisibility(
                View.SYSTEM_UI_FLAG_LAYOUT_STABLE
                        | View.SYSTEM_UI_FLAG_LAYOUT_HIDE_NAVIGATION
                        | View.SYSTEM_UI_FLAG_LAYOUT_FULLSCREEN
                        | View.SYSTEM_UI_FLAG_HIDE_NAVIGATION
                        | View.SYSTEM_UI_FLAG_FULLSCREEN
                        | View.SYSTEM_UI_FLAG_IMMERSIVE_STICKY);
    }

    @Override
    public void onWindowFocusChanged(boolean hasFocus) {
        super.onWindowFocusChanged(hasFocus);
        if (hasFocus) applyImmersive();
    }

    @Override
    protected void onPause() {
        webView.onPause();
        super.onPause();
    }

    @Override
    protected void onResume() {
        super.onResume();
        webView.onResume();
        applyImmersive();
    }

    @Override
    public void onBackPressed() {
        if (webView.canGoBack()) {
            webView.goBack();
            return;
        }
        super.onBackPressed();
    }

    @Override
    protected void onDestroy() {
        if (server != null) server.stop();
        webView.destroy();
        super.onDestroy();
    }
}
