import test from "node:test";
import assert from "node:assert/strict";

import {
  STORAGE_KEY,
  LEGACY_STORAGE_KEY,
  CURRENT_SCHEMA_VERSION,
  isValidDateString,
  sanitizeCsvCell,
  buildCsvContent,
  calculateTotals,
  calculateBudgetProgress,
  validateAndSanitizeData,
  migrateDatabase,
  createSafeStorageService
} from "../src/services/dataService.js";
import {
  parseAndEvaluateAmount,
  evaluateSafeExpression,
  handleKeypadInput
} from "../src/services/calcService.js";
import { cleanBase64Data } from "../src/services/fileService.js";
import { jsPDF } from "jspdf";

function createMemoryStorage(initial = {}, { failQuota = false } = {}) {
  const map = new Map(Object.entries(initial));
  return {
    get length() {
      return map.size;
    },
    key(i) {
      return Array.from(map.keys())[i] ?? null;
    },
    getItem(k) {
      return map.has(k) ? map.get(k) : null;
    },
    setItem(k, v) {
      if (failQuota) {
        const err = new Error("Quota exceeded");
        err.name = "QuotaExceededError";
        throw err;
      }
      map.set(k, String(v));
    },
    removeItem(k) {
      map.delete(k);
    },
    keys() {
      return Array.from(map.keys());
    }
  };
}

// ---------------------------------------------------------------------------
// 1. DATA SAFETY & MIGRATION TESTS
// ---------------------------------------------------------------------------
test("preserves goal metadata and contribution history across restart/sanitize", () => {
  const input = {
    user: { name: "Maan", onboarded: true },
    goals: [
      {
        id: "g1",
        name: "Laptop",
        target: 80000,
        saved: 15000,
        category: "Tech",
        icon: "💻",
        targetDate: "2027-06-01",
        createdAt: "2026-09-01",
        contributions: [
          { id: "c1", amount: 10000, date: "2026-09-01", note: "Initial" },
          { id: "c2", amount: 5000, date: "2026-10-01", note: "Bonus" }
        ]
      }
    ]
  };

  const out = validateAndSanitizeData(input);
  assert.equal(out.schemaVersion, CURRENT_SCHEMA_VERSION);
  assert.equal(out.goals.length, 1);
  assert.equal(out.goals[0].category, "Tech");
  assert.equal(out.goals[0].icon, "💻");
  assert.equal(out.goals[0].targetDate, "2027-06-01");
  assert.equal(out.goals[0].createdAt, "2026-09-01");
  assert.equal(out.goals[0].contributions.length, 2);
  assert.equal(out.goals[0].contributions[1].amount, 5000);
});

test("keeps legitimate identical same-day transactions with distinct IDs", () => {
  const input = {
    transactions: [
      { id: "tx-1", type: "expense", amount: 20, category: "Food", date: "2026-12-25", time: "", description: "" },
      { id: "tx-2", type: "expense", amount: 20, category: "Food", date: "2026-12-25", time: "", description: "" }
    ]
  };
  const out = validateAndSanitizeData(input);
  assert.equal(out.transactions.length, 2);
  assert.deepEqual(
    out.transactions.map(t => t.id),
    ["tx-1", "tx-2"]
  );
});

test("preserves custom recurring income regardless of name/category", () => {
  const input = {
    recurring: [
      {
        id: "r1",
        type: "income",
        name: "House Rent Received",
        category: "Business",
        amount: 12000,
        frequency: "Monthly",
        startDate: "2026-09-01",
        nextDueDate: "2027-01-01"
      }
    ]
  };
  const out = validateAndSanitizeData(input);
  assert.equal(out.recurring[0].type, "income");
  assert.equal(out.recurring[0].name, "House Rent Received");
});

test("fresh install ignores legacy expence-manager-data-v1 and starts clean", () => {
  const legacyPayload = {
    user: { name: "Legacy User", onboarded: true },
    categories: ["Food", "Travel"],
    transactions: [
      { id: "old-1", type: "expense", amount: 250, category: "Food", date: "2026-08-15" }
    ]
  };
  const storage = createMemoryStorage({
    [LEGACY_STORAGE_KEY]: JSON.stringify(legacyPayload)
  });
  const service = createSafeStorageService(storage);
  const loaded = service.load();

  assert.equal(loaded, null);
  assert.equal(service.isLocked(), false);
  assert.equal(storage.getItem(STORAGE_KEY), null);
});

test("locks writes and preserves raw data when stored JSON is corrupt", () => {
  const corruptRaw = "{ broken json data ";
  const storage = createMemoryStorage({ [STORAGE_KEY]: corruptRaw });
  const service = createSafeStorageService(storage);

  const loaded = service.load();
  assert.equal(loaded, null);
  assert.equal(service.isLocked(), true);

  // Attempting to save empty state MUST be blocked!
  const saveRes = service.save({ transactions: [] });
  assert.equal(saveRes.ok, false);
  assert.equal(saveRes.error, "locked");
  assert.equal(storage.getItem(STORAGE_KEY), corruptRaw);

  // Raw backup copy exists
  const recoveryKey = service.getRecoveryInfo().recoveryKey;
  assert.ok(recoveryKey);
  assert.equal(storage.getItem(recoveryKey), corruptRaw);
});

test("reports quota error cleanly without crashing", () => {
  const storage = createMemoryStorage({}, { failQuota: true });
  const service = createSafeStorageService(storage);
  const res = service.save({ transactions: [] });
  assert.equal(res.ok, false);
  assert.equal(res.error, "quota");
});

test("rejects invalid backup roots and strips unsafe receipt URLs", () => {
  assert.throws(() => validateAndSanitizeData(null));
  assert.throws(() => validateAndSanitizeData([]));
  assert.throws(() => migrateDatabase("not-an-object"));

  const out = validateAndSanitizeData({
    transactions: [
      { id: "x1", type: "expense", amount: 100, date: "2026-12-20", receipt: "javascript:alert(1)" },
      { id: "x2", type: "expense", amount: -50, date: "2026-12-20" },
      { id: "x3", type: "expense", amount: "NaN", date: "2026-12-20" }
    ]
  });
  assert.equal(out.transactions.length, 1);
  assert.equal(out.transactions[0].receipt, "");
});

// ---------------------------------------------------------------------------
// 2. SECURITY & CSV INJECTION TESTS
// ---------------------------------------------------------------------------
test("neutralizes CSV formula injection while preserving numbers", () => {
  assert.equal(sanitizeCsvCell("=cmd|'/c calc'!A0"), "'=cmd|'/c calc'!A0");
  assert.equal(sanitizeCsvCell("+SUM(A1:A2)"), "'+SUM(A1:A2)");
  assert.equal(sanitizeCsvCell("-1+1"), "'-1+1");
  assert.equal(sanitizeCsvCell("@SUM(1)"), "'@SUM(1)");
  assert.equal(sanitizeCsvCell("\t=1"), "'\t=1");
  assert.equal(sanitizeCsvCell(1250.5), "1250.5");
  assert.equal(sanitizeCsvCell("Coffee"), "Coffee");

  const csv = buildCsvContent([
    {
      date: "2026-12-26",
      time: "10:00",
      type: "expense",
      amount: 150,
      category: "Food",
      method: "UPI",
      description: "=HYPERLINK(\"http://evil\")",
      notes: "ok",
      receipt: ""
    }
  ]);
  assert.ok(csv.startsWith("\uFEFF"));
  assert.ok(csv.includes("\"'=HYPERLINK("));
  assert.ok(csv.includes("\"150\""));
});

test("validates strict calendar dates", () => {
  assert.equal(isValidDateString("2026-12-26"), true);
  assert.equal(isValidDateString("2026-02-30"), false);
  assert.equal(isValidDateString("invalid"), false);
});

// ---------------------------------------------------------------------------
// 3. FINANCIAL & CALCULATOR TESTS
// ---------------------------------------------------------------------------
test("calculates totals and monthly budget progress accurately", () => {
  const tx = [
    { id: "1", type: "income", amount: 50000, date: "2026-12-01", category: "Salary" },
    { id: "2", type: "expense", amount: 1200, date: "2026-12-02", category: "Food" },
    { id: "3", type: "expense", amount: 800, date: "2026-12-05", category: "Food" },
    { id: "4", type: "expense", amount: 3000, date: "2026-11-28", category: "Food" }
  ];
  const totals = calculateTotals(tx);
  assert.deepEqual(totals, { income: 50000, expense: 5000, balance: 45000 });

  const budgets = calculateBudgetProgress(
    [{ id: "b1", category: "Food", amount: 4000 }],
    tx,
    "2026-12"
  );
  assert.equal(budgets[0].spent, 2000);
  assert.equal(budgets[0].remaining, 2000);
  assert.equal(budgets[0].percent, 50);
});

test("evaluates calculator expressions safely without eval", () => {
  assert.equal(evaluateSafeExpression("100 + 250 × 2"), 600);
  assert.equal(evaluateSafeExpression("(500 + 500) ÷ 4"), 250);
  assert.equal(evaluateSafeExpression("1000 × 10%"), 100);
  assert.throws(() => evaluateSafeExpression("100 / 0"));

  const bad = parseAndEvaluateAmount("alert(1)");
  assert.equal(bad.valid, false);
  assert.equal(handleKeypadInput("10 + 5", "backspace"), "10 +");
});

test("JSON backup export -> restore round-trip preserves all records and fields", () => {
  const original = {
    schemaVersion: CURRENT_SCHEMA_VERSION,
    user: { name: "Maan Patel", onboarded: true, createdAt: "2026-08-20" },
    categories: [
      { name: "Food", color: "#f97316", type: "expense" },
      { name: "Consulting", color: "#10b981", type: "income" }
    ],
    transactions: [
      { id: "t1", type: "income", amount: 25000, category: "Consulting", date: "2026-12-01", method: "Bank", description: "Project A", notes: "Paid" },
      { id: "t2", type: "expense", amount: 450, category: "Food", date: "2026-12-02", method: "UPI", description: "Dinner", notes: "" },
      { id: "t3", type: "expense", amount: 450, category: "Food", date: "2026-12-02", method: "UPI", description: "Dinner", notes: "" }
    ],
    budgets: [{ id: "b1", category: "Food", amount: 5000, month: "2026-12" }],
    goals: [
      {
        id: "g1",
        name: "Emergency Fund",
        target: 100000,
        saved: 20000,
        category: "Safety",
        icon: "🛡️",
        targetDate: "2027-12-31",
        createdAt: "2026-09-01",
        contributions: [{ id: "c1", amount: 20000, date: "2026-09-01", note: "Seed" }]
      }
    ],
    savings: 20000,
    debts: [{ id: "d1", person: "Alex", type: "lent", amount: 1500, dueDate: "2027-01-15", settled: false }],
    recurring: [{ id: "r1", type: "income", name: "Dividend", category: "Custom", amount: 1000, frequency: "Monthly", startDate: "2026-10-01", nextDueDate: "2027-01-01" }],
    settings: { dark: true, currency: "INR", appLock: false, lastBackup: "2026-12-26" }
  };

  const serialized = JSON.stringify(original);
  const restored = validateAndSanitizeData(JSON.parse(serialized));

  assert.equal(restored.transactions.length, 3);
  assert.equal(restored.goals[0].icon, "🛡️");
  assert.equal(restored.goals[0].contributions.length, 1);
  assert.equal(restored.recurring[0].type, "income");
  assert.equal(restored.debts[0].amount, 1500);
  assert.equal(restored.settings.dark, true);
  assert.deepEqual(calculateTotals(restored.transactions), { income: 25000, expense: 900, balance: 24100 });
});

test("restart after v1->v2 migration preserves all data and does not overwrite with empty state", () => {
  const storage = createMemoryStorage({
    [STORAGE_KEY]: JSON.stringify({
      user: { name: "Real User", onboarded: true },
      transactions: [{ id: "live-1", type: "expense", amount: 75, category: "Travel", date: "2026-12-20" }],
      goals: [{ id: "g1", name: "Trip", target: 10000, saved: 2500, icon: "✈️", contributions: [{ id: "c1", amount: 2500, date: "2026-12-01", note: "Save" }] }]
    })
  });

  // First launch migrates v1 -> v2
  const firstRun = createSafeStorageService(storage);
  const loaded1 = firstRun.load();
  assert.equal(loaded1.schemaVersion, CURRENT_SCHEMA_VERSION);
  assert.equal(loaded1.goals[0].icon, "✈️");

  // Second launch reads migrated v2 cleanly with zero loss
  const secondRun = createSafeStorageService(storage);
  const loaded2 = secondRun.load();
  assert.equal(loaded2.transactions.length, 1);
  assert.equal(loaded2.goals[0].contributions.length, 1);
  assert.equal(secondRun.isLocked(), false);
});

test("strips jsPDF data URI prefix including filename parameter before base64 decode", () => {
  const doc = new jsPDF();
  doc.text("Kharcha Book Report", 10, 10);
  const rawUri = doc.output("datauristring");
  assert.ok(rawUri.startsWith("data:application/pdf;filename=generated.pdf;base64,"));

  const cleaned = cleanBase64Data(rawUri);
  assert.ok(!cleaned.startsWith("data:"));
  assert.ok(!cleaned.includes(";"));

  const decoded = Buffer.from(cleaned, "base64");
  assert.equal(decoded.subarray(0, 5).toString("latin1"), "%PDF-");

  // Also handles simple data URIs, whitespace, and raw base64
  assert.equal(cleanBase64Data("data:application/pdf;base64, JVBE\nRi0= "), "JVBERi0=");
  assert.equal(cleanBase64Data("  JVBERi0=  "), "JVBERi0=");
});
