# Kharcha Book (`vault-expense`)

Offline-first personal expense manager built with **React + Vite + Capacitor (Android)**.  
All financial data stays locally on the device—no cloud backend, no accounts, and no tracking.

## Features

- **Transactions & Quick Entry:** Track income and expenses with payment methods, notes, receipt image attachments, filtering, search, and an integrated amount calculator.
- **Dashboard & Analytics:** Monthly income, expense, net balance, category breakdowns, and Recharts visualizations.
- **Budgets, Savings & Goals:** Category spending limits with overspending alerts, savings tracking, and target goals.
- **Debts / Khata & Subscriptions:** Track lent/borrowed records, recurring bills (strictly expense), and recurring income with due-date tracking.
- **Custom Categories:** Create and delete expense/income categories with custom tag colors and full light/dark theme contrast.
- **Reports & Statements (Offline PDF):**
  - Generate monthly PDF reports offline with `jsPDF` + `jspdf-autotable`.
  - **Preview Statement:** Responsive in-app statement preview with category breakdown, KPI summary, and scrollable ledger.
  - **Open PDF:** Opens in a new tab on web, or saves to app cache and opens the Android PDF chooser.
  - **Download / Save PDF:** Downloads via Blob on web; on Android saves to `Directory.Cache` and writes a permanent copy to `Directory.Documents` (retrying with a timestamped filename on scoped-storage collisions, and falling back to the native save/share dialog if `Documents` write is blocked).
  - **Share PDF:** Uses Web Share API (with download fallback) on web, and Capacitor `Share` with a `FileProvider` cache URI on Android.
- **Backup, Restore & CSV Export:**
  - **Export Backup (`.json`):** Versioned JSON backup with UTF-8 encoding (`Encoding.UTF8` on Android).
  - **Import Backup (`.json`):** Validated restore preview supporting safe **Merge** or **Replace** (with automatic safety snapshot). Uses `accept="*/*"` on native Android to prevent OEM pickers from greying out `.json` files, and reads via `file.text()` with UTF-8 `FileReader` / `ArrayBuffer` BOM-stripping fallbacks.
  - **Export CSV (`.csv`):** UTF-8 BOM-prefixed CSV export for Excel/Google Sheets compatibility.
- **Light & Dark Themes:** `color-scheme` and CSS semantic tokens on `:root` and `html.dark` for consistent contrast across web and Android WebView (including native pickers and calendar indicators).

## Local Development

```bash
npm install
npm run dev
```

Production web build and preview:

```bash
npm run build
npm run preview
```

## Capacitor Android Build & Sync

Web assets are built to `dist/` and synced to `android/app/src/main/assets/public/`.

```bash
# Build web bundle and sync into Android project
npm run cap:build

# Sync only (after dist/ is already built)
npm run cap:sync

# Open Android project in Android Studio
npm run cap:open
```

### Android CI (GitHub Actions)

Pushing to `main` (or running the workflow manually) triggers `.github/workflows/build-apk.yml`, which:
1. Runs `npm install` and `npm run cap:build` (Java 21, Node 22, Android SDK 36).
2. Compiles `android/app/build/outputs/apk/debug/app-debug.apk` via `./gradlew assembleDebug`.
3. Uploads `Kharcha-Book.apk` as a workflow artifact and publishes it to the GitHub Release on `main`.

## Storage & Permissions Behaviour

- **App Data:** Persisted locally via `localStorage` under `kharcha-book-data-v1`.
- **Android File Exports:** Written to `Directory.Cache` for `FileProvider`-backed sharing/viewing (`android/app/src/main/res/xml/file_paths.xml`) and copied to `Directory.Documents` via `@capacitor/filesystem` when allowed by Android storage rules.
- **Legacy Android Permissions:** `android/app/src/main/AndroidManifest.xml` declares `READ_EXTERNAL_STORAGE` (`maxSdkVersion="32"`) and `WRITE_EXTERNAL_STORAGE` (`maxSdkVersion="29"`) only for older Android versions, with no extra storage permission prompts on Android 13+.
