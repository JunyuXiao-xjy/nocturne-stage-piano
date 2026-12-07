import java.io.ByteArrayOutputStream;
import java.io.File;
import java.io.IOException;
import java.io.InputStream;
import java.nio.file.Files;
import java.util.Enumeration;
import java.util.zip.ZipEntry;
import java.util.zip.ZipFile;

public class ApkAssetCheck {
    public static void main(String[] args) throws Exception {
        File apk = new File(args[0]);
        File dist = new File(args[1]);
        int checked = 0;
        int mismatched = 0;
        try (ZipFile zip = new ZipFile(apk)) {
            Enumeration<? extends ZipEntry> entries = zip.entries();
            while (entries.hasMoreElements()) {
                ZipEntry entry = entries.nextElement();
                String name = entry.getName();
                if (!name.startsWith("assets/www/") || entry.isDirectory()) continue;
                String rel = name.substring("assets/www/".length());
                byte[] fromApk;
                try (InputStream in = zip.getInputStream(entry)) {
                    fromApk = readAll(in);
                }
                File original = new File(dist, rel);
                if (!original.isFile()) {
                    System.out.println("APK 多出文件: " + rel);
                    mismatched++;
                    continue;
                }
                byte[] expected = Files.readAllBytes(original.toPath());
                if (expected.length != fromApk.length) {
                    System.out.println("大小不一致: " + rel + " apk=" + fromApk.length + " dist=" + expected.length);
                    mismatched++;
                }
                checked++;
            }
            ZipEntry index = zip.getEntry("assets/www/index.html");
            System.out.println("getEntry(assets/www/index.html) = " + (index == null ? "null" : index.getSize() + " 字节"));
        }
        System.out.println("已核对 " + checked + " 个文件，不一致 " + mismatched + " 个");
    }

    private static byte[] readAll(InputStream in) throws IOException {
        ByteArrayOutputStream buffer = new ByteArrayOutputStream(1 << 16);
        byte[] chunk = new byte[1 << 16];
        int read;
        while ((read = in.read(chunk)) > 0) buffer.write(chunk, 0, read);
        return buffer.toByteArray();
    }
}
