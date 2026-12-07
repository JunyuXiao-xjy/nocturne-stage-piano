package com.pianostage.app;

import java.io.BufferedInputStream;
import java.io.BufferedOutputStream;
import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.InetAddress;
import java.net.InetSocketAddress;
import java.net.ServerSocket;
import java.net.Socket;
import java.net.URLDecoder;
import java.nio.charset.StandardCharsets;
import java.util.HashMap;
import java.util.Locale;
import java.util.Map;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

/**
 * 只监听回环地址的静态文件服务，为 WebView 提供真实的 http 同源环境，
 * 避免依赖 shouldInterceptRequest 对主文档与模块脚本的拦截行为。
 */
final class AssetHttpServer {

    interface Source {
        byte[] read(String path) throws IOException;
    }

    private static final Map<String, String> MIME = new HashMap<>();

    static {
        MIME.put("html", "text/html");
        MIME.put("htm", "text/html");
        MIME.put("js", "text/javascript");
        MIME.put("mjs", "text/javascript");
        MIME.put("css", "text/css");
        MIME.put("json", "application/json");
        MIME.put("webmanifest", "application/manifest+json");
        MIME.put("txt", "text/plain");
        MIME.put("svg", "image/svg+xml");
        MIME.put("png", "image/png");
        MIME.put("jpg", "image/jpeg");
        MIME.put("jpeg", "image/jpeg");
        MIME.put("webp", "image/webp");
        MIME.put("ico", "image/x-icon");
        MIME.put("woff2", "font/woff2");
        MIME.put("woff", "font/woff");
        MIME.put("ttf", "font/ttf");
        MIME.put("mp3", "audio/mpeg");
        MIME.put("mid", "audio/midi");
        MIME.put("glb", "model/gltf-binary");
        MIME.put("hdr", "application/octet-stream");
    }

    static String mimeOf(String path) {
        int dot = path.lastIndexOf('.');
        String extension = dot < 0 ? "" : path.substring(dot + 1).toLowerCase(Locale.US);
        String type = MIME.get(extension);
        return type == null ? "application/octet-stream" : type;
    }

    static String charsetOf(String mime) {
        return mime.startsWith("text/") || mime.equals("application/json")
                || mime.equals("application/manifest+json") || mime.equals("image/svg+xml") ? "utf-8" : null;
    }

    private final Source source;
    private final ServerSocket socket;
    private final ExecutorService workers = Executors.newFixedThreadPool(6);
    private final Thread acceptor;

    AssetHttpServer(Source source) throws IOException {
        this.source = source;
        this.socket = new ServerSocket();
        // 必须显式绑定 IPv4 回环：InetAddress.getLoopbackAddress() 在部分安卓设备上返回 ::1，
        // 那样 WebView 访问 127.0.0.1 会直接连接被拒绝。
        this.socket.bind(new InetSocketAddress(InetAddress.getByName("127.0.0.1"), 0), 32);
        this.acceptor = new Thread(this::acceptLoop, "piano-http");
        this.acceptor.setDaemon(true);
        this.acceptor.start();
    }

    int port() {
        return socket.getLocalPort();
    }

    void stop() {
        try {
            socket.close();
        } catch (IOException ignored) {
            // 关闭失败无需处理
        }
        workers.shutdownNow();
    }

    private void acceptLoop() {
        while (!socket.isClosed()) {
            try {
                final Socket client = socket.accept();
                workers.execute(new Runnable() {
                    @Override
                    public void run() {
                        handle(client);
                    }
                });
            } catch (IOException error) {
                if (socket.isClosed()) return;
            }
        }
    }

    private void handle(Socket client) {
        try (Socket socket = client) {
            // 浏览器会预开空闲连接；没有超时的话这类连接会一直占住工作线程。
            socket.setSoTimeout(15000);
            InputStream in = new BufferedInputStream(socket.getInputStream());
            OutputStream out = new BufferedOutputStream(socket.getOutputStream());

            String requestLine = readLine(in);
            if (requestLine == null || requestLine.isEmpty()) return;

            String[] parts = requestLine.split(" ");
            if (parts.length < 2) {
                respond(out, "400 Bad Request", "text/plain; charset=utf-8", new byte[0], 0, 0, false, null);
                return;
            }

            boolean headOnly = "HEAD".equals(parts[0]);
            if (!headOnly && !"GET".equals(parts[0])) {
                respond(out, "405 Method Not Allowed", "text/plain; charset=utf-8", new byte[0], 0, 0, false, null);
                return;
            }

            long rangeStart = -1;
            long rangeEnd = -1;
            String header;
            while ((header = readLine(in)) != null && !header.isEmpty()) {
                int colon = header.indexOf(':');
                if (colon < 0) continue;
                String name = header.substring(0, colon).trim().toLowerCase(Locale.US);
                String value = header.substring(colon + 1).trim();
                if (!name.equals("range") || !value.startsWith("bytes=")) continue;
                String spec = value.substring("bytes=".length());
                int dash = spec.indexOf('-');
                if (dash < 0) continue;
                try {
                    String from = spec.substring(0, dash).trim();
                    String to = spec.substring(dash + 1).trim();
                    if (!from.isEmpty()) rangeStart = Long.parseLong(from);
                    if (!to.isEmpty()) rangeEnd = Long.parseLong(to);
                } catch (NumberFormatException error) {
                    rangeStart = -1;
                    rangeEnd = -1;
                }
            }

            String path = resolve(parts[1]);
            byte[] body = null;
            if (path != null) {
                try {
                    body = source.read(path);
                } catch (IOException error) {
                    body = null;
                }
            }
            if (body == null) {
                byte[] message = "not found".getBytes(StandardCharsets.UTF_8);
                respond(out, "404 Not Found", "text/plain; charset=utf-8", message, 0, message.length, headOnly, null);
                return;
            }

            String mime = mimeOf(path);
            String charset = charsetOf(mime);
            String type = charset == null ? mime : mime + "; charset=" + charset;
            int total = body.length;
            if (rangeStart < 0 && rangeEnd < 0) {
                respond(out, "200 OK", type, body, 0, total, headOnly, null);
                return;
            }

            long start = rangeStart >= 0 ? rangeStart : Math.max(0, total - rangeEnd);
            long end = rangeStart >= 0 && rangeEnd >= 0 ? Math.min(rangeEnd, total - 1) : total - 1;
            if (start > end || start >= total) {
                respond(out, "416 Range Not Satisfiable", "text/plain; charset=utf-8", new byte[0], 0, 0, headOnly,
                        "bytes */" + total);
                return;
            }
            respond(out, "206 Partial Content", type, body, (int) start, (int) (end - start + 1), headOnly,
                    "bytes " + start + "-" + end + "/" + total);
        } catch (IOException error) {
            // 连接中途断开时直接放弃该请求
        }
    }

    private static void respond(OutputStream out, String status, String type, byte[] body, int offset, int length,
                                boolean headOnly, String contentRange) throws IOException {
        StringBuilder head = new StringBuilder();
        head.append("HTTP/1.1 ").append(status).append("\r\n");
        head.append("Content-Type: ").append(type).append("\r\n");
        head.append("Content-Length: ").append(length).append("\r\n");
        if (contentRange != null) head.append("Content-Range: ").append(contentRange).append("\r\n");
        head.append("Cache-Control: no-store\r\n");
        head.append("Connection: close\r\n\r\n");
        out.write(head.toString().getBytes(StandardCharsets.UTF_8));
        if (!headOnly) out.write(body, offset, length);
        out.flush();
    }

    private static String resolve(String target) {
        String path = target;
        int cut = path.indexOf('?');
        if (cut >= 0) path = path.substring(0, cut);
        cut = path.indexOf('#');
        if (cut >= 0) path = path.substring(0, cut);
        try {
            path = URLDecoder.decode(path, "UTF-8");
        } catch (IOException | IllegalArgumentException error) {
            return null;
        }
        while (path.startsWith("/")) path = path.substring(1);
        if (path.isEmpty()) path = "index.html";
        if (path.contains("..") || path.contains("\\")) return null;
        return path;
    }

    private static String readLine(InputStream in) throws IOException {
        ByteArrayOutputStream buffer = new ByteArrayOutputStream(128);
        int value;
        while ((value = in.read()) != -1) {
            if (value == '\n') {
                String line = new String(buffer.toByteArray(), StandardCharsets.ISO_8859_1);
                return line.endsWith("\r") ? line.substring(0, line.length() - 1) : line;
            }
            buffer.write(value);
            if (buffer.size() > 8192) return null;
        }
        return null;
    }
}
