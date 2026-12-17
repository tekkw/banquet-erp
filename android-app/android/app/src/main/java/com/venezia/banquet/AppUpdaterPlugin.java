package com.venezia.banquet;

import android.content.Intent;
import android.content.pm.ApplicationInfo;
import android.content.pm.PackageInfo;
import android.content.pm.PackageManager;
import android.net.Uri;
import android.os.Build;
import android.provider.Settings;
import androidx.core.content.FileProvider;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import java.io.BufferedInputStream;
import java.io.File;
import java.io.FileOutputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.security.MessageDigest;
import java.security.cert.CertificateFactory;
import java.security.cert.X509Certificate;
import java.util.Locale;

@CapacitorPlugin(name = "AppUpdater")
public class AppUpdaterPlugin extends Plugin {
    private static final String EXPECTED_HOST = "pnolttdubxxmxorufpyk.supabase.co";
    private static final String SIGNED_PATH_PREFIX = "/storage/v1/object/sign/app-releases/";
    private static final String PREFS = "verified_app_update";

    @PluginMethod
    public void getInstalledInfo(PluginCall call) {
        try {
            PackageInfo info = packageInfo(getContext().getPackageName());
            JSObject result = new JSObject();
            result.put("packageName", info.packageName);
            result.put("versionName", info.versionName);
            result.put("versionCode", longVersionCode(info));
            result.put("signingCertificateSha256", signingSha256(info));
            result.put("sdkInt", Build.VERSION.SDK_INT);
            result.put("releaseChannel", BuildConfig.UPDATE_CHANNEL);
            call.resolve(result);
        } catch (Exception error) {
            call.reject("설치된 앱 정보를 확인하지 못했습니다.", error);
        }
    }

    @PluginMethod
    public void getInstallPermissionStatus(PluginCall call) {
        JSObject result = new JSObject();
        result.put("granted", canInstallPackages());
        call.resolve(result);
    }

    @PluginMethod
    public void downloadAndInstall(PluginCall call) {
        String signedUrl = call.getString("signedUrl", "");
        String expectedPackage = call.getString("packageName", "");
        String expectedHash = normalizeHash(call.getString("sha256", ""));
        String expectedSigner = normalizeHash(call.getString("signingCertificateSha256", ""));
        Long expectedSize = call.getLong("size");
        Long expectedVersion = call.getLong("versionCode");
        if (!isAllowedSignedUrl(signedUrl) || !getContext().getPackageName().equals(expectedPackage)
                || expectedHash.length() != 64 || expectedSigner.length() != 64
                || expectedSize == null || expectedSize <= 0 || expectedVersion == null) {
            call.reject("허용되지 않은 업데이트 요청입니다.");
            return;
        }
        new Thread(() -> downloadAndVerify(call, signedUrl, expectedPackage, expectedVersion,
                expectedSize, expectedHash, expectedSigner)).start();
    }

    @PluginMethod
    public void resumeInstall(PluginCall call) {
        File apk = pendingApk();
        if (!apk.isFile()) {
            call.reject("설치를 이어갈 검증된 APK가 없습니다.");
            return;
        }
        if (!canInstallPackages()) {
            openInstallPermission();
            JSObject result = new JSObject();
            result.put("status", "permission_required");
            call.resolve(result);
            return;
        }
        launchInstaller(apk);
        JSObject result = new JSObject();
        result.put("status", "installer_opened");
        call.resolve(result);
    }

    private void downloadAndVerify(PluginCall call, String signedUrl, String expectedPackage,
            long expectedVersion, long expectedSize, String expectedHash, String expectedSigner) {
        File directory = new File(getContext().getFilesDir(), "updates");
        File partial = new File(directory, "pending.apk.part");
        File verified = pendingApk();
        HttpURLConnection connection = null;
        try {
            if (!directory.exists() && !directory.mkdirs()) throw new Exception("업데이트 폴더를 만들 수 없습니다.");
            if (partial.exists()) partial.delete();
            if (verified.exists()) verified.delete();
            connection = (HttpURLConnection) new URL(signedUrl).openConnection();
            connection.setConnectTimeout(15000);
            connection.setReadTimeout(30000);
            connection.setInstanceFollowRedirects(false);
            int status = connection.getResponseCode();
            if (status != HttpURLConnection.HTTP_OK) throw new Exception("APK 다운로드 응답: " + status);
            long declaredLength = connection.getContentLengthLong();
            if (declaredLength > 0 && declaredLength != expectedSize) throw new Exception("다운로드 파일 크기가 릴리스 정보와 다릅니다.");
            MessageDigest digest = MessageDigest.getInstance("SHA-256");
            long received = 0;
            byte[] buffer = new byte[64 * 1024];
            try (BufferedInputStream input = new BufferedInputStream(connection.getInputStream());
                 FileOutputStream output = new FileOutputStream(partial)) {
                int count;
                while ((count = input.read(buffer)) != -1) {
                    output.write(buffer, 0, count);
                    digest.update(buffer, 0, count);
                    received += count;
                    JSObject progress = new JSObject();
                    progress.put("received", received);
                    progress.put("total", expectedSize);
                    progress.put("percent", Math.min(100, (int) ((received * 100L) / expectedSize)));
                    notifyListeners("downloadProgress", progress);
                }
                output.getFD().sync();
            }
            if (received != expectedSize) throw new Exception("APK 파일 크기 검증에 실패했습니다.");
            if (!hex(digest.digest()).equals(expectedHash)) throw new Exception("APK SHA-256 검증에 실패했습니다.");

            PackageInfo archive = archiveInfo(partial.getAbsolutePath());
            PackageInfo installed = packageInfo(getContext().getPackageName());
            if (archive == null || !expectedPackage.equals(archive.packageName)) throw new Exception("APK 패키지명이 현재 앱과 다릅니다.");
            long archiveVersion = longVersionCode(archive);
            if (archiveVersion != expectedVersion || archiveVersion <= longVersionCode(installed)) throw new Exception("APK versionCode가 현재 버전보다 높지 않습니다.");
            String installedSigner = signingSha256(installed);
            String archiveSigner = signingSha256(archive);
            if (!installedSigner.equals(expectedSigner) || !archiveSigner.equals(installedSigner)) throw new Exception("APK 서명 인증서가 설치된 앱과 다릅니다.");
            ApplicationInfo appInfo = archive.applicationInfo;
            if (appInfo != null && appInfo.minSdkVersion > Build.VERSION.SDK_INT) throw new Exception("현재 Android 버전에서 설치할 수 없는 APK입니다.");
            if (!partial.renameTo(verified)) throw new Exception("검증된 APK를 확정하지 못했습니다.");
            getContext().getSharedPreferences(PREFS, 0).edit().putBoolean("verified", true).apply();

            JSObject result = new JSObject();
            if (!canInstallPackages()) {
                openInstallPermission();
                result.put("status", "permission_required");
            } else {
                launchInstaller(verified);
                result.put("status", "installer_opened");
            }
            result.put("versionCode", archiveVersion);
            call.resolve(result);
        } catch (Exception error) {
            partial.delete();
            verified.delete();
            getContext().getSharedPreferences(PREFS, 0).edit().clear().apply();
            call.reject(error.getMessage(), error);
        } finally {
            if (connection != null) connection.disconnect();
        }
    }

    private boolean isAllowedSignedUrl(String value) {
        try {
            URL url = new URL(value);
            return "https".equalsIgnoreCase(url.getProtocol())
                    && EXPECTED_HOST.equalsIgnoreCase(url.getHost())
                    && url.getPath().startsWith(SIGNED_PATH_PREFIX)
                    && url.getQuery() != null && url.getQuery().contains("token=");
        } catch (Exception ignored) { return false; }
    }

    private boolean canInstallPackages() {
        return Build.VERSION.SDK_INT < Build.VERSION_CODES.O || getContext().getPackageManager().canRequestPackageInstalls();
    }

    private void openInstallPermission() {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O) return;
        Intent intent = new Intent(Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES,
                Uri.parse("package:" + getContext().getPackageName()));
        getActivity().startActivity(intent);
    }

    private void launchInstaller(File apk) {
        getActivity().runOnUiThread(() -> {
            Uri uri = FileProvider.getUriForFile(getContext(), getContext().getPackageName() + ".fileprovider", apk);
            Intent intent = new Intent(Intent.ACTION_VIEW);
            intent.setDataAndType(uri, "application/vnd.android.package-archive");
            intent.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION | Intent.FLAG_ACTIVITY_NEW_TASK);
            getActivity().startActivity(intent);
        });
    }

    private File pendingApk() { return new File(new File(getContext().getFilesDir(), "updates"), "verified-update.apk"); }
    private PackageInfo packageInfo(String packageName) throws Exception {
        int flags = Build.VERSION.SDK_INT >= Build.VERSION_CODES.P ? PackageManager.GET_SIGNING_CERTIFICATES : PackageManager.GET_SIGNATURES;
        return getContext().getPackageManager().getPackageInfo(packageName, flags);
    }
    private PackageInfo archiveInfo(String path) {
        int flags = Build.VERSION.SDK_INT >= Build.VERSION_CODES.P ? PackageManager.GET_SIGNING_CERTIFICATES : PackageManager.GET_SIGNATURES;
        return getContext().getPackageManager().getPackageArchiveInfo(path, flags);
    }
    private long longVersionCode(PackageInfo info) {
        return Build.VERSION.SDK_INT >= Build.VERSION_CODES.P ? info.getLongVersionCode() : info.versionCode;
    }
    private String signingSha256(PackageInfo info) throws Exception {
        byte[] bytes;
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.P) {
            bytes = info.signingInfo.getApkContentsSigners()[0].toByteArray();
        } else {
            bytes = info.signatures[0].toByteArray();
        }
        X509Certificate certificate = (X509Certificate) CertificateFactory.getInstance("X.509")
                .generateCertificate(new java.io.ByteArrayInputStream(bytes));
        return hex(MessageDigest.getInstance("SHA-256").digest(certificate.getEncoded()));
    }
    private String normalizeHash(String value) { return value == null ? "" : value.replace(":", "").trim().toLowerCase(Locale.ROOT); }
    private String hex(byte[] bytes) {
        StringBuilder value = new StringBuilder();
        for (byte b : bytes) value.append(String.format(Locale.ROOT, "%02x", b));
        return value.toString();
    }
}
