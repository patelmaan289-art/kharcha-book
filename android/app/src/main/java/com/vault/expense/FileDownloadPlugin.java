package com.vault.expense;

import android.content.ContentResolver;
import android.content.ContentValues;
import android.content.Context;
import android.media.MediaScannerConnection;
import android.net.Uri;
import android.os.Build;
import android.os.Environment;
import android.provider.MediaStore;
import android.util.Base64;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import java.io.File;
import java.io.FileOutputStream;
import java.io.OutputStream;
import java.nio.charset.StandardCharsets;

@CapacitorPlugin(name = "FileDownload")
public class FileDownloadPlugin extends Plugin {

    private static final String SUBFOLDER = "Kharcha Book";

    @PluginMethod
    public void saveToDownloads(PluginCall call) {
        String rawName = call.getString("filename", "kharcha-book-file");
        String data = call.getString("data", "");
        boolean isBase64 = Boolean.TRUE.equals(call.getBoolean("isBase64", true));
        String mimeType = call.getString("mimeType", "application/octet-stream");

        if (data == null || data.isEmpty()) {
            call.reject("File content is empty.");
            return;
        }

        String safeName = sanitizeFilename(rawName);
        byte[] bytes;
        try {
            if (isBase64) {
                String clean = data.replaceFirst("^data:[^;]+;base64,", "").replaceAll("\\s+", "");
                bytes = Base64.decode(clean, Base64.DEFAULT);
            } else {
                bytes = data.getBytes(StandardCharsets.UTF_8);
            }
        } catch (Exception e) {
            call.reject("Failed to decode file content: " + e.getMessage(), e);
            return;
        }

        if (bytes.length == 0) {
            call.reject("Decoded file content is empty.");
            return;
        }

        try {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
                // Android 10–16 (API 29–36): MediaStore.Downloads works with zero storage permissions
                // and immediately indexes files in the user's Downloads/Kharcha Book folder.
                JSObject res = saveViaMediaStore(getContext(), safeName, mimeType, bytes, Environment.DIRECTORY_DOWNLOADS + "/" + SUBFOLDER);
                if (res == null) {
                    // Fallback to root Downloads folder if an OEM ROM rejects a subfolder
                    res = saveViaMediaStore(getContext(), safeName, mimeType, bytes, Environment.DIRECTORY_DOWNLOADS);
                }
                if (res == null) {
                    call.reject("Unable to save file to Downloads folder.");
                    return;
                }
                call.resolve(res);
            } else {
                // Android 7–9 (API 24–28): Legacy public Downloads folder + MediaScanner index
                File baseDir = Environment.getExternalStoragePublicDirectory(Environment.DIRECTORY_DOWNLOADS);
                File targetDir = new File(baseDir, SUBFOLDER);
                if (!targetDir.exists() && !targetDir.mkdirs()) {
                    targetDir = baseDir;
                }
                File outFile = getUniqueFile(targetDir, safeName);
                try (FileOutputStream fos = new FileOutputStream(outFile)) {
                    fos.write(bytes);
                    fos.flush();
                }
                MediaScannerConnection.scanFile(
                    getContext(),
                    new String[] { outFile.getAbsolutePath() },
                    new String[] { mimeType },
                    null
                );
                String relativeLocation = targetDir.equals(baseDir)
                    ? "Downloads/" + outFile.getName()
                    : "Downloads/" + SUBFOLDER + "/" + outFile.getName();
                JSObject res = new JSObject();
                res.put("success", true);
                res.put("savedFilename", outFile.getName());
                res.put("location", relativeLocation);
                res.put("uri", Uri.fromFile(outFile).toString());
                call.resolve(res);
            }
        } catch (Exception e) {
            call.reject("Unable to save to Downloads: " + e.getMessage(), e);
        }
    }

    private JSObject saveViaMediaStore(Context context, String filename, String mimeType, byte[] bytes, String relativePath) {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.Q) return null;
        ContentResolver resolver = context.getContentResolver();
        ContentValues values = new ContentValues();
        values.put(MediaStore.Downloads.DISPLAY_NAME, filename);
        values.put(MediaStore.Downloads.MIME_TYPE, mimeType != null && !mimeType.isEmpty() ? mimeType : "application/octet-stream");
        values.put(MediaStore.Downloads.RELATIVE_PATH, relativePath);
        values.put(MediaStore.Downloads.IS_PENDING, 1);

        Uri itemUri = null;
        try {
            itemUri = resolver.insert(MediaStore.Downloads.EXTERNAL_CONTENT_URI, values);
            if (itemUri == null) return null;

            try (OutputStream os = resolver.openOutputStream(itemUri)) {
                if (os == null) {
                    resolver.delete(itemUri, null, null);
                    return null;
                }
                os.write(bytes);
                os.flush();
            }

            ContentValues doneValues = new ContentValues();
            doneValues.put(MediaStore.Downloads.IS_PENDING, 0);
            resolver.update(itemUri, doneValues, null, null);

            String savedName = filename;
            try (android.database.Cursor c = resolver.query(itemUri, new String[] { MediaStore.Downloads.DISPLAY_NAME }, null, null, null)) {
                if (c != null && c.moveToFirst()) {
                    String queried = c.getString(0);
                    if (queried != null && !queried.isEmpty()) savedName = queried;
                }
            } catch (Exception ignored) {}

            JSObject res = new JSObject();
            res.put("success", true);
            res.put("savedFilename", savedName);
            res.put("location", relativePath + "/" + savedName);
            res.put("uri", itemUri.toString());
            return res;
        } catch (Exception e) {
            if (itemUri != null) {
                try {
                    resolver.delete(itemUri, null, null);
                } catch (Exception ignored) {}
            }
            return null;
        }
    }

    private File getUniqueFile(File dir, String filename) {
        File candidate = new File(dir, filename);
        if (!candidate.exists()) return candidate;
        int dot = filename.lastIndexOf('.');
        String base = dot > 0 ? filename.substring(0, dot) : filename;
        String ext = dot > 0 ? filename.substring(dot) : "";
        int i = 1;
        while (candidate.exists() && i < 100) {
            candidate = new File(dir, base + " (" + i + ")" + ext);
            i++;
        }
        return candidate;
    }

    private String sanitizeFilename(String raw) {
        String name = (raw == null || raw.trim().isEmpty()) ? "kharcha-book-file" : raw.trim();
        // Keep safe readable characters only; strip any path separators
        name = name.replaceAll("[/\\\\:*?\"<>|]", "_");
        if (name.length() > 120) {
            int dot = name.lastIndexOf('.');
            String ext = dot > 0 ? name.substring(dot) : "";
            name = name.substring(0, Math.min(80, name.length())) + ext;
        }
        return name;
    }
}
