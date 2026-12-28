package com.vault.expense;

import android.app.Activity;
import android.content.ContentResolver;
import android.content.ContentValues;
import android.content.Context;
import android.content.Intent;
import android.database.Cursor;
import android.media.MediaScannerConnection;
import android.net.Uri;
import android.os.Build;
import android.os.Environment;
import android.provider.MediaStore;
import android.provider.OpenableColumns;
import android.util.Base64;
import androidx.activity.result.ActivityResult;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.ActivityCallback;
import com.getcapacitor.annotation.CapacitorPlugin;
import java.io.File;
import java.io.FileOutputStream;
import java.io.IOException;
import java.io.OutputStream;
import java.nio.charset.StandardCharsets;

@CapacitorPlugin(name = "FileDownload")
public class FileDownloadPlugin extends Plugin {

    private byte[] pendingSaveBytes;
    private String pendingSaveFilename;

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
            bytes = decodePayload(data, isBase64);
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
                // Android 10–16 (API 29–36): Save directly inside public Downloads/ folder.
                // Try multiple MediaStore variations for maximum OEM compatibility and capture real errors.
                StringBuilder errors = new StringBuilder();
                JSObject res = tryMediaStoreSave(getContext(), safeName, mimeType, bytes, Environment.DIRECTORY_DOWNLOADS + "/", true, errors);
                if (res == null) {
                    res = tryMediaStoreSave(getContext(), safeName, mimeType, bytes, Environment.DIRECTORY_DOWNLOADS, true, errors);
                }
                if (res == null) {
                    res = tryMediaStoreSave(getContext(), safeName, mimeType, bytes, Environment.DIRECTORY_DOWNLOADS + "/", false, errors);
                }
                if (res == null) {
                    String uniqueName = appendTimestampSuffix(safeName);
                    res = tryMediaStoreSave(getContext(), uniqueName, mimeType, bytes, Environment.DIRECTORY_DOWNLOADS + "/", true, errors);
                }
                if (res == null) {
                    String detail = errors.length() > 0 ? " (" + errors.toString() + ")" : "";
                    call.reject("Unable to save file to Downloads folder" + detail);
                    return;
                }
                call.resolve(res);
            } else {
                // Android 7–9 (API 24–28): Save directly inside public Downloads/ folder + MediaScanner index
                File baseDir = Environment.getExternalStoragePublicDirectory(Environment.DIRECTORY_DOWNLOADS);
                if (!baseDir.exists() && !baseDir.mkdirs()) {
                    call.reject("Unable to access Downloads folder.");
                    return;
                }
                File outFile = getUniqueFile(baseDir, safeName);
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
                JSObject res = new JSObject();
                res.put("success", true);
                res.put("savedFilename", outFile.getName());
                res.put("location", "Downloads/" + outFile.getName());
                res.put("uri", Uri.fromFile(outFile).toString());
                res.put("sizeBytes", bytes.length);
                call.resolve(res);
            }
        } catch (Exception e) {
            call.reject("Unable to save to Downloads: " + e.getMessage(), e);
        }
    }

    @PluginMethod
    public void saveWithPicker(PluginCall call) {
        String rawName = call.getString("filename", "kharcha-book-file");
        String data = call.getString("data", "");
        boolean isBase64 = Boolean.TRUE.equals(call.getBoolean("isBase64", true));
        String mimeType = call.getString("mimeType", "application/pdf");

        if (data == null || data.isEmpty()) {
            call.reject("File content is empty.");
            return;
        }

        String safeName = sanitizeFilename(rawName);
        byte[] bytes;
        try {
            bytes = decodePayload(data, isBase64);
        } catch (Exception e) {
            call.reject("Failed to decode file content: " + e.getMessage(), e);
            return;
        }

        if (bytes.length == 0) {
            call.reject("Decoded file content is empty.");
            return;
        }

        pendingSaveBytes = bytes;
        pendingSaveFilename = safeName;

        try {
            Intent intent = new Intent(Intent.ACTION_CREATE_DOCUMENT);
            intent.addCategory(Intent.CATEGORY_OPENABLE);
            intent.setType((mimeType != null && !mimeType.isEmpty()) ? mimeType : "application/octet-stream");
            intent.putExtra(Intent.EXTRA_TITLE, safeName);
            startActivityForResult(call, intent, "handleSavePickerResult");
        } catch (Exception e) {
            pendingSaveBytes = null;
            pendingSaveFilename = null;
            call.reject("Unable to open device Save dialog: " + e.getMessage(), e);
        }
    }

    @ActivityCallback
    private void handleSavePickerResult(PluginCall call, ActivityResult result) {
        if (call == null) {
            pendingSaveBytes = null;
            pendingSaveFilename = null;
            return;
        }

        byte[] bytes = pendingSaveBytes;
        String fallbackName = pendingSaveFilename != null ? pendingSaveFilename : sanitizeFilename(call.getString("filename", "kharcha-book-file"));
        pendingSaveBytes = null;
        pendingSaveFilename = null;

        if (result == null || result.getResultCode() != Activity.RESULT_OK) {
            JSObject res = new JSObject();
            res.put("success", true);
            res.put("canceled", true);
            call.resolve(res);
            return;
        }

        Intent dataIntent = result.getData();
        Uri targetUri = dataIntent != null ? dataIntent.getData() : null;
        if (targetUri == null) {
            call.reject("No destination file was selected.");
            return;
        }

        if (bytes == null || bytes.length == 0) {
            try {
                String rawData = call.getString("data", "");
                boolean isBase64 = Boolean.TRUE.equals(call.getBoolean("isBase64", true));
                bytes = decodePayload(rawData, isBase64);
            } catch (Exception e) {
                call.reject("File data was lost while saving: " + e.getMessage(), e);
                return;
            }
        }

        if (bytes == null || bytes.length == 0) {
            call.reject("File content is empty.");
            return;
        }

        ContentResolver resolver = getContext().getContentResolver();
        try (OutputStream os = openWritableStream(resolver, targetUri)) {
            if (os == null) {
                call.reject("Unable to write to the selected storage location.");
                return;
            }
            os.write(bytes);
            os.flush();
        } catch (Exception e) {
            call.reject("Failed to write PDF to internal storage: " + e.getMessage(), e);
            return;
        }

        String savedName = queryDisplayName(resolver, targetUri, fallbackName);
        JSObject res = new JSObject();
        res.put("success", true);
        res.put("canceled", false);
        res.put("savedFilename", savedName);
        res.put("location", "Internal Storage/" + savedName);
        res.put("uri", targetUri.toString());
        res.put("sizeBytes", bytes.length);
        call.resolve(res);
    }

    private OutputStream openWritableStream(ContentResolver resolver, Uri uri) throws IOException {
        try {
            OutputStream os = resolver.openOutputStream(uri, "wt");
            if (os != null) return os;
        } catch (Exception ignored) {
            // Some document providers only support "w" mode
        }
        return resolver.openOutputStream(uri, "w");
    }

    private String queryDisplayName(ContentResolver resolver, Uri uri, String fallbackName) {
        try (Cursor c = resolver.query(uri, new String[] { OpenableColumns.DISPLAY_NAME }, null, null, null)) {
            if (c != null && c.moveToFirst()) {
                String queried = c.getString(0);
                if (queried != null && !queried.isEmpty()) return queried;
            }
        } catch (Exception ignored) {}
        return fallbackName;
    }

    private byte[] decodePayload(String data, boolean isBase64) {
        if (isBase64) {
            String clean = data.trim();
            // Strip any data URI prefix, including jsPDF's "data:application/pdf;filename=generated.pdf;base64,"
            int commaIdx = clean.indexOf(',');
            if (clean.startsWith("data:") && commaIdx != -1) {
                clean = clean.substring(commaIdx + 1);
            } else {
                clean = clean.replaceFirst("(?i)^data:[^,]*;base64,", "");
            }
            clean = clean.replaceAll("\\s+", "").replace('-', '+').replace('_', '/');
            int rem = clean.length() % 4;
            if (rem == 2) {
                clean += "==";
            } else if (rem == 3) {
                clean += "=";
            }
            return Base64.decode(clean, Base64.DEFAULT);
        }
        return data.getBytes(StandardCharsets.UTF_8);
    }

    private JSObject tryMediaStoreSave(
        Context context,
        String filename,
        String mimeType,
        byte[] bytes,
        String relativePath,
        boolean usePending,
        StringBuilder errors
    ) {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.Q) return null;
        ContentResolver resolver = context.getContentResolver();
        ContentValues values = new ContentValues();
        values.put(MediaStore.Downloads.DISPLAY_NAME, filename);
        values.put(MediaStore.Downloads.MIME_TYPE, mimeType != null && !mimeType.isEmpty() ? mimeType : "application/octet-stream");
        values.put(MediaStore.Downloads.RELATIVE_PATH, relativePath);
        if (usePending) {
            values.put(MediaStore.Downloads.IS_PENDING, 1);
        }

        Uri itemUri = null;
        try {
            itemUri = resolver.insert(MediaStore.Downloads.EXTERNAL_CONTENT_URI, values);
            if (itemUri == null) {
                appendError(errors, "insert returned null for " + relativePath);
                return null;
            }

            try (OutputStream os = openWritableStream(resolver, itemUri)) {
                if (os == null) {
                    resolver.delete(itemUri, null, null);
                    appendError(errors, "openOutputStream returned null");
                    return null;
                }
                os.write(bytes);
                os.flush();
            }

            if (usePending) {
                ContentValues doneValues = new ContentValues();
                doneValues.put(MediaStore.Downloads.IS_PENDING, 0);
                resolver.update(itemUri, doneValues, null, null);
            }

            String savedName = filename;
            try (Cursor c = resolver.query(itemUri, new String[] { MediaStore.Downloads.DISPLAY_NAME }, null, null, null)) {
                if (c != null && c.moveToFirst()) {
                    String queried = c.getString(0);
                    if (queried != null && !queried.isEmpty()) savedName = queried;
                }
            } catch (Exception ignored) {}

            JSObject res = new JSObject();
            res.put("success", true);
            res.put("savedFilename", savedName);
            res.put("location", "Downloads/" + savedName);
            res.put("uri", itemUri.toString());
            res.put("sizeBytes", bytes.length);
            return res;
        } catch (Exception e) {
            if (itemUri != null) {
                try {
                    resolver.delete(itemUri, null, null);
                } catch (Exception ignored) {}
            }
            appendError(errors, e.getClass().getSimpleName() + ": " + e.getMessage());
            return null;
        }
    }

    private void appendError(StringBuilder errors, String message) {
        if (message == null || message.isEmpty()) return;
        if (errors.length() > 240) return;
        if (errors.length() > 0) errors.append("; ");
        errors.append(message);
    }

    private String appendTimestampSuffix(String filename) {
        int dot = filename.lastIndexOf('.');
        String base = dot > 0 ? filename.substring(0, dot) : filename;
        String ext = dot > 0 ? filename.substring(dot) : "";
        return base + "-" + System.currentTimeMillis() + ext;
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
