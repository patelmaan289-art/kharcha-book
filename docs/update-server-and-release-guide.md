# Kharcha Book — Supabase Auth & Centralized APK Update Guide

## 1. Supabase Authentication Setup

1. Create a Supabase project at https://supabase.com/dashboard.
2. In **SQL Editor**, run [`supabase/schema.sql`](../supabase/schema.sql).
   - Creates only `public.profiles` (`id`, `full_name`, `email`, `updated_at`) with Row Level Security (`auth.uid() = id`).
   - Financial transactions remain **100% local** in `localStorage` (`kharcha-book-data-v1`) and are **never** uploaded.
3. In **Authentication → Providers → Email**:
   - Enable **Email** provider and **Confirm email** (recommended).
4. **Google Sign-In Setup (Optional OAuth Provider):**
   - In [Google Cloud Console](https://console.cloud.google.com/) → **APIs & Services → Credentials**, create an **OAuth 2.0 Client ID** (type: **Web application**).
   - Add this **Authorized redirect URI** (copy exact URL shown in Supabase's Google provider screen):
     ```text
     https://YOUR_PROJECT_REF.supabase.co/auth/v1/callback
     ```
   - In Supabase Dashboard → **Authentication → Providers → Google**, toggle **Enable**, paste the **Client ID** and **Client Secret** *(keep Client Secret inside Supabase only—never in frontend code or `.env`!)*.
   - In **Authentication → URL Configuration → Redirect URLs**, add:
     - `http://localhost:5173` (local web preview)
     - Your deployed web URL (if hosted)
     - `com.vault.expense://auth/callback` (Android APK deep link)
   - On Android, **Continue with Google** automatically opens a Chrome Custom Tab (`@capacitor/browser`) and returns to the app via `com.vault.expense://auth/callback` (PKCE code exchange), because Google blocks OAuth inside embedded WebViews.
5. In **Authentication → URL Configuration**:
   - Set **Site URL** to your primary web URL (or `http://localhost:5173` during development).
6. Copy `.env.example` to `.env` and set **only public keys**:
   ```env
   VITE_SUPABASE_URL=https://YOUR_PROJECT_REF.supabase.co
   VITE_SUPABASE_ANON_KEY=YOUR_PUBLISHABLE_OR_ANON_KEY
   ```
   > **Security rule:** Never place `service_role` keys, database passwords, or signing credentials in `.env`, frontend code, or git.

---

## 2. Centralized HTTPS APK Update Server Setup

Host two things over **HTTPS only**:
1. The APK file (e.g., `https://yourdomain.com/downloads/kharcha-book-2.1.0.apk`)
2. The JSON manifest (e.g., `https://yourdomain.com/updates/latest.json`)

See [`update-server/latest.example.json`](../update-server/latest.example.json) for the required schema:
- `app_id`: MUST be `"com.vault.expense"`
- `version_code`: integer strictly higher than installed `versionCode`
- `version_name`: human-readable version string (e.g. `"2.1.0"`)
- `minimum_supported_version_code`: integer; users below this see a mandatory update warning (local data is never deleted)
- `apk_url`: HTTPS URL on a hostname listed in `VITE_ALLOWED_UPDATE_HOSTS`
- `sha256`: 64-character lowercase SHA-256 hex digest of the exact APK file
- `release_date`: `YYYY-MM-DD`
- `mandatory_update`: boolean
- `release_notes`: array of short strings

Configure `.env`:
```env
VITE_UPDATE_MANIFEST_URL=https://yourdomain.com/updates/latest.json
VITE_ALLOWED_UPDATE_HOSTS=yourdomain.com,github.com,objects.githubusercontent.com,release-assets.githubusercontent.com
VITE_UPDATE_CHECK_INTERVAL_HOURS=6
```

### Optional Manifest Signing (ECDSA P-256)
To prevent tampering with `latest.json` on the hosting server:
1. Generate a keypair offline (keep `manifest-private.pem` strictly outside git):
   ```bash
   openssl ecparam -name prime256v1 -genkey -noout -out manifest-private.pem
   openssl ec -in manifest-private.pem -pubout -out manifest-public.pem
   ```
2. Base64-encode the DER public key into `VITE_UPDATE_MANIFEST_PUBLIC_KEY`.
3. Pass `UPDATE_MANIFEST_PRIVATE_KEY_PATH=/secure/path/manifest-private.pem` when running `scripts/prepare-release.mjs`.

---

## 3. Production APK Signing Compatibility (CRITICAL)

Android allows an in-place APK update (keeping existing users' `localStorage` data intact) **only** if:
1. `applicationId` stays **`com.vault.expense`**.
2. The signing certificate matches the certificate of the APK already installed on users' phones.

### Check the certificate of your existing APK
```bash
apksigner verify --print-certs existing-kharcha-book.apk
```
*(or `keytool -printcert -jarfile existing-kharcha-book.apk`)*

### Configure local release signing (never commit secrets!)
Place your keystore outside the repo (or in ignored `*.jks`/`*.keystore`). Pass credentials via environment variables or `android/keystore.properties` (never committed):
- `RELEASE_STORE_FILE`
- `RELEASE_STORE_PASSWORD`
- `RELEASE_KEY_ALIAS`
- `RELEASE_KEY_PASSWORD`

In GitHub Actions (`.github/workflows/build-apk.yml`), store the base64-encoded keystore and passwords in **Repository Secrets**, never inside workflow YAML.

> **Important:** The current repo has no `signingConfigs` block and CI runs `./gradlew assembleDebug`. Verify which key signed your users' installed APKs before publishing your first centralized update.

---

## 4. Future Release Procedure

1. Make code changes and keep `kharcha-book-data-v1` backward-compatible.
2. Increment `versionCode` (integer) and update `versionName` in `android/app/build.gradle`, plus `version` in `package.json` and `APP_VERSION` in `src/main.jsx`.
3. Build and sync web assets:
   ```bash
   npm run cap:build
   ```
4. Build and sign the production APK using the **same** signing key (`assembleRelease` once release signing is configured).
5. Generate SHA-256 checksum & release manifest (refuses to overwrite existing release manifests unless `--force` is passed):
   ```bash
   node scripts/prepare-release.mjs \
     --apk path/to/kharcha-book-2.1.0.apk \
     --version-name 2.1.0 \
     --version-code 3 \
     --min-version-code 2 \
     --apk-url https://yourdomain.com/downloads/kharcha-book-2.1.0.apk \
     --notes "Feature A|Bug fix B"
   ```
   Manual SHA-256 check:
   - Windows PowerShell: `Get-FileHash path\to\app.apk -Algorithm SHA256`
   - Linux/macOS: `sha256sum path/to/app.apk`
6. Upload the APK to the approved HTTPS host and publish the generated JSON to your `VITE_UPDATE_MANIFEST_URL`.
7. Verify on a **separate test device** with a copy of real data before announcing.

---

## 5. Backup & Recovery

- **Before editing source code:** A pre-change source backup archive was saved at `scratch/kharcha-book-pre-auth-updater-backup.zip` (inside this conversation's artifact scratch folder).
- **For end users:** Always keep JSON backup exports from **Settings → Backup & Restore → Export Backup**. Updating an APK with the same `applicationId` and signing key preserves `localStorage` data automatically.
- **If an update fails checksum/signature verification:** `AppUpdaterPlugin` immediately deletes the downloaded `.apk` / `.part` file and never invokes the Android installer.
