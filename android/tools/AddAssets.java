import java.io.BufferedOutputStream;
import java.io.File;
import java.io.FileOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.Enumeration;
import java.util.stream.Stream;
import java.util.zip.ZipEntry;
import java.util.zip.ZipFile;
import java.util.zip.ZipOutputStream;

/**
 * 把资源目录与 classes.dex 写进 aapt2 产出的 APK。
 * aapt2 在 Windows 上会把资源条目名写成反斜杠（assets/www\index.html），
 * 安卓的 AssetManager 按正斜杠查找，结果是所有资源都取不到，所以这里自己写条目名。
 */
public class AddAssets {
    public static void main(String[] args) throws Exception {
        File base = new File(args[0]);
        File assetsRoot = new File(args[1]);
        File dex = new File(args[2]);
        File out = new File(args[3]);

        try (ZipFile zip = new ZipFile(base);
             ZipOutputStream zos = new ZipOutputStream(new BufferedOutputStream(new FileOutputStream(out)))) {
            Enumeration<? extends ZipEntry> entries = zip.entries();
            while (entries.hasMoreElements()) {
                ZipEntry entry = entries.nextElement();
                if (entry.isDirectory()) continue;
                ZipEntry copy = new ZipEntry(entry.getName());
                copy.setMethod(entry.getMethod());
                if (entry.getMethod() == ZipEntry.STORED) {
                    copy.setSize(entry.getSize());
                    copy.setCompressedSize(entry.getCompressedSize());
                    copy.setCrc(entry.getCrc());
                }
                zos.putNextEntry(copy);
                try (InputStream in = zip.getInputStream(entry)) {
                    transfer(in, zos);
                }
                zos.closeEntry();
            }

            writeFile(zos, "classes.dex", dex);

            Path root = assetsRoot.toPath();
            try (Stream<Path> files = Files.walk(root)) {
                for (Path file : (Iterable<Path>) files.filter(Files::isRegularFile)::iterator) {
                    String relative = root.relativize(file).toString().replace(File.separatorChar, '/');
                    writeFile(zos, "assets/" + relative, file.toFile());
                }
            }
        }
    }

    private static void writeFile(ZipOutputStream zos, String name, File file) throws IOException {
        zos.putNextEntry(new ZipEntry(name));
        Files.copy(file.toPath(), zos);
        zos.closeEntry();
    }

    private static void transfer(InputStream in, OutputStream out) throws IOException {
        byte[] chunk = new byte[1 << 16];
        int read;
        while ((read = in.read(chunk)) > 0) out.write(chunk, 0, read);
    }
}
