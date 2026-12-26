# Privacy Policy — Kharcha Book

**Effective Date:** December 26, 2026  
**Application:** Kharcha Book (`com.vault.expense`)  
**Developer Contact:** `patelmaan289@gmail.com`

---

## 1. Overview
Kharcha Book is an **offline-first personal expense manager**. Your financial records stay on your device. We do **not** sell your data, run advertising trackers, or automatically upload your transactions to any cloud server.

## 2. Information Stored Locally on Your Device
All financial data you enter is stored exclusively inside your device's local app storage (`localStorage`):
- Income and expense transactions (amounts, categories, dates, times, payment methods, descriptions, notes)
- Receipt/bill images you choose to attach
- Monthly budgets, savings goals, contribution history, debts/khata records, and recurring subscriptions/income
- App preferences (display name, currency, dark/light theme, last backup date)

When you export a **JSON backup**, **CSV spreadsheet**, or **PDF report**, the file is generated 100% locally on your device and saved to your `Downloads/Kharcha Book` folder or shared through an app you explicitly choose.

## 3. Online Accounts & Cloud Sync
Kharcha Book is **100% offline**. It does **not** require registration, login, or an online account, and it does **not** upload financial transactions to any cloud server.

## 4. Permissions Used (Google Play Build)
- `INTERNET`: Used only if an update check endpoint is configured. All expense tracking, reports, PDF, CSV, and JSON backups work offline.
- `READ_EXTERNAL_STORAGE` (Android 12 and lower only, `maxSdkVersion="32"`): Compatibility for older Android file saving.
- `WRITE_EXTERNAL_STORAGE` (Android 9 and lower only, `maxSdkVersion="29"`): Saving exported files to Downloads on legacy Android versions.

## 5. Third-Party Services
No advertising SDKs, analytics SDKs, crash-reporting trackers, or third-party cloud accounts are active in the app.

## 6. Data Retention & Deletion
- **Local data:** Delete individual items anytime, use **Settings → Danger Zone → Reset Application**, clear app storage, or uninstall the app.
- **Exported files:** Manage or delete directly in your device's **Downloads/Kharcha Book** folder.

## 7. Children's Privacy
Kharcha Book is not directed at children under 13 and does not knowingly collect personal information from children.

## 8. Changes to This Policy
Updates to this policy will be published at the same public HTTPS URL where this policy is hosted with an updated effective date.
