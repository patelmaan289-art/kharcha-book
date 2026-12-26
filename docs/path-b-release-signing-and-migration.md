# Path B: Permanent Release Keystore & Safe User Migration Guide (`v2.1.0`)

## Why Path B Is Required
- Verified on **2026-12-26**: The GitHub Release `v1.0.0` APK (`296ffa9a...`) is byte-for-byte identical to the only remaining CI artifact (run `51839230585`), signed with an **ephemeral** `CN=Android Debug` certificate generated at `Dec 25 19:55:00 2026 GMT` (`84143455...`).
- All earlier September 2026 CI artifacts have expired, and no local `.jks` / `.keystore` or GitHub Secrets exist.
- Android rejects in-place updates when the signing certificate changes. Creating **one permanent release keystore now** guarantees every future update from `v2.1.0` (`versionCode 3`) onward installs smoothly **in-place without uninstalling**.

---

## Step 1: Generate Your Permanent Release Keystore (Locally — Outside Git!)

Run in PowerShell on your own machine (choose a strong password and store it in a password manager; **never** paste it into chat or commit the `.jks` file):

```powershell
New-Item -ItemType Directory -Force -Path "$env:USERPROFILE\kharcha-keys" | Out-Null
keytool -genkeypair -v `
  -keystore "$env:USERPROFILE\kharcha-keys\kharcha-book-release.jks" `
  -keyalg RSA -keysize 2048 -validity 10000 `
  -alias kharcha-book-release
```

Record your certificate SHA-256 fingerprint for future verification:

```powershell
keytool -list -v -keystore "$env:USERPROFILE\kharcha-keys\kharcha-book-release.jks" -alias kharcha-book-release
```

> **CRITICAL:** Back up `kharcha-book-release.jks` and its passwords in at least **two** safe offline/encrypted locations. If you ever lose this keystore, you cannot issue in-place updates to `v2.1.0+` users.

---

## Step 2: Configure GitHub Repository Secrets

Encode the keystore to Base64 and copy it (never commit the output file!):

```powershell
[Convert]::ToBase64String([IO.File]::ReadAllBytes("$env:USERPROFILE\kharcha-keys\kharcha-book-release.jks")) | Set-Clipboard
```

Go to **GitHub → `patelmaan289-art/kharcha-book` → Settings → Secrets and variables → Actions → New repository secret**, and add these **4 secrets**:

1. `RELEASE_KEYSTORE_BASE64` — paste the Base64 string from your clipboard
2. `RELEASE_STORE_PASSWORD` — your keystore password
3. `RELEASE_KEY_ALIAS` — `kharcha-book-release`
4. `RELEASE_KEY_PASSWORD` — your key password

*(Optional)* Under **Variables** (public values only):
- `VITE_SUPABASE_URL`
- `VITE_SUPABASE_ANON_KEY` *(publishable/anon key only — NEVER `service_role`!)*
- `VITE_UPDATE_MANIFEST_URL`
- `VITE_ALLOWED_UPDATE_HOSTS`
- `VITE_UPDATE_MANIFEST_PUBLIC_KEY`

---

## Step 3: Commit, Push & Test on a Physical Device BEFORE Public Release

1. Review and commit the prepared `v2.1.0` signing/CI changes (do **not** commit any `.jks` or `.env`).
2. Push to `main` — GitHub Actions (`.github/workflows/build-apk.yml`) will:
   - Run all **13 automated tests** (`npm test`)
   - Refuse to build if any signing secret is missing (never silently falls back to an ephemeral debug key!)
   - Build **`Kharcha-Book-v2.1.0.apk`** signed with your permanent key + `apksigner verify --print-certs` + `Kharcha-Book-v2.1.0.apk.sha256`
   - Upload them as a **workflow artifact** (does **not** overwrite `v1.0.0`!)
3. Download the artifact and test on a **separate physical Android device**:
   - Export a JSON backup from the old app
   - Install `Kharcha-Book-v2.1.0.apk` cleanly
   - Import/restore the JSON backup and verify **every** transaction, goal (icon + contributions), budget, subscription (including custom recurring incomes), debt, and setting
   - Test CSV export (open in Excel/Sheets), PDF Preview/Open/Download/Share (confirm Savings matches Preview), calculator `%` (`1000 × 10%` = `100`), dark/light mode across Custom Categories and modals, and Android back button.

---

## Step 4: Publish Draft Release (Only After Physical-Device Testing Passes)

```powershell
git tag v2.1.0
git push origin v2.1.0
```

GitHub Actions creates a **draft** release `Kharcha Book v2.1.0` with `Kharcha-Book-v2.1.0.apk` and its `.sha256` checksum so you can review and click **Publish release** manually.

---

## Step 5: One-Time User Migration Instructions (Share With Existing Users)

> **Important one-time upgrade step (from old test builds to permanently signed v2.1.0):**
> 1. Open your current **Kharcha Book** app → **Settings → Backup & Restore → Export Backup**. Save the `.json` file safely (Files / Drive / WhatsApp).
> 2. Uninstall the old Kharcha Book APK.
> 3. Install the new **Kharcha Book v2.1.0** APK.
> 4. Open it → **Settings → Backup & Restore → Import Backup** → choose your saved `.json` file → select **Replace** or **Merge**.
> 5. All future updates after v2.1.0 will install directly on top without uninstalling!
