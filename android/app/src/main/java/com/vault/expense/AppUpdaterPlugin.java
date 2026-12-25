package com.vault.expense;

import android.content.ActivityNotFoundException;
import android.content.Context;
import android.content.Intent;
import android.content.pm.PackageInfo;
import android.content.pm.PackageManager;
import android.content.pm.Signature;
import android.content.pm.SigningInfo;
import android.net.Uri;
import android.os.Build;
import android.os.StatFs;
import androidx.core.content.FileProvider;
import androidx.core.content.pm.PackageInfoCompat;
import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import java.io.BufferedInputStream;
import java.io.File;
import java.io.FileInputStream;
import java.io.FileOutputStream;
import java.io.InputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.security.MessageDigest;
import java.util.HashSet;
import java.util.Locale;
import java.util.Set;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.atomic.AtomicBoolean;

@CapacitorPlugin(name = "AppUpdater")
public class AppUpdaterPlugin extends Plugin {

    private static final String UPDATES_SUBDIR = "updates";
    private static final int CONNECT_TIMEOUT_MS = 15000;
    private static final int READ_TIMEOUT_MS = 30000;
    private static final int MAX_REDIRECTS = 5;
    private static final long MIN_FREE_SPACE_BUFFER_BYTES = 20L * 1024L * 1024L;

    private final ExecutorService executor = Executors.newSingleThreadExecutor();
    private final AtomicBoolean cancelRequested = new AtomicBoolean(false);
    private final AtomicBoolean downloading = new AtomicBoolean(false);

    @Override
    protected void handleOnDestroy() {
        cancelRequested.set(true);
        executor.shutdownNow();
        super.handleOnDestroy();
    }

    @PluginMethod
    public void getAppInfo(PluginCall call) {
        try {
            Context ctx = getContext();
            PackageInfo info = getPackageInfoCompat(ctx.getPackageManager(), ctx.getPackageName(), false);
            JSObject result = new JSObject();
            result.put("packageName", ctx.getPackageName());
            result.put("versionCode", PackageInfoCompat.getLongVersionCode(info));
            result.put("versionName", info.versionName != null ? info.versionName : "0.0.0");
            call.resolve(result);
        } catch (Exception e) {
            call.reject("Unable to read installed app version: " + e.getMessage(), e);
        }
    }

    @PluginMethod
    public void canRequestPackageInstalls(PluginCall call) {
        boolean allowed = true;
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            allowed = getContext().getPackageManager().canRequestPackageInstalls();
        }
        JSObject result = new JSObject();
        result.put("allowed", allowed);
        call.resolve(result);
    }

    @PluginMethod
    public void openUnknownSourcesSettings(PluginCall call) {
        try {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                Intent intent = new Intent(android.provider.Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES);
                intent.setData(Uri.parse("package:" + getContext().getPackageName()));
                intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
                getContext().startActivity(intent);
            }
            call.resolve();
        } catch (Exception e) {
            call.reject("Unable to open Install Unknown Apps settings: " + e.getMessage(), e);
        }
    }

    @PluginMethod
    public void cancelDownload(PluginCall call) {
        cancelRequested.set(true);
        call.resolve();
    }

    @PluginMethod
    public void downloadAndVerifyApk(PluginCall call) {
        if (!downloading.compareAndSet(false, true)) {
            call.reject("A download is already in progress.");
            return;
        }
        cancelRequested.set(false);

        final String rawUrl = call.getString("url", "");
        final String expectedSha256 = call.getString("expectedSha256", "").trim().toLowerCase(Locale.ROOT);
        final String expectedPackage = call.getString("expectedPackage", getContext().getPackageName());
        final String filenameRaw = call.getString("filename", "kharcha-book-update.apk");
        final JSArray allowedHostsArr = call.getArray("allowedHosts");

        if (rawUrl == null || rawUrl.isEmpty()) {
            downloading.set(false);
            call.reject("Download URL is missing.");
            return;
        }
        if (!expectedSha256.matches("^[0-9a-f]{64}$")) {
            downloading.set(false);
            call.reject("Update metadata is missing a valid SHA-256 checksum.");
            return;
        }

        final Set<String> allowedHosts = new HashSet<>();
        if (allowedHostsArr != null) {
            for (int i = 0; i < allowedHostsArr.length(); i++) {
                try {
                    String h = allowedHostsArr.getString(i);
                    if (h != null && !h.trim().isEmpty()) {
                        allowedHosts.add(h.trim().toLowerCase(Locale.ROOT));
                    }
                } catch (Exception ignored) {}
            }
        }
        if (allowedHosts.isEmpty()) {
            downloading.set(false);
            call.reject("No approved download domains configured.");
            return;
        }

        final String safeName = sanitizeApkFilename(filenameRaw);

        executor.execute(() -> {
            File partFile = null;
            File finalFile = null;
            HttpURLConnection conn = null;
            try {
                Context ctx = getContext();
                File updatesDir = new File(ctx.getCacheDir(), UPDATES_SUBDIR);
                if (!updatesDir.exists() && !updatesDir.mkdirs()) {
                    throw new IllegalStateException("Unable to prepare update cache directory.");
                }

                // Clean up older APK files in cache/updates before downloading
                File[] existing = updatesDir.listFiles();
                if (existing != null) {
                    for (File f : existing) {
                        if (f.isFile()) {
                            // Best-effort cleanup
                            f.delete();
                        }
                    }
                }

                partFile = new File(updatesDir, safeName + ".part");
                finalFile = new File(updatesDir, safeName);

                conn = openValidatedHttpsConnection(rawUrl, allowedHosts);
                int statusCode = conn.getResponseCode();
                if (statusCode < 200 || statusCode >= 300) {
                    throw new IllegalStateException("Update server returned HTTP " + statusCode + ".");
                }

                long totalBytes = Build.VERSION.SDK_INT >= Build.VERSION_CODES.N
                    ? conn.getContentLengthLong()
                    : conn.getContentLength();

                // Check available storage before streaming
                StatFs statFs = new StatFs(updatesDir.getAbsolutePath());
                long availableBytes = statFs.getAvailableBytes();
                long requiredBytes = (totalBytes > 0 ? totalBytes : 30L * 1024L * 1024L) + MIN_FREE_SPACE_BUFFER_BYTES;
                if (availableBytes < requiredBytes) {
                    throw new IllegalStateException("Insufficient storage space to download this update.");
                }

                MessageDigest digest = MessageDigest.getInstance("SHA-256");
                long downloadedBytes = 0;
                long lastEmitMs = 0;

                try (InputStream in = new BufferedInputStream(conn.getInputStream());
                     FileOutputStream out = new FileOutputStream(partFile)) {
                    byte[] buffer = new byte[16 * 1024];
                    int read;
                    while ((read = in.read(buffer)) != -1) {
                        if (cancelRequested.get()) {
                            throw new IllegalStateException("DOWNLOAD_CANCELED");
                        }
                        out.write(buffer, 0, read);
                        digest.update(buffer, 0, read);
                        downloadedBytes += read;

                        long now = System.currentTimeMillis();
                        if (now - lastEmitMs >= 150 || (totalBytes > 0 && downloadedBytes == totalBytes)) {
                            lastEmitMs = now;
                            JSObject progress = new JSObject();
                            progress.put("downloadedBytes", downloadedBytes);
                            progress.put("totalBytes", totalBytes > 0 ? totalBytes : 0);
                            progress.put("percent", totalBytes > 0 ? (int) Math.min(100, (downloadedBytes * 100L) / totalBytes) : -1);
                            notifyListeners("downloadProgress", progress);
                        }
                    }
                    out.flush();
                }

                // 1. Verify SHA-256 checksum strictly
                String actualSha256 = bytesToHex(digest.digest());
                if (!actualSha256.equalsIgnoreCase(expectedSha256)) {
                    safeDelete(partFile);
                    call.reject("SHA-256 checksum mismatch. The downloaded APK was rejected and deleted for your safety.");
                    return;
                }

                // 2. Rename to .apk for PackageManager inspection (still never executed before verification)
                if (finalFile.exists()) {
                    safeDelete(finalFile);
                }
                if (!partFile.renameTo(finalFile)) {
                    safeDelete(partFile);
                    throw new IllegalStateException("Failed to finalize downloaded APK file.");
                }

                // 3. Verify package name, versionCode > installed, and signing-certificate compatibility
                PackageManager pm = ctx.getPackageManager();
                PackageInfo installedInfo = getPackageInfoCompat(pm, ctx.getPackageName(), true);
                PackageInfo archiveInfo = getArchiveInfoCompat(pm, finalFile.getAbsolutePath());

                if (archiveInfo == null || archiveInfo.packageName == null) {
                    safeDelete(finalFile);
                    call.reject("Downloaded file is not a valid Android APK and was deleted.");
                    return;
                }

                if (!archiveInfo.packageName.equals(expectedPackage) || !archiveInfo.packageName.equals(ctx.getPackageName())) {
                    safeDelete(finalFile);
                    call.reject("APK package ID mismatch (" + archiveInfo.packageName + "). Update rejected and deleted.");
                    return;
                }

                long installedVersionCode = PackageInfoCompat.getLongVersionCode(installedInfo);
                long archiveVersionCode = PackageInfoCompat.getLongVersionCode(archiveInfo);
                if (archiveVersionCode <= installedVersionCode) {
                    safeDelete(finalFile);
                    call.reject("APK versionCode (" + archiveVersionCode + ") is not newer than installed (" + installedVersionCode + "). Downgrade rejected.");
                    return;
                }

                Set<String> installedCerts = getSigningCertDigests(installedInfo);
                Set<String> archiveCerts = getSigningCertDigests(archiveInfo);
                if (!installedCerts.isEmpty() && !archiveCerts.isEmpty() && !certsCompatible(installedCerts, archiveCerts)) {
                    safeDelete(finalFile);
                    call.reject("APK signing certificate does not match the installed app. Update rejected to protect your local data.");
                    return;
                }

                JSObject result = new JSObject();
                result.put("success", true);
                result.put("verified", true);
                result.put("cacheRelativePath", UPDATES_SUBDIR + "/" + safeName);
                result.put("sha256", actualSha256);
                result.put("packageName", archiveInfo.packageName);
                result.put("versionCode", archiveVersionCode);
                result.put("versionName", archiveInfo.versionName != null ? archiveInfo.versionName : "");
                result.put("sizeBytes", finalFile.length());
                result.put("signatureChecked", !installedCerts.isEmpty() && !archiveCerts.isEmpty());
                call.resolve(result);
            } catch (Exception e) {
                safeDelete(partFile);
                safeDelete(finalFile);
                String msg = e.getMessage() != null ? e.getMessage() : "APK download failed.";
                if ("DOWNLOAD_CANCELED".equals(msg)) {
                    call.reject("Download canceled.");
                } else {
                    call.reject(msg, e);
                }
            } finally {
                if (conn != null) {
                    conn.disconnect();
                }
                downloading.set(false);
            }
        });
    }

    @PluginMethod
    public void installVerifiedApk(PluginCall call) {
        String relPath = call.getString("cacheRelativePath", "");
        if (relPath == null || !relPath.startsWith(UPDATES_SUBDIR + "/") || relPath.contains("..") || !relPath.endsWith(".apk")) {
            call.reject("Invalid APK file path.");
            return;
        }

        Context ctx = getContext();
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O && !ctx.getPackageManager().canRequestPackageInstalls()) {
            JSObject needsPerm = new JSObject();
            needsPerm.put("success", false);
            needsPerm.put("needsPermission", true);
            call.resolve(needsPerm);
            return;
        }

        try {
            File cacheRoot = ctx.getCacheDir().getCanonicalFile();
            File apkFile = new File(ctx.getCacheDir(), relPath).getCanonicalFile();
            File updatesDir = new File(cacheRoot, UPDATES_SUBDIR).getCanonicalFile();
            if (!apkFile.getPath().startsWith(updatesDir.getPath() + File.separator) || !apkFile.exists()) {
                call.reject("Verified APK file not found. Please download the update again.");
                return;
            }

            Uri contentUri = FileProvider.getUriForFile(
                ctx,
                ctx.getPackageName() + ".fileprovider",
                apkFile
            );

            Intent installIntent = new Intent(Intent.ACTION_VIEW);
            installIntent.setDataAndType(contentUri, "application/vnd.android.package-archive");
            installIntent.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION | Intent.FLAG_ACTIVITY_NEW_TASK);
            ctx.startActivity(installIntent);

            JSObject result = new JSObject();
            result.put("success", true);
            result.put("launched", true);
            call.resolve(result);
        } catch (ActivityNotFoundException e) {
            call.reject("No Android package installer available on this device.", e);
        } catch (Exception e) {
            call.reject("Unable to launch APK installer: " + e.getMessage(), e);
        }
    }

    private HttpURLConnection openValidatedHttpsConnection(String startUrl, Set<String> allowedHosts) throws Exception {
        String currentUrl = startUrl;
        for (int hops = 0; hops <= MAX_REDIRECTS; hops++) {
            URL url = new URL(currentUrl);
            if (!"https".equalsIgnoreCase(url.getProtocol())) {
                throw new SecurityException("Only HTTPS update downloads are allowed.");
            }
            String host = url.getHost() != null ? url.getHost().toLowerCase(Locale.ROOT) : "";
            if (!isHostAllowed(host, allowedHosts)) {
                throw new SecurityException("Download host is not in the approved update domains list: " + host);
            }

            HttpURLConnection conn = (HttpURLConnection) url.openConnection();
            conn.setInstanceFollowRedirects(false);
            conn.setConnectTimeout(CONNECT_TIMEOUT_MS);
            conn.setReadTimeout(READ_TIMEOUT_MS);
            conn.setRequestProperty("Accept", "application/vnd.android.package-archive, application/octet-stream");
            conn.connect();

            int code = conn.getResponseCode();
            if (code == HttpURLConnection.HTTP_MOVED_PERM ||
                code == HttpURLConnection.HTTP_MOVED_TEMP ||
                code == HttpURLConnection.HTTP_SEE_OTHER ||
                code == 307 || code == 308) {
                String location = conn.getHeaderField("Location");
                conn.disconnect();
                if (location == null || location.isEmpty()) {
                    throw new IllegalStateException("Redirect missing Location header.");
                }
                currentUrl = new URL(url, location).toString();
                continue;
            }
            return conn;
        }
        throw new IllegalStateException("Too many redirects while downloading update.");
    }

    private boolean isHostAllowed(String host, Set<String> allowedHosts) {
        if (host.isEmpty()) return false;
        return allowedHosts.contains(host);
    }

    private String sanitizeApkFilename(String raw) {
        String clean = (raw == null ? "kharcha-book-update.apk" : raw)
            .replaceAll("[^a-zA-Z0-9._-]", "_");
        if (!clean.toLowerCase(Locale.ROOT).endsWith(".apk")) {
            clean = clean + ".apk";
        }
        if (clean.length() > 80) {
            clean = "kharcha-book-update.apk";
        }
        return clean;
    }

    @SuppressWarnings("deprecation")
    private PackageInfo getPackageInfoCompat(PackageManager pm, String packageName, boolean withSigning) throws PackageManager.NameNotFoundException {
        int flags = 0;
        if (withSigning) {
            flags = Build.VERSION.SDK_INT >= Build.VERSION_CODES.P
                ? PackageManager.GET_SIGNING_CERTIFICATES
                : PackageManager.GET_SIGNATURES;
        }
        return pm.getPackageInfo(packageName, flags);
    }

    @SuppressWarnings("deprecation")
    private PackageInfo getArchiveInfoCompat(PackageManager pm, String archivePath) {
        int flags = Build.VERSION.SDK_INT >= Build.VERSION_CODES.P
            ? PackageManager.GET_SIGNING_CERTIFICATES
            : PackageManager.GET_SIGNATURES;
        return pm.getPackageArchiveInfo(archivePath, flags);
    }

    @SuppressWarnings("deprecation")
    private Set<String> getSigningCertDigests(PackageInfo info) {
        Set<String> digests = new HashSet<>();
        if (info == null) return digests;
        try {
            Signature[] signatures = null;
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.P) {
                SigningInfo signingInfo = info.signingInfo;
                if (signingInfo != null) {
                    signatures = signingInfo.hasMultipleSigners()
                        ? signingInfo.getApkContentsSigners()
                        : signingInfo.getSigningCertificateHistory();
                }
            } else {
                signatures = info.signatures;
            }
            if (signatures != null) {
                MessageDigest md = MessageDigest.getInstance("SHA-256");
                for (Signature sig : signatures) {
                    md.reset();
                    digests.add(bytesToHex(md.digest(sig.toByteArray())));
                }
            }
        } catch (Exception ignored) {}
        return digests;
    }

    private boolean certsCompatible(Set<String> installed, Set<String> archive) {
        for (String digest : archive) {
            if (installed.contains(digest)) {
                return true;
            }
        }
        return false;
    }

    private String bytesToHex(byte[] bytes) {
        StringBuilder sb = new StringBuilder(bytes.length * 2);
        for (byte b : bytes) {
            sb.append(String.format(Locale.ROOT, "%02x", b));
        }
        return sb.toString();
    }

    private void safeDelete(File file) {
        if (file != null && file.exists()) {
            try {
                file.delete();
            } catch (Exception ignored) {}
        }
    }
}
