/**
 * Kharcha Book — Safe Data, Migration, Validation & CSV Engine
 *
 * Pure ES module with zero DOM/React dependencies so it can be unit-tested
 * directly with `node --test`.
 */

export const STORAGE_KEY = "kharcha-book-data-v1";
export const LEGACY_STORAGE_KEY = "expence-manager-data-v1";
export const CURRENT_SCHEMA_VERSION = 2;

export function isValidDateString(str) {
  if (typeof str !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(str)) return false;
  const [y, m, d] = str.split("-").map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  return (
    dt.getUTCFullYear() === y &&
    dt.getUTCMonth() === m - 1 &&
    dt.getUTCDate() === d
  );
}

export function sanitizeNumber(val, fallback = 0, min = 0, max = 1e12) {
  const num = Number(val);
  if (!Number.isFinite(num) || Number.isNaN(num) || num < min || num > max) return fallback;
  return num;
}

export function sanitizeString(str, fallback = "", maxLength = 250) {
  if (typeof str !== "string") return fallback;
  return str.trim().slice(0, maxLength);
}

function makeFallbackId() {
  return Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
}

function todayIso() {
  return new Date().toISOString().slice(0, 10);
}

/**
 * Neutralizes CSV formula injection (Excel / Google Sheets / LibreOffice)
 * while keeping real numeric values untouched.
 */
export function sanitizeCsvCell(value) {
  if (value === null || value === undefined) return "";
  if (typeof value === "number" && Number.isFinite(value)) {
    return String(value);
  }
  const str = String(value);
  if (/^[=+\-@\t\r]/.test(str)) {
    return "'" + str;
  }
  return str;
}

export function buildCsvContent(transactions = []) {
  const rows = [
    ["Date", "Time", "Type", "Amount", "Category", "Payment Method", "Description", "Notes", "Has Receipt"],
    ...(Array.isArray(transactions) ? transactions : []).map(x => [
      sanitizeCsvCell(x?.date || ""),
      sanitizeCsvCell(x?.time || ""),
      sanitizeCsvCell(x?.type || ""),
      sanitizeCsvCell(Number(x?.amount) || 0),
      sanitizeCsvCell(x?.category || ""),
      sanitizeCsvCell(x?.method || ""),
      sanitizeCsvCell(x?.description || ""),
      sanitizeCsvCell(x?.notes || ""),
      x?.receipt ? "Yes" : "No"
    ])
  ];
  const csvBody = rows
    .map(r => r.map(v => `"${String(v ?? "").replaceAll('"', '""')}"`).join(","))
    .join("\n");
  return "\uFEFF" + csvBody;
}

export function calculateTotals(transactions = []) {
  const list = Array.isArray(transactions) ? transactions : [];
  const income = list
    .filter(x => x && x.type === "income")
    .reduce((s, x) => s + (Number(x.amount) || 0), 0);
  const expense = list
    .filter(x => x && x.type === "expense")
    .reduce((s, x) => s + (Number(x.amount) || 0), 0);
  return { income, expense, balance: income - expense };
}

export function calculateBudgetProgress(budgets = [], transactions = [], monthStr = "") {
  const monthTx = (Array.isArray(transactions) ? transactions : []).filter(
    x => x && x.type === "expense" && (!monthStr || (x.date && x.date.startsWith(monthStr)))
  );
  return (Array.isArray(budgets) ? budgets : []).map(b => {
    const spent = monthTx
      .filter(x => x.category === b.category)
      .reduce((s, x) => s + (Number(x.amount) || 0), 0);
    const amount = Number(b.amount) || 0;
    const remaining = amount - spent;
    const percent = amount > 0 ? Math.round((spent / amount) * 100) : 0;
    return { ...b, spent, remaining, percent };
  });
}

/**
 * Validates and sanitizes a Kharcha Book database or backup JSON object.
 *
 * Key safety guarantees:
 * - Preserves extra fields (e.g., goal `icon`, `category`, `targetDate`, `createdAt`, `contributions`).
 * - Deduplicates transactions by `id` ONLY during live load / full restore so legitimate
 *   identical same-day entries (e.g. two ₹20 tea expenses) are never silently deleted.
 * - Preserves explicit `type: "income"` on custom recurring income items.
 */
export function validateAndSanitizeData(json, options = {}) {
  if (!json || typeof json !== "object" || Array.isArray(json)) {
    throw new Error("Invalid data: root must be a JSON object");
  }

  const {
    defaultExpenseCats = [],
    defaultIncomeCats = [],
    currencies = [{ code: "INR" }],
    appVersion = "2.0.0",
    uidFn = makeFallbackId,
    todayFn = todayIso,
    calcNextDueDate = start => start,
    dedupeBySignature = false
  } = options;

  const fallbackDate = todayFn();

  // User profile (preserve extra metadata fields)
  const rawUser = json.user && typeof json.user === "object" ? json.user : {};
  const user = {
    ...rawUser,
    name: sanitizeString(rawUser.name, "Administrator", 50),
    role: sanitizeString(rawUser.role, "Administrator", 40),
    onboarded: Boolean(rawUser.onboarded ?? true),
    createdAt: isValidDateString(rawUser.createdAt) ? rawUser.createdAt : fallbackDate
  };

  // Categories
  let categories = Array.isArray(json.categories)
    ? json.categories
    : [...defaultExpenseCats, ...defaultIncomeCats];
  categories = categories
    .filter(c => c && (typeof c === "string" || typeof c === "object"))
    .map(c => {
      if (typeof c === "string") {
        return { name: sanitizeString(c, "Other", 40), color: "#6b7280", type: "expense" };
      }
      return {
        ...c,
        name: sanitizeString(c.name, "Other", 40),
        color: sanitizeString(c.color, "#6b7280", 20),
        type: c.type === "income" ? "income" : "expense"
      };
    });

  // Transactions
  const rawTx = Array.isArray(json.transactions) ? json.transactions : [];
  const transactions = [];
  const seenIds = new Set();
  const seenSignatures = new Set();

  for (const t of rawTx) {
    if (!t || typeof t !== "object") continue;
    const amount = sanitizeNumber(t.amount, 0, 0.01, 1e12);
    if (amount <= 0) continue;

    const date = isValidDateString(t.date) ? t.date : fallbackDate;
    const type = t.type === "income" ? "income" : "expense";
    const category = sanitizeString(t.category, type === "expense" ? "Other" : "Salary", 40);
    const description = sanitizeString(t.description, "", 200);
    const notes = sanitizeString(t.notes, "", 500);
    const method = sanitizeString(t.method || t.paymentMethod, "Cash", 30);
    const time = sanitizeString(t.time, "", 10);
    const receipt = typeof t.receipt === "string" && t.receipt.startsWith("data:image/") ? t.receipt : "";

    let id = sanitizeString(t.id, uidFn(), 50);
    if (seenIds.has(id)) {
      id = uidFn();
    }
    seenIds.add(id);

    if (dedupeBySignature) {
      const sig = `${date}_${time}_${amount}_${type}_${category}_${description}`;
      if (seenSignatures.has(sig)) continue;
      seenSignatures.add(sig);
    }

    transactions.push({
      ...t,
      id,
      type,
      amount,
      category,
      date,
      time,
      method,
      description,
      notes,
      receipt,
      recurring: Boolean(t.recurring)
    });
  }

  // Budgets (preserve extra fields)
  const rawBudgets = Array.isArray(json.budgets) ? json.budgets : [];
  const budgets = rawBudgets
    .filter(b => b && typeof b === "object" && sanitizeNumber(b.amount, 0, 1) > 0)
    .map(b => ({
      ...b,
      id: sanitizeString(b.id, uidFn(), 50),
      category: sanitizeString(b.category, "Food", 40),
      amount: sanitizeNumber(b.amount, 1000, 1),
      month: sanitizeString(b.month, fallbackDate.slice(0, 7), 10)
    }));

  // Goals (PRESERVE icon, category, targetDate, createdAt, contributions!)
  const rawGoals = Array.isArray(json.goals) ? json.goals : [];
  const goals = rawGoals
    .filter(g => g && typeof g === "object" && sanitizeNumber(g.target, 0, 1) > 0)
    .map(g => {
      const contributions = Array.isArray(g.contributions)
        ? g.contributions
            .filter(c => c && typeof c === "object" && sanitizeNumber(c.amount, 0, 0.01) > 0)
            .map(c => ({
              ...c,
              id: sanitizeString(c.id, uidFn(), 50),
              amount: sanitizeNumber(c.amount, 0, 0.01),
              date: isValidDateString(c.date) ? c.date : fallbackDate,
              note: sanitizeString(c.note, "", 200)
            }))
        : [];
      return {
        ...g,
        id: sanitizeString(g.id, uidFn(), 50),
        name: sanitizeString(g.name, "Savings Goal", 50),
        target: sanitizeNumber(g.target, 10000, 1),
        saved: sanitizeNumber(g.saved, 0, 0),
        category: sanitizeString(g.category, "General", 40),
        icon: sanitizeString(g.icon, "🎯", 16),
        targetDate: isValidDateString(g.targetDate) ? g.targetDate : "",
        createdAt: isValidDateString(g.createdAt) ? g.createdAt : fallbackDate,
        contributions
      };
    });

  const savings = sanitizeNumber(json.savings, 0, 0);

  // Debts (preserve extra fields)
  const rawDebts = Array.isArray(json.debts) ? json.debts : [];
  const debts = rawDebts
    .filter(d => d && typeof d === "object" && sanitizeNumber(d.amount, 0, 0.01) > 0)
    .map(d => ({
      ...d,
      id: sanitizeString(d.id, uidFn(), 50),
      person: sanitizeString(d.person, "Friend", 50),
      type: d.type === "borrowed" ? "borrowed" : "lent",
      amount: sanitizeNumber(d.amount, 0, 0.01),
      dueDate: isValidDateString(d.dueDate) ? d.dueDate : fallbackDate,
      notes: sanitizeString(d.notes, "", 200),
      settled: Boolean(d.settled),
      createdAt: isValidDateString(d.createdAt) ? d.createdAt : fallbackDate
    }));

  // Recurring subscriptions & income (PRESERVE explicit type: "income"!)
  const rawRecurring = Array.isArray(json.recurring) ? json.recurring : [];
  const recurring = rawRecurring
    .filter(r => r && typeof r === "object" && sanitizeNumber(r.amount, 0, 0.01) > 0)
    .map(r => {
      const finalType = r.type === "income" ? "income" : "expense";
      const freq = sanitizeString(r.frequency, "Monthly", 20);
      const start = isValidDateString(r.startDate) ? r.startDate : fallbackDate;
      const next = isValidDateString(r.nextDueDate) ? r.nextDueDate : calcNextDueDate(start, freq);

      return {
        ...r,
        id: sanitizeString(r.id, uidFn(), 50),
        type: finalType,
        name: sanitizeString(r.name, finalType === "expense" ? "Subscription" : "Income Source", 50),
        amount: sanitizeNumber(r.amount, 0, 0.01),
        category: sanitizeString(r.category, finalType === "expense" ? "Entertainment" : "Salary", 40),
        method: sanitizeString(r.method, "UPI", 30),
        frequency: freq,
        startDate: start,
        nextDueDate: next,
        active: r.active !== false,
        recurring: true
      };
    });

  // Settings (preserve extra preference keys)
  const rawSettings = json.settings && typeof json.settings === "object" ? json.settings : {};
  const settings = {
    ...rawSettings,
    dark: Boolean(rawSettings.dark),
    currency: currencies.some(c => c.code === rawSettings.currency) ? rawSettings.currency : "INR",
    appLock: Boolean(rawSettings.appLock),
    lastBackup: rawSettings.lastBackup ? String(rawSettings.lastBackup).slice(0, 30) : null
  };

  return {
    schemaVersion: CURRENT_SCHEMA_VERSION,
    user,
    transactions,
    categories,
    budgets,
    goals,
    savings,
    debts,
    recurring,
    settings,
    appVersion: json.appVersion || appVersion,
    exportedAt: json.exportedAt || null
  };
}

/**
 * Non-destructive version-controlled database migration.
 * Upgrades legacy v0/v1 data to CURRENT_SCHEMA_VERSION and verifies record integrity.
 */
export function migrateDatabase(rawJson, options = {}) {
  if (!rawJson || typeof rawJson !== "object" || Array.isArray(rawJson)) {
    throw new Error("Cannot migrate: invalid database root object");
  }

  const fromVersion = Number.isInteger(rawJson.schemaVersion) ? rawJson.schemaVersion : 1;
  const migrated = validateAndSanitizeData(rawJson, {
    ...options,
    dedupeBySignature: false
  });

  // Integrity check: ensure valid input transaction count matches migrated count
  const validInputTxCount = Array.isArray(rawJson.transactions)
    ? rawJson.transactions.filter(t => t && typeof t === "object" && sanitizeNumber(t.amount, 0, 0.01, 1e12) > 0).length
    : 0;
  if (migrated.transactions.length !== validInputTxCount) {
    throw new Error(
      `Migration integrity check failed: expected ${validInputTxCount} transactions, got ${migrated.transactions.length}`
    );
  }

  return {
    data: migrated,
    fromVersion,
    toVersion: CURRENT_SCHEMA_VERSION,
    migrated: fromVersion < CURRENT_SCHEMA_VERSION
  };
}

/**
 * Creates a safe storage service wrapper around a Web Storage object (`localStorage`).
 * Protects existing data from being overwritten if JSON parsing or migration fails.
 */
export function createSafeStorageService(storage, options = {}) {
  let writeLocked = false;
  let lastLoadError = null;
  let lastRecoveryKey = null;

  function safeSetItem(key, value) {
    try {
      storage.setItem(key, value);
      return { ok: true };
    } catch (e) {
      const isQuota = Boolean(e && (e.name === "QuotaExceededError" || e.code === 22 || e.code === 1014));
      return { ok: false, error: isQuota ? "quota" : "write_error", cause: e };
    }
  }

  function pruneSnapshots(prefix, maxKeep = 2) {
    try {
      const keys = [];
      for (let i = 0; i < storage.length; i++) {
        const k = storage.key(i);
        if (k && k.startsWith(prefix)) keys.push(k);
      }
      keys.sort();
      while (keys.length > maxKeep) {
        storage.removeItem(keys.shift());
      }
    } catch {}
  }

  return {
    isLocked() {
      return writeLocked;
    },
    getRecoveryInfo() {
      return { locked: writeLocked, error: lastLoadError, recoveryKey: lastRecoveryKey };
    },
    load() {
      try {
        const primaryRaw = storage.getItem(STORAGE_KEY);
        const legacyRaw = primaryRaw ? null : storage.getItem(LEGACY_STORAGE_KEY);
        const raw = primaryRaw || legacyRaw;
        if (!raw) {
          writeLocked = false;
          lastLoadError = null;
          return null;
        }

        const parsed = JSON.parse(raw);
        const { data, fromVersion, migrated } = migrateDatabase(parsed, options);

        if (migrated || Boolean(legacyRaw)) {
          // Always preserve raw pre-migration snapshot before persisting upgraded schema
          const snapKey = `kharcha-book-pre-migration-v${fromVersion}-${Date.now()}`;
          safeSetItem(snapKey, raw);
          pruneSnapshots("kharcha-book-pre-migration-", 2);
          safeSetItem(STORAGE_KEY, JSON.stringify(data));
        }

        writeLocked = false;
        lastLoadError = null;
        return data;
      } catch (err) {
        // Lock writes so empty fallback state can NEVER overwrite the user's real data!
        writeLocked = true;
        lastLoadError = err?.message || "Stored data could not be read safely.";
        try {
          const raw = storage.getItem(STORAGE_KEY) || storage.getItem(LEGACY_STORAGE_KEY);
          if (raw) {
            const recoveryKey = `kharcha-book-recovery-raw-${Date.now()}`;
            const saved = safeSetItem(recoveryKey, raw);
            if (saved.ok) {
              lastRecoveryKey = recoveryKey;
              pruneSnapshots("kharcha-book-recovery-raw-", 2);
            }
          }
        } catch {}
        return null;
      }
    },
    save(data, { forceUnlock = false } = {}) {
      if (!data || typeof data !== "object") return { ok: false, error: "invalid_data" };
      if (writeLocked && !forceUnlock) {
        return { ok: false, error: "locked" };
      }
      if (forceUnlock) {
        writeLocked = false;
        lastLoadError = null;
      }
      return safeSetItem(STORAGE_KEY, JSON.stringify({ ...data, schemaVersion: CURRENT_SCHEMA_VERSION }));
    },
    createSafetyBackup(data) {
      if (!data || typeof data !== "object") return false;
      const safetyKey = `kharcha-book-safety-${Date.now()}`;
      const res = safeSetItem(safetyKey, JSON.stringify(data));
      if (res.ok) {
        pruneSnapshots("kharcha-book-safety-", 2);
      }
      return res.ok;
    },
    clear() {
      writeLocked = false;
      lastLoadError = null;
      lastRecoveryKey = null;
      try {
        storage.removeItem(STORAGE_KEY);
        storage.removeItem(LEGACY_STORAGE_KEY);
      } catch {}
    }
  };
}
