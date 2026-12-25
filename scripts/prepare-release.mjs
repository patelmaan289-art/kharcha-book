#!/usr/bin/env node
/**
 * Kharcha Book — Release Manifest Generator & Validator
 *
 * Usage:
 *   node scripts/prepare-release.mjs \
 *     --apk path/to/kharcha-book-2.1.0.apk \
 *     --version-name 2.1.0 \
 *     --version-code 3 \
 *     --min-version-code 2 \
 *     --apk-url https://yourdomain.com/downloads/kharcha-book-2.1.0.apk \
 *     --notes "Bug fixes|Performance improvements" \
 *     [--mandatory] \
 *     [--out update-server/releases/latest-2.1.0.json] \
 *     [--force]
 *
 * Optional manifest signing (ECDSA P-256 private key PEM path in env):
 *   UPDATE_MANIFEST_PRIVATE_KEY_PATH=/secure/path/manifest-private.pem
 */

import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";

const EXPECTED_APP_ID = "com.vault.expense";

function parseArgs(argv) {
  const out = { mandatory: false, force: false };
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === "--mandatory") out.mandatory = true;
    else if (arg === "--force") out.force = true;
    else if (arg.startsWith("--") && i + 1 < argv.length) {
      out[arg.slice(2)] = argv[++i];
    }
  }
  return out;
}

function readGradleVersion() {
  const gradlePath = path.resolve("android/app/build.gradle");
  if (!fs.existsSync(gradlePath)) return null;
  const text = fs.readFileSync(gradlePath, "utf8");
  const codeMatch = text.match(/versionCode\s+(\d+)/);
  const nameMatch = text.match(/versionName\s+"([^"]+)"/);
  const appIdMatch = text.match(/applicationId\s+"([^"]+)"/);
  return {
    appId: appIdMatch?.[1] || "",
    versionCode: codeMatch ? Number(codeMatch[1]) : null,
    versionName: nameMatch?.[1] || ""
  };
}

function computeSha256(filePath) {
  const hash = crypto.createHash("sha256");
  const data = fs.readFileSync(filePath);
  hash.update(data);
  return { sha256: hash.digest("hex").toLowerCase(), sizeBytes: data.length };
}

function canonicalPayload(manifest) {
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

function main() {
  const args = parseArgs(process.argv.slice(2));
  const apkPath = args.apk ? path.resolve(args.apk) : "";
  const versionName = String(args["version-name"] || "").trim();
  const versionCode = Number(args["version-code"]);
  const minVersionCode = Number(args["min-version-code"] || 1);
  const apkUrl = String(args["apk-url"] || "").trim();

  if (!apkPath || !fs.existsSync(apkPath)) {
    throw new Error("Missing or nonexistent --apk file.");
  }
  if (!versionName) throw new Error("Missing --version-name.");
  if (!Number.isInteger(versionCode) || versionCode < 1) {
    throw new Error("--version-code must be a positive integer.");
  }
  if (!Number.isInteger(minVersionCode) || minVersionCode < 1 || minVersionCode > versionCode) {
    throw new Error("--min-version-code must be an integer between 1 and --version-code.");
  }

  let parsedUrl;
  try {
    parsedUrl = new URL(apkUrl);
  } catch {
    throw new Error("--apk-url must be a valid HTTPS URL.");
  }
  if (parsedUrl.protocol !== "https:") {
    throw new Error("--apk-url MUST use HTTPS.");
  }

  const gradle = readGradleVersion();
  if (gradle) {
    if (gradle.appId && gradle.appId !== EXPECTED_APP_ID) {
      throw new Error(`applicationId mismatch in build.gradle: ${gradle.appId}`);
    }
    if (gradle.versionCode !== null && versionCode !== gradle.versionCode) {
      console.warn(
        `WARNING: --version-code (${versionCode}) differs from android/app/build.gradle (${gradle.versionCode}).`
      );
    }
  }

  const { sha256, sizeBytes } = computeSha256(apkPath);
  const releaseNotes = String(args.notes || "Bug fixes|Performance improvements")
    .split("|")
    .map(s => s.trim())
    .filter(Boolean);

  const manifest = {
    app_id: EXPECTED_APP_ID,
    version_name: versionName,
    version_code: versionCode,
    minimum_supported_version_code: minVersionCode,
    apk_url: apkUrl,
    sha256,
    release_date: new Date().toISOString().slice(0, 10),
    mandatory_update: Boolean(args.mandatory),
    release_notes: releaseNotes
  };

  // Optional ECDSA P-256 manifest signing (private key NEVER committed)
  const privKeyPath = (process.env.UPDATE_MANIFEST_PRIVATE_KEY_PATH || "").trim();
  if (privKeyPath) {
    const privateKeyPem = fs.readFileSync(path.resolve(privKeyPath), "utf8");
    const signer = crypto.createSign("SHA256");
    signer.update(canonicalPayload(manifest));
    signer.end();
    manifest.signature = signer.sign({ key: privateKeyPem, dsaEncoding: "ieee-p1363" }).toString("base64");
    console.log("Manifest signed with ECDSA P-256 key.");
  }

  const outPath = path.resolve(
    args.out || `update-server/releases/latest-${versionName}-code${versionCode}.json`
  );
  if (fs.existsSync(outPath) && !args.force) {
    throw new Error(`Refusing to overwrite existing release manifest: ${outPath} (pass --force to override).`);
  }

  fs.mkdirSync(path.dirname(outPath), { recursive: true });
  fs.writeFileSync(outPath, JSON.stringify(manifest, null, 2) + "\n", "utf8");

  console.log("Release manifest generated:", outPath);
  console.log("APK size (bytes):", sizeBytes);
  console.log("APK SHA-256:", sha256);
}

try {
  main();
} catch (err) {
  console.error("ERROR:", err.message);
  process.exit(1);
}
