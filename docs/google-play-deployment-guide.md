# Google Play Store Deployment Guide — Kharcha Book (`com.vault.expense`)

## Why WhatsApp Shows "This file may be harmful"
- That popup comes from **WhatsApp** for **all** sideloaded `.apk` files, regardless of signing key or code cleanliness.
- Signing an APK properly **cannot** remove WhatsApp's warning or Android's unknown-source prompt.
- **Publishing through Google Play Store (`.aab` Android App Bundle)** is the official, trusted solution that removes sideloading warnings for users.

---

## 1. Current Verified Release Config
- **Package Name (`applicationId`):** `com.vault.expense`
- **Current Version:** `versionName "2.1.2"` (`versionCode 5`)
- **SDK Targets:** `minSdkVersion 24` (Android 7.0), `compileSdkVersion 36`, `targetSdkVersion 36` (meets Google Play's API 35+ target requirement)
- **Debug Config in Release:** Disabled (`webContentsDebuggingEnabled: false`, `allowMixedContent: false`, `androidScheme: "https"`)
- **Build Flavors:**
  - **`direct` (`app-direct-release.apk`):** For direct APK distribution; keeps `REQUEST_INSTALL_PACKAGES` for centralized APK updates.
  - **`play` (`app-play-release.aab`):** For Google Play Store; strips `REQUEST_INSTALL_PACKAGES` via `android/app/src/play/AndroidManifest.xml` (`tools:node="remove"`) so it complies with Google Play policy.
- **Permanent Signing Key:** Stored outside git at `C:\Users\Genius\kharcha-keys\kharcha-book-release.jks` (Cert SHA-256: `2920caca9d325f2854057327590ac5dc188a0d77705b65ff1382e8abda059d67`).
- **Production Dependencies:** `npm audit --omit=dev` → **0 vulnerabilities**.

---

## 2. Step-by-Step: Upload to Google Play Internal Testing

1. **Create a Google Play Developer Account** at https://play.google.com/console (one-time \$25 USD fee + identity verification).
2. **Create App:**
   - App name: **Kharcha Book**
   - Default language: English
   - App or game: **App**
   - Free or paid: **Free**
3. **Host Privacy Policy:** Publish [`docs/privacy-policy.md`](privacy-policy.md) at a public **HTTPS** URL (e.g., GitHub Pages or your website) and enter that URL under **App content → Privacy policy**.
4. **Enroll in Play App Signing** (recommended default):
   - Your `kharcha-book-release.jks` acts as your **upload key**. Google Play holds the final distribution signing key securely and signs APKs delivered to users.
   - Keep `C:\Users\Genius\kharcha-keys\` backed up in **two** offline/encrypted locations forever.
5. **Upload the AAB to Internal Testing:**
   - Go to **Testing → Internal testing → Create new release**.
   - Upload **`Kharcha-Book-v2.1.2-play.aab`** from the latest GitHub Actions artifact (`Kharcha-Book-v2.1.2-Release-Artifacts`).
   - Add release notes, save, and roll out **only to Internal testing** (do **not** publish to Production until testing passes).
   - Add your testers' Gmail addresses and share the **opt-in Google Play link** instead of sending raw APKs on WhatsApp!

---

## 3. Store Listing Assets Checklist

| Asset | Requirement | Status |
| --- | --- | --- |
| **App Icon** | `512 × 512 px` PNG (32-bit, max 1 MB, no alpha transparency issues) | **Ready:** `play-store/icon-512x512.png` |
| **Feature Graphic** | `1024 × 500 px` PNG or JPEG (no alpha) | Manual design needed |
| **Phone Screenshots** | 2–8 screenshots (`1080 × 1920` or 9:16, PNG/JPEG, <8 MB each): Dashboard, Add Expense + Calculator, Reports/PDF, Budgets & Goals, Custom Categories (dark mode) | Capture on device |
| **Short Description** | Max 80 chars (e.g. `Offline expense manager for daily budgets, goals, khata & PDF reports.`) | Ready to paste |
| **Full Description** | Max 4,000 chars describing offline-first tracking, calculator, PDF/CSV/JSON backup | Write in Console |

---

## 4. Google Play Console — Data Safety Form Answers (Based on Actual Code)

- **Does your app collect or share any of the required user data types?**
  - **If Supabase / Google Auth is NOT configured in the Play build:** **No** (all financial records stay strictly on-device in `localStorage`).
  - **If Supabase / Google Auth IS enabled in the Play build:** **Yes** — only:
    - **Personal info → Name** (Collected, Optional, Ephemeral: No, Shared: No, Purpose: Account management)
    - **Personal info → Email address** (Collected, Optional, Ephemeral: No, Shared: No, Purpose: Account management)
    - **Financial info:** **Not collected** (stored strictly locally on device)
    - **Photos and videos (receipt images):** **Not collected** (stored strictly locally on device)
- **Is all user data encrypted in transit?** **Yes** (HTTPS / TLS only; `androidScheme: "https"`, `allowMixedContent: false`).
- **Do you provide a way for users to request data deletion?** **Yes** (local reset inside app + email deletion request for optional online account).
- **Financial features declaration:** Declare as **Personal expense tracking / budgeting** (no loans, banking, crypto trading, or real-money transactions).
- **Target audience / Content rating:** Complete IARC questionnaire (expected **Everyone / PEGI 3**).
- **Ads declaration:** **No, my app does not contain ads.**

---

## 5. Ongoing Update Strategy
- Keep `applicationId = "com.vault.expense"` and **upload key** (`kharcha-book-release.jks`) unchanged forever.
- Bump `versionCode` (+1 each upload) and `versionName` before each release.
- Note: Users switching **from** a sideloaded direct APK **to** Google Play App Signing will need to export a JSON backup once (because Google Play re-signs with its Play App Signing key). After that, **all future updates come seamlessly from Google Play with zero warnings and zero data loss.**
