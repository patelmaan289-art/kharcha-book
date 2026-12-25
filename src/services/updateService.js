import { Capacitor, registerPlugin } from "@capacitor/core";

const AppUpdater = registerPlugin("AppUpdater");

export const EXPECTED_APP_ID = "com.vault.expense";
const UPDATE_CACHE_KEY = "kharcha-book-update-cache-v1";
const DEFAULT_INTERVAL_HOURS = 6;

const rawManifestUrl = (import.meta.env.VITE_UPDATE_MANIFEST_URL || "").trim();
const rawAllowedHosts = (import.meta.env.VITE_ALLOWED_UPDATE_HOSTS || "").trim();
const rawIntervalHours = Number(import.meta.env.VITE_UPDATE_CHECK_INTERVAL_HOURS || DEFAULT_INTERVAL_HOURS);
const rawPublicKeySpki = (import.meta.env.VITE_UPDATE_MANIFEST_PUBLIC_KEY || "").trim();

export const ALLOWED_UPDATE_HOSTS = rawAllowedHosts
  .split(",")
  .map(h => h.trim().toLowerCase())
  .filter(Boolean);

export const UPDATE_CHECK_INTERVAL_MS =
  (Number.isFinite(rawIntervalHours) && rawIntervalHours > 0 ? rawIntervalHours : DEFAULT_INTERVAL_HOURS) *
  60 *
  60 *
  1000;

export function isUpdateServerConfigured() {
  if (!rawManifestUrl || rawManifestUrl.includes("yourdomain.com")) return false;
  if (ALLOWED_UPDATE_HOSTS.length === 0) return false;
  try {
    const parsed = new URL(rawManifestUrl);
    return parsed.protocol === "https:" && ALLOWED_UPDATE_HOSTS.includes(parsed.hostname.toLowerCase());
  } catch {
    return false;
  }
}

export function isAllowedHttpsUrl(rawUrl) {
  try {
    const parsed = new URL(rawUrl);
    return (
      parsed.protocol === "https:" &&
      ALLOWED_UPDATE_HOSTS.includes(parsed.hostname.toLowerCase())
    );
  } catch {
    return false;
  }
}

function readUpdateCache() {
  try {
    const raw = window.localStorage.getItem(UPDATE_CACHE_KEY);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

function writeUpdateCache(cacheObj) {
  try {
    window.localStorage.setItem(UPDATE_CACHE_KEY, JSON.stringify(cacheObj));
  } catch {
    // Ignore storage quota errors cleanly
  }
}

function canonicalManifestPayload(manifest) {
  return JSON.stringify({
    app_id: manifest.app_id,
    version_name: manifest.version_name,
    version_code: manifest.version_code,
    minimum_supported_version_code: manifest.minimum_supported_version_code,
    apk_url: manifest.apk_url,
    sha256: manifest.sha256,
    release_date: manifest.release_date,
    mandatory_update: manifest.mandatory_update,
    release_notes: manifest.release_notes
  });
}

function base64ToBytes(b64) {
  const clean = String(b64 || "").replace(/\s+/g, "");
  const bin = atob(clean);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

/**
 * Verifies optional detached ECDSA P-256 signature on update manifest metadata.
 * Only enforced when VITE_UPDATE_MANIFEST_PUBLIC_KEY is configured.
 */
async function verifyManifestSignature(manifest) {
  if (!rawPublicKeySpki) return { checked: false, valid: true };
  if (!manifest.signature || typeof manifest.signature !== "string") {
    return { checked: true, valid: false, error: "Update manifest signature is missing." };
  }
  try {
    if (!window.crypto?.subtle) {
      return { checked: true, valid: false, error: "WebCrypto unavailable to verify manifest signature." };
    }
    const key = await window.crypto.subtle.importKey(
      "spki",
      base64ToBytes(rawPublicKeySpki),
      { name: "ECDSA", namedCurve: "P-256" },
      false,
      ["verify"]
    );
    const data = new TextEncoder().encode(canonicalManifestPayload(manifest));
    const sig = base64ToBytes(manifest.signature);
    const valid = await window.crypto.subtle.verify(
      { name: "ECDSA", hash: "SHA-256" },
      key,
      sig,
      data
    );
    return { checked: true, valid, error: valid ? null : "Update manifest signature verification failed." };
  } catch {
    return { checked: true, valid: false, error: "Invalid update manifest signature or public key." };
  }
}

export function validateManifest(raw) {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) {
    throw new Error("Invalid update configuration format.");
  }
  if (raw.app_id !== EXPECTED_APP_ID) {
    throw new Error(`Incompatible update configuration for app_id: ${raw.app_id}`);
  }

  const versionCode = Number(raw.version_code);
  const minSupported = Number(raw.minimum_supported_version_code ?? 1);
  if (!Number.isInteger(versionCode) || versionCode < 1) {
    throw new Error("Update manifest has an invalid version_code.");
  }
  if (!Number.isInteger(minSupported) || minSupported < 1) {
    throw new Error("Update manifest has an invalid minimum_supported_version_code.");
  }
  if (typeof raw.version_name !== "string" || !raw.version_name.trim()) {
    throw new Error("Update manifest is missing version_name.");
  }
  if (typeof raw.apk_url !== "string" || !isAllowedHttpsUrl(raw.apk_url)) {
    throw new Error("Update APK URL is not HTTPS or is not from an approved domain.");
  }

  const sha256 = String(raw.sha256 || "").trim().toLowerCase();
  if (!/^[0-9a-f]{64}$/.test(sha256)) {
    throw new Error("Update manifest is missing a valid 64-character SHA-256 checksum.");
  }

  const releaseNotes = Array.isArray(raw.release_notes)
    ? raw.release_notes.map(n => String(n || "").trim()).filter(Boolean).slice(0, 20)
    : [];

  return {
    app_id: raw.app_id,
    version_name: raw.version_name.trim(),
    version_code: versionCode,
    minimum_supported_version_code: minSupported,
    apk_url: raw.apk_url.trim(),
    sha256,
    release_date: typeof raw.release_date === "string" ? raw.release_date.trim() : "",
    mandatory_update: Boolean(raw.mandatory_update),
    release_notes: releaseNotes,
    signature: typeof raw.signature === "string" ? raw.signature.trim() : ""
  };
}

export const updateService = {
  isConfigured() {
    return isUpdateServerConfigured();
  },

  isNativeAndroid() {
    return Capacitor.isNativePlatform() && Capacitor.getPlatform() === "android";
  },

  getCachedState() {
    return readUpdateCache();
  },

  async getInstalledAppInfo(fallbackVersionName = "2.0.0", fallbackVersionCode = 2) {
    if (this.isNativeAndroid()) {
      try {
        const info = await AppUpdater.getAppInfo();
        return {
          packageName: info.packageName || EXPECTED_APP_ID,
          versionCode: Number(info.versionCode) || fallbackVersionCode,
          versionName: info.versionName || fallbackVersionName
        };
      } catch {}
    }
    return {
      packageName: EXPECTED_APP_ID,
      versionCode: fallbackVersionCode,
      versionName: fallbackVersionName
    };
  },

  async checkForUpdates({ force = false, fallbackVersionName = "2.0.0", fallbackVersionCode = 2 } = {}) {
    const installed = await this.getInstalledAppInfo(fallbackVersionName, fallbackVersionCode);
    const cache = readUpdateCache();
    const now = Date.now();

    if (!isUpdateServerConfigured()) {
      return {
        configured: false,
        status: "unconfigured",
        installed,
        lastCheckedAt: cache?.lastCheckedAt || null,
        manifest: cache?.manifest || null,
        updateAvailable: false,
        mandatory: false,
        message: "Update server is not configured yet for this build."
      };
    }

    // Throttle automatic checks using configured interval
    if (!force && cache?.lastCheckedAt && now - cache.lastCheckedAt < UPDATE_CHECK_INTERVAL_MS) {
      const cachedManifest = cache.manifest || null;
      const updateAvailable = Boolean(cachedManifest && cachedManifest.version_code > installed.versionCode);
      const mandatory = Boolean(
        updateAvailable &&
        (cachedManifest.mandatory_update || installed.versionCode < cachedManifest.minimum_supported_version_code)
      );
      return {
        configured: true,
        fromCache: true,
        status: updateAvailable ? "available" : "up-to-date",
        installed,
        lastCheckedAt: cache.lastCheckedAt,
        manifest: cachedManifest,
        updateAvailable,
        mandatory
      };
    }

    try {
      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), 12000);
      const sep = rawManifestUrl.includes("?") ? "&" : "?";
      const response = await fetch(`${rawManifestUrl}${sep}_t=${now}`, {
        method: "GET",
        cache: "no-store",
        headers: { Accept: "application/json" },
        signal: controller.signal
      });
      clearTimeout(timeout);

      if (!response.ok) {
        throw new Error(`Update server returned HTTP ${response.status}.`);
      }

      const json = await response.json();
      const manifest = validateManifest(json);
      const sigResult = await verifyManifestSignature(manifest);
      if (!sigResult.valid) {
        throw new Error(sigResult.error || "Update manifest signature invalid.");
      }

      const updateAvailable = manifest.version_code > installed.versionCode;
      const mandatory = Boolean(
        updateAvailable &&
        (manifest.mandatory_update || installed.versionCode < manifest.minimum_supported_version_code)
      );

      writeUpdateCache({
        lastCheckedAt: now,
        manifest
      });

      return {
        configured: true,
        fromCache: false,
        status: updateAvailable ? "available" : "up-to-date",
        installed,
        lastCheckedAt: now,
        manifest,
        updateAvailable,
        mandatory,
        signatureVerified: sigResult.checked && sigResult.valid,
        message: updateAvailable
          ? `Version ${manifest.version_name} is available!`
          : "You are using the latest version."
      };
    } catch (err) {
      const msg =
        err?.name === "AbortError"
          ? "Update check timed out. App continues working offline."
          : err?.message || "Unable to reach update server. App continues working offline.";
      return {
        configured: true,
        status: "error",
        installed,
        lastCheckedAt: cache?.lastCheckedAt || null,
        manifest: cache?.manifest || null,
        updateAvailable: false,
        mandatory: false,
        error: msg
      };
    }
  },

  async addDownloadProgressListener(listener) {
    if (!this.isNativeAndroid()) return () => {};
    try {
      const handle = await AppUpdater.addListener("downloadProgress", listener);
      return () => {
        try {
          handle.remove();
        } catch {}
      };
    } catch {
      return () => {};
    }
  },

  async downloadAndVerifyApk(manifest) {
    if (!manifest) throw new Error("No update manifest provided.");
    if (!isAllowedHttpsUrl(manifest.apk_url)) {
      throw new Error("Download blocked: APK URL is not HTTPS or not on an approved domain.");
    }
    if (!this.isNativeAndroid()) {
      throw new Error("In-app APK download & installation is only available in the Android app.");
    }
    return AppUpdater.downloadAndVerifyApk({
      url: manifest.apk_url,
      expectedSha256: manifest.sha256,
      expectedPackage: EXPECTED_APP_ID,
      filename: `kharcha-book-${manifest.version_name}.apk`,
      allowedHosts: ALLOWED_UPDATE_HOSTS
    });
  },

  async cancelDownload() {
    if (!this.isNativeAndroid()) return;
    try {
      await AppUpdater.cancelDownload();
    } catch {}
  },

  async canRequestPackageInstalls() {
    if (!this.isNativeAndroid()) return false;
    try {
      const res = await AppUpdater.canRequestPackageInstalls();
      return Boolean(res?.allowed);
    } catch {
      return false;
    }
  },

  async openUnknownSourcesSettings() {
    if (!this.isNativeAndroid()) return;
    await AppUpdater.openUnknownSourcesSettings();
  },

  async installVerifiedApk(cacheRelativePath) {
    if (!this.isNativeAndroid()) {
      throw new Error("APK installation is only available in the Android app.");
    }
    return AppUpdater.installVerifiedApk({ cacheRelativePath });
  }
};
