import React, { useEffect, useMemo, useState, useRef } from "react";
import { createRoot } from "react-dom/client";
import * as Icons from "lucide-react";
import {
  PieChart,
  Pie,
  Cell,
  Tooltip,
  ResponsiveContainer,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Legend
} from "recharts";
import { Capacitor } from "@capacitor/core";
import { App as CapApp } from "@capacitor/app";
import { StatusBar, Style } from "@capacitor/status-bar";
import { Share } from "@capacitor/share";
import { Filesystem, Directory, Encoding } from "@capacitor/filesystem";
import jsPDF from "jspdf";
import autoTable, { applyPlugin } from "jspdf-autotable";
import {
  savePDFFile,
  sharePDFFile,
  openPDFFile,
  exportAndSaveFile,
  readTextFile,
  createPDFBlobFromBase64,
  downloadWebBlob
} from "./services/fileService";
import { evaluateSafeExpression, parseAndEvaluateAmount, hasMathOperators, handleKeypadInput } from "./services/calcService";
import { authService } from "./services/authService";
import { updateService } from "./services/updateService";
import AuthSection from "./components/AuthSection";
import { UpdateSection, UpdateModal } from "./components/UpdateSection";
import "./styles.css";

// Register autoTable plugin on jsPDF instance/prototype
try {
  if (typeof applyPlugin === "function") {
    applyPlugin(jsPDF);
  }
} catch (e) {
  console.warn("jsPDF applyPlugin registration warning:", e);
}

const APP_NAME = "Kharcha Book";
const APP_VERSION = "2.0.0";
const STORAGE_KEY = "kharcha-book-data-v1";

const DEFAULT_EXPENSE_CATS = [
  { name: "Food", color: "#f97316", type: "expense" },
  { name: "Travel", color: "#06b6d4", type: "expense" },
  { name: "Shopping", color: "#ec4899", type: "expense" },
  { name: "Bills", color: "#eab308", type: "expense" },
  { name: "Education", color: "#8b5cf6", type: "expense" },
  { name: "Entertainment", color: "#a855f7", type: "expense" },
  { name: "Health", color: "#ef4444", type: "expense" },
  { name: "Fuel", color: "#f59e0b", type: "expense" },
  { name: "Rent", color: "#3b82f6", type: "expense" },
  { name: "Groceries", color: "#10b981", type: "expense" },
  { name: "Recharge", color: "#14b8a6", type: "expense" },
  { name: "Other", color: "#6b7280", type: "expense" }
];

const DEFAULT_INCOME_CATS = [
  { name: "Salary", color: "#10b981", type: "income" },
  { name: "Freelance", color: "#06b6d4", type: "income" },
  { name: "Business", color: "#3b82f6", type: "income" },
  { name: "Pocket Money", color: "#f59e0b", type: "income" },
  { name: "Investment", color: "#8b5cf6", type: "income" },
  { name: "Gift", color: "#ec4899", type: "income" },
  { name: "Other", color: "#6b7280", type: "income" }
];

const CURRENCIES = [
  { code: "INR", symbol: "₹", pdfSymbol: "Rs.", name: "Indian Rupee (₹)", locale: "en-IN" },
  { code: "USD", symbol: "$", pdfSymbol: "$", name: "US Dollar ($)", locale: "en-US" },
  { code: "EUR", symbol: "€", pdfSymbol: "EUR", name: "Euro (€)", locale: "de-DE" },
  { code: "GBP", symbol: "£", pdfSymbol: "GBP", name: "British Pound (£)", locale: "en-GB" },
  { code: "AED", symbol: "AED", pdfSymbol: "AED", name: "UAE Dirham (AED)", locale: "ar-AE" },
  { code: "JPY", symbol: "¥", pdfSymbol: "JPY", name: "Japanese Yen (¥)", locale: "ja-JP" },
  { code: "CAD", symbol: "CA$", pdfSymbol: "CA$", name: "Canadian Dollar (CA$)", locale: "en-CA" },
  { code: "AUD", symbol: "A$", pdfSymbol: "A$", name: "Australian Dollar (A$)", locale: "en-AU" }
];

const methods = ["Cash", "UPI", "Credit Card", "Debit Card", "Bank Transfer", "Net Banking", "Other"];
const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
const today = () => new Date().toISOString().slice(0, 10);

function formatCurrency(n, currencyCode = "INR") {
  const cur = CURRENCIES.find(c => c.code === currencyCode) || CURRENCIES[0];
  const val = Number(n) || 0;
  const hasDecimals = val % 1 !== 0;
  try {
    return new Intl.NumberFormat(cur.locale, {
      style: "currency",
      currency: cur.code,
      minimumFractionDigits: hasDecimals ? 2 : 0,
      maximumFractionDigits: 2
    }).format(val);
  } catch {
    return `${cur.symbol} ${val.toLocaleString(undefined, { minimumFractionDigits: hasDecimals ? 2 : 0, maximumFractionDigits: 2 })}`;
  }
}

function pdfMoney(n, currencyCode = "INR") {
  const cur = CURRENCIES.find(c => c.code === currencyCode) || CURRENCIES[0];
  const val = Number(n) || 0;
  const hasDecimals = val % 1 !== 0;
  return `${cur.pdfSymbol} ${val.toLocaleString("en-IN", { minimumFractionDigits: hasDecimals ? 2 : 0, maximumFractionDigits: 2 })}`;
}

function getInitials(name) {
  if (!name || typeof name !== "string") return "KB";
  const parts = name.trim().split(" ").filter(Boolean);
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
}

function getMonthYearLabel(monthStr) {
  try {
    const [y, m] = (monthStr || "").split("-");
    const date = new Date(Number(y), Number(m) - 1, 1);
    return date.toLocaleDateString("en-US", { month: "long", year: "numeric" });
  } catch {
    return monthStr || "";
  }
}

function getPDFFilename(monthStr) {
  try {
    const [y, m] = (monthStr || "").split("-");
    const date = new Date(Number(y), Number(m) - 1, 1);
    const monthName = date.toLocaleDateString("en-US", { month: "long" });
    return `Kharcha-Book-${monthName}-${y}-Report.pdf`;
  } catch {
    return `Kharcha-Book-Report-${monthStr || "all"}.pdf`;
  }
}

function applyAutoTable(doc, options) {
  try {
    if (typeof doc.autoTable === "function") {
      doc.autoTable(options);
    } else if (typeof autoTable === "function") {
      autoTable(doc, options);
    } else if (autoTable && typeof autoTable.default === "function") {
      autoTable.default(doc, options);
    }
  } catch (err) {
    console.error("applyAutoTable error:", err);
  }
}

function calculateNextDueDate(startDate, frequency) {
  try {
    const base = new Date(startDate || today());
    if (isNaN(base.getTime())) return today();
    const next = new Date(base);
    const freq = (frequency || "Monthly").toLowerCase();

    if (freq === "daily") {
      next.setDate(next.getDate() + 1);
    } else if (freq === "weekly") {
      next.setDate(next.getDate() + 7);
    } else if (freq === "yearly") {
      next.setFullYear(next.getFullYear() + 1);
    } else {
      // Monthly
      next.setMonth(next.getMonth() + 1);
    }
    return next.toISOString().slice(0, 10);
  } catch {
    return today();
  }
}

function advanceNextDueDate(currentDueDate, frequency) {
  try {
    const base = new Date(currentDueDate || today());
    if (isNaN(base.getTime())) return today();
    const next = new Date(base);
    const freq = (frequency || "Monthly").toLowerCase();

    if (freq === "daily") {
      next.setDate(next.getDate() + 1);
    } else if (freq === "weekly") {
      next.setDate(next.getDate() + 7);
    } else if (freq === "yearly") {
      next.setFullYear(next.getFullYear() + 1);
    } else {
      next.setMonth(next.getMonth() + 1);
    }
    return next.toISOString().slice(0, 10);
  } catch {
    return today();
  }
}

function formatShortDate(dateStr) {
  if (!dateStr) return "-";
  try {
    const [y, m, d] = dateStr.split("-");
    const date = new Date(Number(y), Number(m) - 1, Number(d));
    return date.toLocaleDateString("en-US", { day: "numeric", month: "short", year: "numeric" });
  } catch {
    return dateStr;
  }
}

function downloadBlob(blob, filename) {
  try {
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  } catch (err) {
    console.error("Download failed:", err);
  }
}

// ----------------------------------------------------
// DATA SANITIZATION & INTEGRITY HELPERS
// ----------------------------------------------------
function isValidDateString(str) {
  if (typeof str !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(str)) return false;
  const d = new Date(str);
  return !isNaN(d.getTime());
}

function sanitizeNumber(val, fallback = 0, min = 0, max = 1e12) {
  const num = Number(val);
  if (!isFinite(num) || isNaN(num) || num < min || num > max) return fallback;
  return num;
}

function sanitizeString(str, fallback = "", maxLength = 250) {
  if (typeof str !== "string") return fallback;
  return str.trim().slice(0, maxLength);
}

function getTxSignature(t) {
  if (!t) return "";
  return `${t.date || ""}_${t.time || ""}_${Number(t.amount) || 0}_${t.type || ""}_${t.category || ""}_${(t.description || "").trim()}`;
}

function validateAndSanitizeBackup(json) {
  if (!json || typeof json !== "object" || Array.isArray(json)) {
    throw new Error("Invalid backup: root must be a JSON object");
  }

  // Sanitize user profile
  const rawUser = json.user || {};
  const user = {
    name: sanitizeString(rawUser.name, "Administrator", 50),
    role: "Administrator",
    onboarded: Boolean(rawUser.onboarded ?? true),
    createdAt: isValidDateString(rawUser.createdAt) ? rawUser.createdAt : today()
  };

  // Sanitize categories
  let categories = Array.isArray(json.categories) ? json.categories : [...DEFAULT_EXPENSE_CATS, ...DEFAULT_INCOME_CATS];
  categories = categories.map(c => {
    if (typeof c === "string") {
      return { name: sanitizeString(c, "Other", 40), color: "#6b7280", type: "expense" };
    }
    return {
      name: sanitizeString(c.name, "Other", 40),
      color: sanitizeString(c.color, "#6b7280", 20),
      type: c.type === "income" ? "income" : "expense"
    };
  });

  // Sanitize transactions & remove internal duplicates within the backup itself
  const rawTx = Array.isArray(json.transactions) ? json.transactions : [];
  const transactions = [];
  const seenSignatures = new Set();
  const seenIds = new Set();

  for (const t of rawTx) {
    if (!t || typeof t !== "object") continue;
    const amount = sanitizeNumber(t.amount, 0, 0.01, 1e12);
    if (amount <= 0) continue;

    const date = isValidDateString(t.date) ? t.date : today();
    const type = t.type === "income" ? "income" : "expense";
    const category = sanitizeString(t.category, type === "expense" ? "Other" : "Salary", 40);
    const description = sanitizeString(t.description, "", 200);
    const notes = sanitizeString(t.notes, "", 500);
    const method = sanitizeString(t.method || t.paymentMethod, "Cash", 30);
    const time = sanitizeString(t.time, "", 10);
    const receipt = typeof t.receipt === "string" && t.receipt.startsWith("data:image/") ? t.receipt : "";

    let id = sanitizeString(t.id, uid(), 50);
    if (seenIds.has(id)) {
      id = uid();
    }
    seenIds.add(id);

    const sig = `${date}_${time}_${amount}_${type}_${category}_${description}`;
    if (!seenSignatures.has(sig)) {
      seenSignatures.add(sig);
      transactions.push({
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
  }

  // Sanitize budgets
  const rawBudgets = Array.isArray(json.budgets) ? json.budgets : [];
  const budgets = rawBudgets
    .filter(b => b && typeof b === "object" && sanitizeNumber(b.amount, 0, 1) > 0)
    .map(b => ({
      id: sanitizeString(b.id, uid(), 50),
      category: sanitizeString(b.category, "Food", 40),
      amount: sanitizeNumber(b.amount, 1000, 1),
      month: sanitizeString(b.month, today().slice(0, 7), 10)
    }));

  // Sanitize goals
  const rawGoals = Array.isArray(json.goals) ? json.goals : [];
  const goals = rawGoals
    .filter(g => g && typeof g === "object" && sanitizeNumber(g.target, 0, 1) > 0)
    .map(g => ({
      id: sanitizeString(g.id, uid(), 50),
      name: sanitizeString(g.name, "Savings Goal", 50),
      target: sanitizeNumber(g.target, 10000, 1),
      saved: sanitizeNumber(g.saved, 0, 0)
    }));

  // Sanitize savings (strict non-negative number)
  const savings = sanitizeNumber(json.savings, 0, 0);

  // Sanitize debts
  const rawDebts = Array.isArray(json.debts) ? json.debts : [];
  const debts = rawDebts
    .filter(d => d && typeof d === "object" && sanitizeNumber(d.amount, 0, 0.01) > 0)
    .map(d => ({
      id: sanitizeString(d.id, uid(), 50),
      person: sanitizeString(d.person, "Friend", 50),
      type: d.type === "borrowed" ? "borrowed" : "lent",
      amount: sanitizeNumber(d.amount, 0, 0.01),
      dueDate: isValidDateString(d.dueDate) ? d.dueDate : today(),
      notes: sanitizeString(d.notes, "", 200),
      settled: Boolean(d.settled),
      createdAt: isValidDateString(d.createdAt) ? d.createdAt : today()
    }));

  // Sanitize recurring subscriptions
  const rawRecurring = Array.isArray(json.recurring) ? json.recurring : [];
  const recurring = rawRecurring
    .filter(r => r && typeof r === "object" && sanitizeNumber(r.amount, 0, 0.01) > 0)
    .map(r => {
      const isExplicitIncome = r.type === "income" && (
        (r.name && /salary|freelance|allowance|dividend|interest|stipend/i.test(r.name)) ||
        (r.category && /salary|income|investment/i.test(r.category))
      );
      const finalType = isExplicitIncome ? "income" : "expense";
      const freq = sanitizeString(r.frequency, "Monthly", 20);
      const start = isValidDateString(r.startDate) ? r.startDate : today();
      const next = isValidDateString(r.nextDueDate) ? r.nextDueDate : calculateNextDueDate(start, freq);

      return {
        id: sanitizeString(r.id, uid(), 50),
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

  // Sanitize settings
  const rawSettings = json.settings || {};
  const settings = {
    dark: Boolean(rawSettings.dark),
    currency: CURRENCIES.some(c => c.code === rawSettings.currency) ? rawSettings.currency : "INR",
    appLock: Boolean(rawSettings.appLock),
    lastBackup: rawSettings.lastBackup ? String(rawSettings.lastBackup).slice(0, 30) : null
  };

  return {
    user,
    transactions,
    categories,
    budgets,
    goals,
    savings,
    debts,
    recurring,
    settings,
    appVersion: json.appVersion || APP_VERSION,
    exportedAt: json.exportedAt || null
  };
}

// ----------------------------------------------------
// STORAGE SERVICE & ABSTRACTION
// ----------------------------------------------------
const storageService = {
  load() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY) || localStorage.getItem("expence-manager-data-v1");
      if (!raw) return null;
      const parsed = JSON.parse(raw);
      if (!parsed || typeof parsed !== "object") return null;
      return validateAndSanitizeBackup(parsed);
    } catch {
      return null;
    }
  },
  save(data) {
    if (!data || typeof data !== "object") return;
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(data));
    } catch (e) {
      if (e && (e.name === "QuotaExceededError" || e.code === 22 || e.code === 1014)) {
        console.warn("Storage quota limit reached.");
      }
    }
  },
  createSafetyBackup(data) {
    if (!data || typeof data !== "object") return false;
    try {
      const safetyKey = `kharcha-book-safety-${Date.now()}`;
      localStorage.setItem(safetyKey, JSON.stringify(data));
      // Keep at most 2 safety backups to prevent quota overflow
      const keys = Object.keys(localStorage).filter(k => k.startsWith("kharcha-book-safety-")).sort();
      while (keys.length > 2) {
        localStorage.removeItem(keys.shift());
      }
      return true;
    } catch {
      return false;
    }
  },
  clear() {
    try {
      localStorage.removeItem(STORAGE_KEY);
      localStorage.removeItem("expence-manager-data-v1");
    } catch {}
  }
};

// Image compressor for lightweight receipt storage
function compressImage(file, maxWidth = 900, maxHeight = 900, quality = 0.7) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.readAsDataURL(file);
    reader.onload = event => {
      const img = new Image();
      img.src = event.target.result;
      img.onload = () => {
        let width = img.width;
        let height = img.height;
        if (width > maxWidth || height > maxHeight) {
          if (width > height) {
            height = Math.round((height * maxWidth) / width);
            width = maxWidth;
          } else {
            width = Math.round((width * maxHeight) / height);
            height = maxHeight;
          }
        }
        const canvas = document.createElement("canvas");
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext("2d");
        ctx.drawImage(img, 0, 0, width, height);
        resolve(canvas.toDataURL("image/jpeg", quality));
      };
      img.onerror = err => reject(err);
    };
    reader.onerror = err => reject(err);
  });
}

// Cached logo base64 loader with timeout safety
let cachedLogoDataUrl = null;
function getAppLogoBase64() {
  if (cachedLogoDataUrl) return Promise.resolve(cachedLogoDataUrl);
  return new Promise(resolve => {
    let completed = false;
    const finish = val => {
      if (!completed) {
        completed = true;
        resolve(val);
      }
    };
    const timer = setTimeout(() => finish(null), 800);
    const img = new Image();
    img.crossOrigin = "Anonymous";
    img.src = "/logo.png";
    img.onload = () => {
      clearTimeout(timer);
      try {
        const canvas = document.createElement("canvas");
        canvas.width = img.naturalWidth || 200;
        canvas.height = img.naturalHeight || 200;
        const ctx = canvas.getContext("2d");
        ctx.drawImage(img, 0, 0);
        cachedLogoDataUrl = canvas.toDataURL("image/png");
        finish(cachedLogoDataUrl);
      } catch {
        finish(null);
      }
    };
    img.onerror = () => {
      clearTimeout(timer);
      finish(null);
    };
  });
}

// ----------------------------------------------------
// PURE CLIENT-SIDE OFFLINE PDF GENERATOR
// ----------------------------------------------------
function buildMonthlyPDFDocument({
  monthStr,
  userName,
  transactions,
  budgets,
  goals,
  savings,
  currencyCode,
  logoBase64
}) {
  const doc = new jsPDF({ orientation: "portrait", unit: "mm", format: "a4" });
  const monthName = getMonthYearLabel(monthStr);

  // Filter strictly for the selected month
  const monthTx = (transactions || []).filter(x => x.date && x.date.startsWith(monthStr));
  const income = monthTx.filter(x => x.type === "income").reduce((s, x) => s + Number(x.amount), 0);
  const expense = monthTx.filter(x => x.type === "expense").reduce((s, x) => s + Number(x.amount), 0);
  const netBalance = income - expense;
  const actualSavings = Number(savings) || 0;

  // Category breakdown
  const catMap = {};
  monthTx
    .filter(x => x.type === "expense")
    .forEach(x => {
      catMap[x.category] = (catMap[x.category] || 0) + Number(x.amount);
    });
  const catBreakdown = Object.entries(catMap).sort((a, b) => b[1] - a[1]);
  const highestCat = catBreakdown.length ? catBreakdown[0] : null;

  // 1. Header Banner (Solid Emerald)
  doc.setFillColor(15, 159, 110);
  doc.rect(0, 0, 210, 32, "F");

  // App Logo on Left Side
  let textStartX = 14;
  if (logoBase64) {
    try {
      doc.addImage(logoBase64, "PNG", 12, 4.5, 23, 23);
      textStartX = 39;
    } catch (e) {
      console.warn("Logo add failed:", e);
    }
  }

  doc.setTextColor(255, 255, 255);
  doc.setFontSize(17);
  doc.setFont("helvetica", "bold");
  doc.text(APP_NAME.toUpperCase(), textStartX, 12.5);

  doc.setFontSize(9);
  doc.setFont("helvetica", "normal");
  doc.text("Personal Expense Manager", textStartX, 18.5);
  doc.text(`Generated on: ${today()}`, 196, 18.5, { align: "right" });

  doc.setFontSize(10);
  doc.setFont("helvetica", "bold");
  doc.text(`MONTHLY FINANCIAL REPORT - ${monthName.toUpperCase()}`, textStartX, 25.5);

  // 2. Report Details block
  doc.setTextColor(60, 60, 60);
  doc.setFontSize(10);
  doc.setFont("helvetica", "normal");
  doc.text(`Prepared for: ${userName || "Administrator"}`, 14, 40);
  doc.text(`Report Period: ${monthName}`, 14, 46);
  doc.text(`Status: Verified Local Offline Record`, 196, 40, { align: "right" });
  doc.text(`Currency: ${currencyCode}`, 196, 46, { align: "right" });

  // 3. Summary Section (KPI Cards / Grid Table)
  applyAutoTable(doc, {
    startY: 52,
    head: [["TOTAL INCOME", "TOTAL EXPENSE", "NET BALANCE", "SAVINGS"]],
    body: [[
      pdfMoney(income, currencyCode),
      pdfMoney(expense, currencyCode),
      netBalance >= 0 ? pdfMoney(netBalance, currencyCode) : `-${pdfMoney(Math.abs(netBalance), currencyCode)}`,
      pdfMoney(actualSavings, currencyCode)
    ]],
    theme: "grid",
    headStyles: { fillColor: [15, 159, 110], textColor: [255, 255, 255], fontStyle: "bold", halign: "center" },
    bodyStyles: { fontStyle: "bold", halign: "center", fontSize: 11, cellPadding: 4 }
  });

  let currentY = (doc.lastAutoTable ? doc.lastAutoTable.finalY : 70) + 8;

  // 4. Handle Empty Month Gracefully without breaking
  if (monthTx.length === 0) {
    doc.setFontSize(11);
    doc.setFont("helvetica", "bold");
    doc.setTextColor(180, 50, 50);
    doc.text("No transactions were recorded for this month.", 14, currentY);
    currentY += 8;

    doc.setFontSize(9.5);
    doc.setFont("helvetica", "normal");
    doc.setTextColor(100, 100, 100);
    doc.text(
      "All financial metrics for this period are Rs. 0. Start recording daily expenses or income in Kharcha Book.",
      14,
      currentY
    );
  } else {
    // 5. Monthly Insights
    doc.setFontSize(11);
    doc.setFont("helvetica", "bold");
    doc.setTextColor(20, 40, 20);
    doc.text("MONTHLY INSIGHTS", 14, currentY);
    currentY += 6;

    const insights = [
      `Your total spending this month was ${pdfMoney(expense, currencyCode)}.`,
      highestCat ? `${highestCat[0]} was your highest spending category (${pdfMoney(highestCat[1], currencyCode)}).` : "No category expenses logged.",
      netBalance >= 0
        ? `Net cash flow for this month is ${pdfMoney(netBalance, currencyCode)}.`
        : `Expenses exceeded income by ${pdfMoney(Math.abs(netBalance), currencyCode)} this month.`,
      `Total tracked savings in Kharcha Book is ${pdfMoney(actualSavings, currencyCode)}.`,
      `Total of ${monthTx.length} transaction(s) were successfully processed.`
    ];

    insights.forEach(txt => {
      doc.setFontSize(9);
      doc.setFont("helvetica", "normal");
      doc.setTextColor(70, 70, 70);
      doc.text(`• ${txt}`, 16, currentY);
      currentY += 5;
    });

    currentY += 3;

    // 6. Expense Breakdown by Category Table
    if (catBreakdown.length > 0) {
      doc.setFontSize(11);
      doc.setFont("helvetica", "bold");
      doc.setTextColor(20, 40, 20);
      doc.text("EXPENSE BREAKDOWN BY CATEGORY", 14, currentY);
      currentY += 2;

      const catRows = catBreakdown.map(([cat, amt]) => [
        cat,
        pdfMoney(amt, currencyCode),
        `${Math.round((amt / (expense || 1)) * 100)}%`
      ]);

      applyAutoTable(doc, {
        startY: currentY,
        head: [["Category", "Amount", "Percentage"]],
        body: catRows,
        theme: "striped",
        headStyles: { fillColor: [8, 127, 91], textColor: [255, 255, 255] },
        styles: { fontSize: 8.5, cellPadding: 2.5 }
      });

      currentY = doc.lastAutoTable.finalY + 8;
    }

    // 7. Monthly Budget Section (if budgets exist)
    const monthBudgets = (budgets || []).filter(b => !b.month || b.month === monthStr);
    if (monthBudgets.length > 0) {
      if (currentY > 230) {
        doc.addPage();
        currentY = 20;
      }

      doc.setFontSize(11);
      doc.setFont("helvetica", "bold");
      doc.setTextColor(20, 40, 20);
      doc.text("BUDGET SUMMARY", 14, currentY);
      currentY += 2;

      const budgetRows = monthBudgets.map(b => {
        const spent = monthTx
          .filter(x => x.type === "expense" && x.category === b.category)
          .reduce((s, x) => s + Number(x.amount), 0);
        const remaining = b.amount - spent;
        const status = remaining >= 0 ? "Within Budget" : "Exceeded";
        return [
          b.category,
          pdfMoney(b.amount, currencyCode),
          pdfMoney(spent, currencyCode),
          remaining >= 0 ? pdfMoney(remaining, currencyCode) : `-${pdfMoney(Math.abs(remaining), currencyCode)}`,
          status
        ];
      });

      applyAutoTable(doc, {
        startY: currentY,
        head: [["Category", "Budget", "Spent", "Remaining", "Status"]],
        body: budgetRows,
        theme: "grid",
        headStyles: { fillColor: [55, 65, 81] },
        styles: { fontSize: 8.5, cellPadding: 2.5 }
      });

      currentY = doc.lastAutoTable.finalY + 8;
    }

    // 8. Savings Goals Section (if goals exist)
    if (goals && goals.length > 0) {
      if (currentY > 230) {
        doc.addPage();
        currentY = 20;
      }

      doc.setFontSize(11);
      doc.setFont("helvetica", "bold");
      doc.setTextColor(20, 40, 20);
      doc.text("SAVINGS GOALS", 14, currentY);
      currentY += 2;

      const goalRows = goals.map(g => [
        g.name,
        pdfMoney(g.target, currencyCode),
        pdfMoney(g.saved, currencyCode),
        `${Math.min(100, Math.round((g.saved / (g.target || 1)) * 100))}%`
      ]);

      applyAutoTable(doc, {
        startY: currentY,
        head: [["Goal", "Target", "Saved", "Progress"]],
        body: goalRows,
        theme: "striped",
        headStyles: { fillColor: [99, 102, 241] },
        styles: { fontSize: 8.5, cellPadding: 2.5 }
      });

      currentY = doc.lastAutoTable.finalY + 8;
    }

    // 9. Itemized Transactions Table (with auto-pagination)
    if (currentY > 220) {
      doc.addPage();
      currentY = 20;
    }

    doc.setFontSize(11);
    doc.setFont("helvetica", "bold");
    doc.setTextColor(20, 40, 20);
    doc.text("ITEMIZED TRANSACTIONS", 14, currentY);
    currentY += 2;

    const txRows = monthTx.map(t => [
      t.date,
      t.description || t.notes || "-",
      t.category,
      t.method || "Cash",
      t.type.toUpperCase(),
      `${t.type === "expense" ? "-" : "+"} ${pdfMoney(t.amount, currencyCode)}`
    ]);

    applyAutoTable(doc, {
      startY: currentY,
      head: [["Date", "Description", "Category", "Payment", "Type", "Amount"]],
      body: txRows,
      theme: "striped",
      headStyles: { fillColor: [15, 159, 110] },
      styles: { fontSize: 8, cellPadding: 2.5 },
      columnStyles: {
        5: { halign: "right", fontStyle: "bold" }
      }
    });
  }

  // 10. Footer on each page
  const totalPages = doc.internal.getNumberOfPages();
  for (let i = 1; i <= totalPages; i++) {
    doc.setPage(i);
    doc.setFontSize(8);
    doc.setTextColor(140, 140, 140);
    doc.text(
      `Kharcha Book • Personal Expense Manager | Generated offline | Page ${i} of ${totalPages}`,
      105,
      290,
      { align: "center" }
    );
  }

  return doc;
}

// ----------------------------------------------------
// MAIN APP COMPONENT
// ----------------------------------------------------
function App() {
  const initial = storageService.load() || {
    user: { name: "", role: "Administrator", onboarded: false },
    transactions: [],
    categories: [...DEFAULT_EXPENSE_CATS, ...DEFAULT_INCOME_CATS],
    budgets: [],
    goals: [],
    savings: 0,
    debts: [],
    recurring: [],
    settings: { dark: false, currency: "INR", appLock: false, lastBackup: null }
  };

  const [data, setData] = useState(initial);
  const [page, setPage] = useState("dashboard");
  const [toast, setToast] = useState("");
  const [editing, setEditing] = useState(null);
  const [selectedReceipt, setSelectedReceipt] = useState(null);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [showMoreMenu, setShowMoreMenu] = useState(false);
  const [showEditProfile, setShowEditProfile] = useState(false);
  const [showAddQuickModal, setShowAddQuickModal] = useState(false);
  const [restoreCandidate, setRestoreCandidate] = useState(null);
  const [showResetModal, setShowResetModal] = useState(false);
  const [authUser, setAuthUser] = useState(null);
  const [authRecoveryMode, setAuthRecoveryMode] = useState(false);
  const [showUpdateModal, setShowUpdateModal] = useState(false);
  const [updateState, setUpdateState] = useState(() => {
    const cached = updateService.getCachedState();
    return {
      configured: updateService.isConfigured(),
      isNative: updateService.isNativeAndroid(),
      installed: { packageName: "com.vault.expense", versionCode: 2, versionName: APP_VERSION },
      lastCheckedAt: cached?.lastCheckedAt || null,
      manifest: cached?.manifest || null,
      updateAvailable: false,
      mandatory: false,
      checking: false,
      downloading: false,
      progress: null,
      verifiedApk: null,
      needsPermission: false,
      statusMessage: "",
      error: ""
    };
  });
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState("all");
  const [month, setMonth] = useState(today().slice(0, 7));

  const cur = data.settings?.currency || "INR";
  const money = n => formatCurrency(n, cur);
  const userName = data.user?.name || "Maan Patel";
  const userInitials = getInitials(userName);

  // Sync to local storage
  useEffect(() => {
    storageService.save(data);
  }, [data]);

  // Dark mode & status bar
  useEffect(() => {
    document.documentElement.classList.toggle("dark", !!data.settings.dark);
    if (Capacitor.isNativePlatform()) {
      StatusBar.setStyle({ style: data.settings.dark ? Style.Dark : Style.Light }).catch(() => {});
      StatusBar.setBackgroundColor({ color: data.settings.dark ? "#111711" : "#ffffff" }).catch(() => {});
    }
  }, [data.settings.dark]);

  // Native Android back button handler
  useEffect(() => {
    if (Capacitor.isNativePlatform()) {
      const listener = CapApp.addListener("backButton", () => {
        if (drawerOpen) {
          setDrawerOpen(false);
        } else if (showUpdateModal) {
          setShowUpdateModal(false);
        } else if (restoreCandidate) {
          setRestoreCandidate(null);
        } else if (showResetModal) {
          setShowResetModal(false);
        } else if (selectedReceipt) {
          setSelectedReceipt(null);
        } else if (editing) {
          setEditing(null);
        } else if (showMoreMenu) {
          setShowMoreMenu(false);
        } else if (showAddQuickModal) {
          setShowAddQuickModal(false);
        } else if (showEditProfile) {
          setShowEditProfile(false);
        } else if (page !== "dashboard") {
          setPage("dashboard");
        } else {
          CapApp.exitApp();
        }
      });
      return () => {
        listener.then(h => h.remove()).catch(() => {});
      };
    }
  }, [page, editing, selectedReceipt, drawerOpen, showMoreMenu, showAddQuickModal, showEditProfile, restoreCandidate, showResetModal, showUpdateModal]);

  // Optional Supabase Authentication session listener (isolated from local financial data)
  useEffect(() => {
    let active = true;
    authService.getSession().then(({ user }) => {
      if (active) setAuthUser(user || null);
    });
    const unsubscribe = authService.subscribe(({ event, user }) => {
      if (!active) return;
      setAuthUser(user || null);
      if (event === "PASSWORD_RECOVERY") {
        setAuthRecoveryMode(true);
        setPage("settings");
      }
    });

    let appUrlListener = null;
    if (Capacitor.isNativePlatform()) {
      appUrlListener = CapApp.addListener("appUrlOpen", async ({ url }) => {
        const res = await authService.handleOAuthCallback(url);
        if (!active || !res?.handled) return;
        if (res.success) {
          if (res.user) setAuthUser(res.user);
          if (res.isRecovery) {
            setAuthRecoveryMode(true);
            setPage("settings");
          }
          notify(res.message || "Signed in!");
        } else if (res.error) {
          notify(res.error);
        }
      });
    }

    return () => {
      active = false;
      unsubscribe();
      if (appUrlListener) {
        appUrlListener.then(h => h.remove()).catch(() => {});
      }
    };
  }, []);

  // Centralized APK update check handler
  const runUpdateCheck = async ({ force = false, autoOpen = false } = {}) => {
    setUpdateState(s => ({ ...s, checking: true, error: "" }));
    const res = await updateService.checkForUpdates({
      force,
      fallbackVersionName: APP_VERSION,
      fallbackVersionCode: 2
    });
    setUpdateState(s => ({
      ...s,
      configured: res.configured,
      installed: res.installed || s.installed,
      lastCheckedAt: res.lastCheckedAt ?? s.lastCheckedAt,
      manifest: res.manifest ?? s.manifest,
      updateAvailable: Boolean(res.updateAvailable),
      mandatory: Boolean(res.mandatory),
      checking: false,
      statusMessage: res.message || "",
      error: res.error || ""
    }));
    if (res.updateAvailable && autoOpen) {
      setShowUpdateModal(true);
    }
    return res;
  };

  const handleDownloadUpdate = async () => {
    if (!updateState.manifest) return;
    setUpdateState(s => ({
      ...s,
      downloading: true,
      error: "",
      verifiedApk: null,
      needsPermission: false,
      progress: { downloadedBytes: 0, totalBytes: 0, percent: 0 }
    }));
    try {
      const verified = await updateService.downloadAndVerifyApk(updateState.manifest);
      setUpdateState(s => ({
        ...s,
        downloading: false,
        verifiedApk: verified,
        progress: { downloadedBytes: verified.sizeBytes, totalBytes: verified.sizeBytes, percent: 100 },
        statusMessage: "APK verified and ready to install."
      }));
      notify("Update verified! Tap Install Update to approve.");
    } catch (err) {
      setUpdateState(s => ({
        ...s,
        downloading: false,
        verifiedApk: null,
        progress: null,
        error: err?.message || "Update download failed."
      }));
    }
  };

  const handleCancelUpdateDownload = async () => {
    await updateService.cancelDownload();
    setUpdateState(s => ({
      ...s,
      downloading: false,
      progress: null,
      statusMessage: "Download canceled."
    }));
  };

  const handleInstallVerifiedApk = async () => {
    const relPath = updateState.verifiedApk?.cacheRelativePath;
    if (!relPath) return;
    try {
      const res = await updateService.installVerifiedApk(relPath);
      if (res?.needsPermission) {
        setUpdateState(s => ({ ...s, needsPermission: true }));
        notify("Please allow 'Install unknown apps' for Kharcha Book.");
      } else if (res?.launched) {
        setUpdateState(s => ({ ...s, needsPermission: false }));
      }
    } catch (err) {
      setUpdateState(s => ({ ...s, error: err?.message || "Unable to launch installer." }));
    }
  };

  const handleOpenUnknownSources = async () => {
    try {
      await updateService.openUnknownSourcesSettings();
      setUpdateState(s => ({ ...s, needsPermission: false }));
    } catch (err) {
      setUpdateState(s => ({ ...s, error: err?.message || "Unable to open install settings." }));
    }
  };

  // Automatic throttled update check on startup and when returning online
  useEffect(() => {
    let cleanupProgress = () => {};
    updateService.addDownloadProgressListener(p => {
      setUpdateState(s => ({ ...s, progress: p }));
    }).then(fn => {
      cleanupProgress = fn;
    });

    runUpdateCheck({ force: false, autoOpen: true });

    const onOnline = () => {
      runUpdateCheck({ force: false, autoOpen: true });
    };
    window.addEventListener("online", onOnline);
    return () => {
      window.removeEventListener("online", onOnline);
      cleanupProgress();
    };
  }, []);

  // Close drawer on Escape key (Web / Desktop)
  useEffect(() => {
    const handleKeyDown = e => {
      if (e.key === "Escape" && drawerOpen) {
        setDrawerOpen(false);
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [drawerOpen]);

  const notify = text => setToast(text);
  useEffect(() => {
    if (toast) {
      const t = setTimeout(() => setToast(""), 2400);
      return () => clearTimeout(t);
    }
  }, [toast]);

  // Page title mapping
  const getPageTitle = p => {
    switch (p) {
      case "dashboard": return "Dashboard";
      case "transactions": return "Transactions";
      case "addExpense": return "Add Expense";
      case "addIncome": return "Add Income";
      case "reports": return "Reports & Statements";
      case "analytics": return "Analytics & Charts";
      case "budgets": return "Monthly Budgets";
      case "debts": return "Khata / Debts";
      case "recurring": return "Subscriptions";
      case "categories": return "Custom Categories";
      case "goals": return "Savings & Goals";
      case "calendar": return "Calendar View";
      case "settings": return "Settings & Backup";
      default: return "Dashboard";
    }
  };

  // Complete Onboarding
  const handleCompleteOnboarding = name => {
    const finalName = sanitizeString(name, "Maan Patel", 50) || "Maan Patel";
    setData(d => ({
      ...d,
      user: {
        name: finalName,
        role: "Administrator",
        onboarded: true,
        createdAt: today()
      }
    }));
    notify(`Welcome to Kharcha Book, ${finalName}!`);
  };

  // Calculations: Total Balance = Total Income - Total Expenses (STRICTLY PRESERVED)
  const tx = data.transactions || [];
  const income = tx.filter(x => x.type === "income").reduce((s, x) => s + Number(x.amount), 0);
  const expense = tx.filter(x => x.type === "expense").reduce((s, x) => s + Number(x.amount), 0);
  const balance = income - expense;
  const totalSavings = (Number(data.savings) || 0) + (data.goals || []).reduce((s, g) => s + (Number(g.saved) || 0), 0);

  const monthTx = tx.filter(x => x.date && x.date.startsWith(month));

  // Debts calculation
  const debts = data.debts || [];
  const totalLent = debts.filter(d => d.type === "lent" && !d.settled).reduce((s, d) => s + Number(d.amount), 0);
  const totalBorrowed = debts.filter(d => d.type === "borrowed" && !d.settled).reduce((s, d) => s + Number(d.amount), 0);

  // Overspending check for budgets
  const budgetAlerts = useMemo(() => {
    return (data.budgets || [])
      .map(b => {
        const spent = monthTx
          .filter(x => x.type === "expense" && x.category === b.category)
          .reduce((s, x) => s + Number(x.amount), 0);
        const percent = Math.round((spent / (b.amount || 1)) * 100);
        return { ...b, spent, percent };
      })
      .filter(b => b.percent >= 80);
  }, [data.budgets, monthTx]);

  // Transaction Actions
  const addTx = t => {
    const finalType = t.type === "income" ? "income" : "expense";
    const record = {
      ...t,
      id: t.id || uid(),
      type: finalType,
      amount: Number(t.amount) || 0,
      method: t.method || t.paymentMethod || "UPI"
    };
    setData(d => ({ ...d, transactions: [record, ...(d.transactions || [])] }));
    notify(finalType === "expense" ? "Expense added" : "Income added");
    setShowAddQuickModal(false);
    setPage("transactions");
  };

  const updateTx = t => {
    setData(d => ({
      ...d,
      transactions: d.transactions.map(x => (x.id === t.id ? t : x))
    }));
    setEditing(null);
    notify("Transaction updated");
  };

  const deleteTx = id => {
    if (confirm("Are you sure you want to delete this transaction?")) {
      setData(d => ({ ...d, transactions: d.transactions.filter(x => x.id !== id) }));
      notify("Transaction deleted");
    }
  };

  // Safe Merge Restore (Duplicate Prevention)
  const handleMergeRestore = candidate => {
    if (!candidate || !candidate.sanitized) return;
    const { sanitized } = candidate;

    // Automatic safety snapshot of current data
    storageService.createSafetyBackup(data);

    // Merge transactions (skipping duplicates based on ID & content fingerprint)
    const existingSignatures = new Set((data.transactions || []).map(getTxSignature));
    const existingIds = new Set((data.transactions || []).map(x => x.id));

    const newTransactions = [];
    for (const t of sanitized.transactions) {
      const sig = getTxSignature(t);
      if (!existingIds.has(t.id) && !existingSignatures.has(sig)) {
        newTransactions.push(t);
      }
    }

    // Merge categories
    const existingCatNames = new Set((data.categories || []).map(c => (typeof c === "string" ? c : c.name).toLowerCase()));
    const mergedCategories = [...(data.categories || [])];
    for (const c of sanitized.categories) {
      const name = typeof c === "string" ? c : c.name;
      if (!existingCatNames.has(name.toLowerCase())) {
        existingCatNames.add(name.toLowerCase());
        mergedCategories.push(c);
      }
    }

    // Merge budgets (avoid exact same category for same month)
    const existingBudgetKeys = new Set((data.budgets || []).map(b => `${b.category}_${b.month || ""}`));
    const mergedBudgets = [...(data.budgets || [])];
    for (const b of sanitized.budgets) {
      const key = `${b.category}_${b.month || ""}`;
      if (!existingBudgetKeys.has(key)) {
        existingBudgetKeys.add(key);
        mergedBudgets.push(b);
      }
    }

    // Merge goals
    const existingGoalNames = new Set((data.goals || []).map(g => g.name.toLowerCase()));
    const mergedGoals = [...(data.goals || [])];
    for (const g of sanitized.goals) {
      if (!existingGoalNames.has(g.name.toLowerCase())) {
        existingGoalNames.add(g.name.toLowerCase());
        mergedGoals.push(g);
      }
    }

    // Merge debts
    const existingDebtKeys = new Set((data.debts || []).map(d => `${d.person}_${d.amount}_${d.dueDate}`));
    const mergedDebts = [...(data.debts || [])];
    for (const d of sanitized.debts) {
      const key = `${d.person}_${d.amount}_${d.dueDate}`;
      if (!existingDebtKeys.has(key)) {
        existingDebtKeys.add(key);
        mergedDebts.push(d);
      }
    }

    // Merge recurring
    const existingRecKeys = new Set((data.recurring || []).map(r => `${r.name}_${r.amount}_${r.frequency}`));
    const mergedRecurring = [...(data.recurring || [])];
    for (const r of sanitized.recurring) {
      const key = `${r.name}_${r.amount}_${r.frequency}`;
      if (!existingRecKeys.has(key)) {
        existingRecKeys.add(key);
        mergedRecurring.push(r);
      }
    }

    setData(d => ({
      ...d,
      transactions: [...newTransactions, ...(d.transactions || [])],
      categories: mergedCategories,
      budgets: mergedBudgets,
      goals: mergedGoals,
      debts: mergedDebts,
      recurring: mergedRecurring,
      savings: Math.max(Number(d.savings) || 0, Number(sanitized.savings) || 0),
      settings: {
        ...d.settings,
        lastBackup: today()
      }
    }));

    setRestoreCandidate(null);
    notify(`Merged ${newTransactions.length} new transactions safely!`);
  };

  // Safe Replace Restore
  const handleReplaceRestore = candidate => {
    if (!candidate || !candidate.sanitized) return;
    const { sanitized } = candidate;

    // Create safety snapshot before overwriting
    storageService.createSafetyBackup(data);

    setData({
      user: sanitized.user,
      transactions: sanitized.transactions,
      categories: sanitized.categories,
      budgets: sanitized.budgets,
      goals: sanitized.goals,
      savings: sanitized.savings,
      debts: sanitized.debts,
      recurring: sanitized.recurring,
      settings: {
        ...sanitized.settings,
        lastBackup: today()
      }
    });

    setRestoreCandidate(null);
    notify("Kharcha Book restored successfully with safety snapshot created.");
  };

  // Reset Application
  const handleConfirmReset = () => {
    storageService.createSafetyBackup(data);
    storageService.clear();
    setData({
      user: { name: "", role: "Administrator", onboarded: false },
      transactions: [],
      categories: [...DEFAULT_EXPENSE_CATS, ...DEFAULT_INCOME_CATS],
      budgets: [],
      goals: [],
      savings: 0,
      debts: [],
      recurring: [],
      settings: { dark: false, currency: "INR", appLock: false, lastBackup: null }
    });
    setShowResetModal(false);
    setPage("dashboard");
    notify("Application reset successfully.");
  };

  // Export JSON Backup (Versioned, Native Android Filesystem & Share Sheet support)
  const exportJSON = async () => {
    try {
      const backupData = {
        app: APP_NAME,
        backupVersion: 1,
        exportedAt: new Date().toISOString(),
        appVersion: APP_VERSION,
        user: data.user,
        transactions: data.transactions,
        categories: data.categories,
        budgets: data.budgets,
        goals: data.goals,
        savings: data.savings,
        debts: data.debts,
        recurring: data.recurring,
        settings: data.settings
      };
      const filename = `Kharcha-Book-Backup-${today()}.json`;
      const jsonString = JSON.stringify(backupData, null, 2);

      const result = await exportAndSaveFile({
        filename,
        textData: jsonString,
        mimeType: "application/json",
        dialogTitle: "Save / Share Kharcha Book Backup"
      });

      if (result?.canceled && !result?.savedToDocuments) {
        return;
      }
      if (!result?.success) {
        notify(result?.error || "Unable to export backup. Please try again.");
        return;
      }

      setData(d => ({
        ...d,
        settings: { ...d.settings, lastBackup: today() }
      }));
      if (result.platform === "android") {
        notify(
          result.savedToDocuments
            ? `✓ Backup saved to Documents/${result.savedFilename || filename}`
            : "✓ Backup ready to save or share!"
        );
      } else {
        notify("✓ Backup exported and saved successfully!");
      }
    } catch (err) {
      console.error("Backup export error:", err);
      notify("Unable to export backup. Please try again.");
    }
  };

  // Export CSV (Native Android Filesystem & Share Sheet support)
  const exportCSV = async () => {
    try {
      const rows = [
        ["Date", "Time", "Type", "Amount", "Category", "Payment Method", "Description", "Notes", "Has Receipt"],
        ...tx.map(x => [
          x.date,
          x.time || "",
          x.type,
          x.amount,
          x.category,
          x.method,
          x.description || "",
          x.notes || "",
          x.receipt ? "Yes" : "No"
        ])
      ];
      const csvBody = rows.map(r => r.map(v => `"${String(v ?? "").replaceAll('"', '""')}"`).join(",")).join("\n");
      // Add UTF-8 BOM so Excel/Google Sheets correctly render Indian Rupee symbols and special characters
      const csvContent = "\uFEFF" + csvBody;
      const filename = `Kharcha-Book-Transactions-${today().slice(0, 7)}.csv`;

      const result = await exportAndSaveFile({
        filename,
        textData: csvContent,
        mimeType: "text/csv;charset=utf-8;",
        dialogTitle: "Save / Share Transactions CSV"
      });

      if (result?.canceled && !result?.savedToDocuments) {
        return;
      }
      if (!result?.success) {
        notify(result?.error || "Unable to export CSV. Please try again.");
        return;
      }

      if (result.platform === "android") {
        notify(
          result.savedToDocuments
            ? `✓ CSV saved to Documents/${result.savedFilename || filename}`
            : "✓ CSV ready to save or share!"
        );
      } else {
        notify("✓ CSV exported and saved successfully!");
      }
    } catch (err) {
      console.error("CSV export error:", err);
      notify("Unable to export CSV. Please try again.");
    }
  };

  const filtered = tx
    .filter(x => {
      const matchQuery = (x.category + " " + (x.description || "") + " " + (x.notes || "") + " " + (x.method || "") + " " + x.amount)
        .toLowerCase()
        .includes(query.toLowerCase());
      const matchType = filter === "all" || x.type === filter;
      return matchQuery && matchType;
    })
    .sort((a, b) => b.date.localeCompare(a.date) || (b.time || "").localeCompare(a.time || ""));

  const navGroups = [
    {
      title: "Overview",
      items: [
        ["dashboard", "Dashboard", Icons.LayoutDashboard],
        ["analytics", "Analytics", Icons.BarChart3]
      ]
    },
    {
      title: "Tools & Planning",
      items: [
        ["budgets", "Monthly Budgets", Icons.Target],
        ["debts", "Khata / Debts", Icons.Handshake],
        ["recurring", "Subscriptions", Icons.RefreshCw],
        ["categories", "Categories", Icons.Tags],
        ["goals", "Savings & Goals", Icons.PiggyBank],
        ["calendar", "Calendar View", Icons.CalendarDays]
      ]
    },
    {
      title: "Preferences",
      items: [
        ["settings", "Settings & Backup", Icons.Settings]
      ]
    }
  ];

  // If user hasn't completed first-launch onboarding, show onboarding screen
  if (!data.user?.onboarded) {
    return <OnboardingScreen onComplete={handleCompleteOnboarding} />;
  }

  return (
    <div className="app">
      {/* Mobile Slide-out Drawer Backdrop Overlay */}
      <div
        className={`sidebar-backdrop ${drawerOpen ? "open" : ""}`}
        onClick={() => setDrawerOpen(false)}
        aria-hidden="true"
      />

      {/* Sidebar Navigation (Fixed on Desktop, Slide-out Drawer on Mobile) */}
      <aside className={`sidebar ${drawerOpen ? "open" : ""}`}>
        <div className="brand">
          <div className="logo">
            <img src="/logo.png" alt={APP_NAME} className="app-logo-img" />
          </div>
          <div className="brand-info">
            <div style={{ display: "flex", alignItems: "center", gap: "6px" }}>
              <b>{APP_NAME}</b>
              <span className="brand-badge">PRO</span>
            </div>
            <small>Track your money.</small>
          </div>
          <button
            className="sidebar-close-btn"
            onClick={() => setDrawerOpen(false)}
            aria-label="Close navigation menu"
            title="Close"
          >
            <Icons.X size={19} />
          </button>
        </div>

        <div
          className="admin-card"
          onClick={() => {
            setDrawerOpen(false);
            setShowEditProfile(true);
          }}
          style={{ cursor: "pointer" }}
          title="Click to edit profile"
        >
          <div className="avatar">{userInitials}</div>
          <div style={{ flex: 1, minWidth: 0 }}>
            <b>{userName}</b>
            <small>Administrator</small>
          </div>
          <Icons.ChevronRight size={16} className="admin-card-arrow" />
        </div>

        <div className="sidebar-nav-container">
          {navGroups.map(group => (
            <React.Fragment key={group.title}>
              <div className="nav-section-title">{group.title}</div>
              <nav>
                {group.items.map(([id, label, I]) => (
                  <button
                    className={page === id ? "active" : ""}
                    onClick={() => {
                      setPage(id);
                      setDrawerOpen(false);
                    }}
                    key={id}
                  >
                    <I size={18} />
                    <span>{label}</span>
                    {page === id && <span className="nav-active-pill" />}
                  </button>
                ))}
              </nav>
            </React.Fragment>
          ))}
        </div>

        <div className="sidefoot">
          <button
            className="sidefoot-theme-toggle"
            onClick={() => setData(d => ({ ...d, settings: { ...d.settings, dark: !d.settings.dark } }))}
          >
            {data.settings.dark ? <Icons.Sun size={16} /> : <Icons.Moon size={16} />}
            <span>{data.settings.dark ? "Switch to Light" : "Switch to Dark"}</span>
          </button>
          <div className="sidefoot-meta">
            <span className="dot" /> Offline • Local data
          </div>
        </div>
      </aside>

      {/* Main Container */}
      <main>
        <header>
          <button
            className="header-menu-btn"
            onClick={() => setDrawerOpen(true)}
            aria-label="Open Navigation Menu"
            title="Menu"
          >
            <Icons.Menu size={22} />
          </button>
          <div className="header-title-box">
            <h1>{getPageTitle(page)}</h1>
            <p>Your data stays on this device.</p>
          </div>
          <div className="admin-badge" onClick={() => setShowEditProfile(true)} style={{ cursor: "pointer" }}>
            <span className="avatar small">{userInitials}</span>
            <span>
              <b>{userName}</b>
              <small>Admin</small>
            </span>
          </div>
          <div className="header-actions">
            <span className="offline">● Offline</span>
          </div>
        </header>

        <section className="content">
          {/* Overspending Alerts */}
          {budgetAlerts.length > 0 && page === "dashboard" && (
            <div className="alert-banner warning">
              <div className="alert-content">
                <Icons.AlertTriangle size={22} />
                <div>
                  <b>Budget Alert: {budgetAlerts[0].category} reached {budgetAlerts[0].percent}%</b>
                  <small>
                    Spent {money(budgetAlerts[0].spent)} of {money(budgetAlerts[0].amount)} limit.
                  </small>
                </div>
              </div>
              <button className="primary" style={{ padding: "6px 14px", fontSize: "12px", minHeight: "36px" }} onClick={() => setPage("budgets")}>
                View Budgets
              </button>
            </div>
          )}

          {page === "dashboard" && (
            <Dashboard
              balance={balance}
              income={income}
              expense={expense}
              savings={totalSavings}
              tx={tx}
              monthTx={monthTx}
              month={month}
              setMonth={setMonth}
              totalLent={totalLent}
              totalBorrowed={totalBorrowed}
              money={money}
              setPage={setPage}
              onViewReceipt={setSelectedReceipt}
            />
          )}

          {page === "transactions" && (
            <Transactions
              items={filtered}
              query={query}
              setQuery={setQuery}
              filter={filter}
              setFilter={setFilter}
              categories={data.categories || []}
              edit={setEditing}
              del={deleteTx}
              money={money}
              onViewReceipt={setSelectedReceipt}
              setPage={setPage}
            />
          )}

          {(page === "addExpense" || page === "addIncome") && (
            <TransactionForm
              type={page === "addExpense" ? "expense" : "income"}
              onTypeChange={t => setPage(t === "expense" ? "addExpense" : "addIncome")}
              onSave={addTx}
              categories={data.categories || []}
              initial={null}
              currencySymbol={CURRENCIES.find(c => c.code === cur)?.symbol || "₹"}
            />
          )}

          {page === "reports" && (
            <ReportsView
              tx={tx}
              data={data}
              money={money}
              currencyCode={cur}
              userName={userName}
              notify={notify}
            />
          )}

          {page === "analytics" && <Analytics tx={tx} month={month} setMonth={setMonth} money={money} />}

          {page === "debts" && <DebtsView debts={debts} setData={setData} money={money} notify={notify} />}

          {page === "categories" && (
            <CategoriesManager
              categories={data.categories || []}
              setData={setData}
              notify={notify}
              tx={tx}
            />
          )}

          {page === "budgets" && (
            <Budgets data={data} setData={setData} notify={notify} money={money} month={month} setMonth={setMonth} />
          )}

          {page === "goals" && <Goals data={data} setData={setData} notify={notify} money={money} />}

          {page === "recurring" && (
            <Recurring
              data={data}
              setData={setData}
              notify={notify}
              money={money}
              onLogPayment={addTx}
              categories={data.categories || []}
            />
          )}

          {page === "calendar" && <CalendarView tx={tx} money={money} onViewReceipt={setSelectedReceipt} />}

          {page === "settings" && (
            <Settings
              data={data}
              setData={setData}
              exportJSON={exportJSON}
              exportCSV={exportCSV}
              onShowRestorePreview={setRestoreCandidate}
              onOpenResetModal={() => setShowResetModal(true)}
              notify={notify}
              onEditProfile={() => setShowEditProfile(true)}
              authUser={authUser}
              authRecoveryMode={authRecoveryMode}
              onClearAuthRecovery={() => setAuthRecoveryMode(false)}
              updateState={updateState}
              onCheckUpdates={async () => {
                const res = await runUpdateCheck({ force: true, autoOpen: false });
                if (res?.updateAvailable) notify(`Update v${res.manifest.version_name} available!`);
                else if (res?.error) notify(res.error);
                else if (res?.message) notify(res.message);
              }}
              onOpenUpdateModal={() => setShowUpdateModal(true)}
              onDownloadUpdate={handleDownloadUpdate}
              onCancelUpdateDownload={handleCancelUpdateDownload}
              onInstallUpdate={handleInstallVerifiedApk}
              onOpenUnknownSources={handleOpenUnknownSources}
            />
          )}
        </section>
      </main>

      {/* Mobile 5-Tab Navigation Bar with Center Add Button */}
      <div className="mobile-nav">
        <button onClick={() => setPage("dashboard")} className={page === "dashboard" ? "active" : ""}>
          <Icons.Home size={20} />
          <span>Home</span>
        </button>

        <button onClick={() => setPage("transactions")} className={page === "transactions" ? "active" : ""}>
          <Icons.Receipt size={20} />
          <span>Transactions</span>
        </button>

        <button className="mobile-nav-add-btn" onClick={() => setShowAddQuickModal(true)} title="Add Transaction">
          <Icons.Plus size={24} />
        </button>

        <button onClick={() => setPage("analytics")} className={page === "analytics" ? "active" : ""}>
          <Icons.BarChart3 size={20} />
          <span>Analytics</span>
        </button>

        <button onClick={() => setPage("reports")} className={page === "reports" ? "active" : ""}>
          <Icons.FileText size={20} />
          <span>Reports</span>
        </button>
      </div>

      {/* Quick Add Modal on Mobile */}
      {showAddQuickModal && (
        <Modal onClose={() => setShowAddQuickModal(false)} title="Record Transaction">
          <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "14px", padding: "10px 0" }}>
            <button
              className="primary"
              style={{ minHeight: "60px", fontSize: "16px", display: "flex", flexDirection: "column", gap: "4px" }}
              onClick={() => {
                setShowAddQuickModal(false);
                setPage("addExpense");
              }}
            >
              <Icons.PlusCircle size={22} />
              <span>+ Add Expense</span>
            </button>
            <button
              className="secondary"
              style={{ minHeight: "60px", fontSize: "16px", display: "flex", flexDirection: "column", gap: "4px", background: "var(--brand-bg, #e5f7f0)", color: "var(--brand, #087f5b)" }}
              onClick={() => {
                setShowAddQuickModal(false);
                setPage("addIncome");
              }}
            >
              <Icons.CircleDollarSign size={22} />
              <span>+ Add Income</span>
            </button>
          </div>
        </Modal>
      )}

      {/* Mobile "More" Menu Modal */}
      {showMoreMenu && (
        <Modal onClose={() => setShowMoreMenu(false)} title="Features & Tools">
          <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "10px", padding: "10px 0" }}>
            {[
              ["budgets", "Monthly Budgets", Icons.Target],
              ["debts", "Khata / Debts", Icons.Handshake],
              ["recurring", "Subscriptions", Icons.RefreshCw],
              ["analytics", "Analytics Charts", Icons.BarChart3],
              ["categories", "Custom Categories", Icons.Tags],
              ["goals", "Savings & Goals", Icons.PiggyBank],
              ["calendar", "Calendar View", Icons.CalendarDays],
              ["settings", "Settings & Backup", Icons.Settings]
            ].map(([id, label, I]) => (
              <button
                key={id}
                className="secondary"
                style={{
                  padding: "16px 12px",
                  display: "flex",
                  flexDirection: "column",
                  alignItems: "center",
                  gap: "8px",
                  borderRadius: "14px",
                  textAlign: "center"
                }}
                onClick={() => {
                  setPage(id);
                  setShowMoreMenu(false);
                }}
              >
                <I size={22} color="#0f9f6e" />
                <span style={{ fontSize: "12.5px" }}>{label}</span>
              </button>
            ))}
          </div>
        </Modal>
      )}

      {/* Edit Profile Modal */}
      {showEditProfile && (
        <EditProfileModal
          currentName={userName}
          onSave={newName => {
            setData(d => ({
              ...d,
              user: { ...d.user, name: newName }
            }));
            setShowEditProfile(false);
            notify("Name updated successfully");
          }}
          onClose={() => setShowEditProfile(false)}
        />
      )}

      {/* Edit Transaction Modal */}
      {editing && (
        <Modal onClose={() => setEditing(null)} title="Edit Transaction">
          <TransactionForm
            type={editing.type}
            initial={editing}
            onSave={updateTx}
            categories={data.categories || []}
            currencySymbol={CURRENCIES.find(c => c.code === cur)?.symbol || "₹"}
          />
        </Modal>
      )}

      {/* Receipt Image Zoom Modal */}
      {selectedReceipt && (
        <Modal onClose={() => setSelectedReceipt(null)} title="Receipt / Bill Photo">
          <div className="image-modal-content">
            <img src={selectedReceipt} alt="Receipt preview" />
            <div style={{ marginTop: "16px", display: "flex", gap: "10px", justifyContent: "center" }}>
              <button
                type="button"
                className="primary"
                onClick={async () => {
                  try {
                    const filename = `receipt-${Date.now()}.jpg`;
                    const base64Data = selectedReceipt.startsWith("data:") ? selectedReceipt.split(",")[1] : selectedReceipt;
                    const res = await exportAndSaveFile({
                      filename,
                      base64Data,
                      mimeType: "image/jpeg",
                      dialogTitle: "Save / Share Receipt Photo"
                    });
                    if (res.success) {
                      notify("✓ Receipt photo ready!");
                    } else if (res.error && !res.canceled) {
                      notify("Unable to save receipt photo.");
                    }
                  } catch (err) {
                    console.error("Receipt save error:", err);
                    notify("Unable to save receipt photo.");
                  }
                }}
                style={{ display: "inline-flex", alignItems: "center", gap: "6px" }}
              >
                <Icons.Download size={16} /> Save Photo
              </button>
              <button className="secondary" onClick={() => setSelectedReceipt(null)}>
                Close
              </button>
            </div>
          </div>
        </Modal>
      )}

      {/* Restore Backup Preview Modal */}
      {restoreCandidate && (
        <RestorePreviewModal
          candidate={restoreCandidate}
          onMerge={handleMergeRestore}
          onReplace={handleReplaceRestore}
          onClose={() => setRestoreCandidate(null)}
        />
      )}

      {/* Danger Zone: 2-Step Reset Confirmation Modal */}
      {showResetModal && (
        <ResetConfirmationModal
          onConfirm={handleConfirmReset}
          onExportBackupFirst={exportJSON}
          onClose={() => setShowResetModal(false)}
        />
      )}

      {/* Centralized APK Update Notification Modal */}
      {showUpdateModal && updateState.updateAvailable && (
        <UpdateModal
          updateState={updateState}
          onDownload={handleDownloadUpdate}
          onCancelDownload={handleCancelUpdateDownload}
          onInstall={handleInstallVerifiedApk}
          onOpenUnknownSources={handleOpenUnknownSources}
          onClose={() => setShowUpdateModal(false)}
        />
      )}

      {/* Toast Notification */}
      {toast && <div className="toast">✓ {toast}</div>}
    </div>
  );
}

function getPageTitle(p) {
  const titles = {
    dashboard: "Dashboard",
    transactions: "Transactions",
    addExpense: "Add Expense",
    addIncome: "Add Income",
    reports: "Financial Reports",
    analytics: "Analytics",
    budgets: "Budgets",
    debts: "Khata & Debts",
    recurring: "Recurring",
    categories: "Categories",
    goals: "Savings Goals",
    calendar: "Calendar",
    settings: "Settings"
  };
  return titles[p] || APP_NAME;
}

function Card({ children, className = "" }) {
  return <div className={"card " + className}>{children}</div>;
}

// ----------------------------------------------------
// FIRST LAUNCH ONBOARDING SCREEN
// ----------------------------------------------------
function OnboardingScreen({ onComplete }) {
  const [name, setName] = useState("");

  const handleSubmit = e => {
    e.preventDefault();
    if (!name.trim()) return;
    onComplete(name.trim());
  };

  return (
    <div className="onboarding-overlay">
      <div className="onboarding-card">
        <div className="onboarding-logo" style={{ overflow: "hidden" }}>
          <img src="/logo.png" alt={APP_NAME} className="app-logo-img" />
        </div>
        <h1>Welcome to {APP_NAME}</h1>
        <p>Track your money. Control your future.</p>

        <form onSubmit={handleSubmit} className="onboarding-form">
          <label>Enter your name</label>
          <input
            autoFocus
            type="text"
            placeholder="e.g. Maan Patel"
            value={name}
            onChange={e => setName(e.target.value)}
            required
          />
          <button className="onboarding-btn" type="submit">
            Continue <Icons.ArrowRight size={18} />
          </button>
        </form>

        <span className="onboarding-privacy">
          🔒 100% Offline • Your financial data stays on this device.
        </span>
      </div>
    </div>
  );
}

// ----------------------------------------------------
// EDIT PROFILE MODAL
// ----------------------------------------------------
function EditProfileModal({ currentName, onSave, onClose }) {
  const [name, setName] = useState(currentName);

  const handleSubmit = e => {
    e.preventDefault();
    if (!name.trim()) return;
    onSave(name.trim());
  };

  return (
    <Modal onClose={onClose} title="Administrator Profile">
      <form onSubmit={handleSubmit} className="form">
        <Field label="Administrator / Device Owner Name">
          <input
            autoFocus
            type="text"
            value={name}
            onChange={e => setName(e.target.value)}
            required
          />
        </Field>
        <div style={{ marginTop: "14px", display: "flex", gap: "10px", justifyContent: "flex-end" }}>
          <button type="button" className="secondary" onClick={onClose}>
            Cancel
          </button>
          <button type="submit" className="primary">
            Save Name
          </button>
        </div>
      </form>
    </Modal>
  );
}

// ----------------------------------------------------
// DASHBOARD VIEW
// ----------------------------------------------------
function Dashboard({ balance, income, expense, savings = 0, tx, monthTx, month, setMonth, totalLent, totalBorrowed, money, setPage, onViewReceipt }) {
  const cat = Object.entries(
    monthTx
      .filter(x => x.type === "expense")
      .reduce((a, x) => ((a[x.category] = (a[x.category] || 0) + Number(x.amount)), a), {})
  ).sort((a, b) => b[1] - a[1]);

  const hasTransactions = tx.length > 0;

  return (
    <>
      <div className="monthpick" style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
        <label style={{ display: "flex", alignItems: "center", gap: "8px" }}>
          <span>Month:</span>
          <input type="month" value={month} onChange={e => setMonth(e.target.value)} />
        </label>
      </div>

      <div className="hero">
        <div>
          <span>Total Balance</span>
          <strong>{money(balance)}</strong>
          <p>Available balance from local transactions</p>
        </div>
        <div className="wallet">
          <Icons.WalletCards size={34} color="#fff" />
        </div>
      </div>

      <div className="stats">
        <Stat title="Total Income" value={money(income)} icon={Icons.ArrowDownLeft} kind="income" />
        <Stat title="Total Expense" value={money(expense)} icon={Icons.ArrowUpRight} kind="expense" />
        <Stat title="Savings" value={money(savings)} icon={Icons.PiggyBank} kind="save" />
      </div>

      {(totalLent > 0 || totalBorrowed > 0) && (
        <div className="grid2" style={{ marginBottom: "18px" }}>
          <Card className="stat">
            <div className="staticon income">
              <Icons.HandCoins size={20} />
            </div>
            <div style={{ flex: 1 }}>
              <span>You are Owed (Lent)</span>
              <b>{money(totalLent)}</b>
            </div>
            <button className="textbtn" onClick={() => setPage("debts")}>
              Khata →
            </button>
          </Card>
          <Card className="stat">
            <div className="staticon expense">
              <Icons.Coins size={20} />
            </div>
            <div style={{ flex: 1 }}>
              <span>You Owe (Borrowed)</span>
              <b>{money(totalBorrowed)}</b>
            </div>
            <button className="textbtn" onClick={() => setPage("debts")}>
              Settle →
            </button>
          </Card>
        </div>
      )}

      <div className="quick">
        <button onClick={() => setPage("addExpense")}>
          <Icons.PlusCircle size={18} /> Add Expense
        </button>
        <button onClick={() => setPage("addIncome")}>
          <Icons.CircleDollarSign size={18} /> Add Income
        </button>
        <button onClick={() => setPage("transactions")}>
          <Icons.Receipt size={18} /> Transactions
        </button>
        <button onClick={() => setPage("reports")}>
          <Icons.FileText size={18} /> Reports
        </button>
      </div>

      {!hasTransactions ? (
        <Card style={{ padding: "40px 20px", textAlign: "center" }}>
          <div className="empty">
            <Icons.Inbox size={48} />
            <b style={{ fontSize: "18px" }}>No transactions yet</b>
            <small>
              Start tracking your money by adding your first expense or income.
            </small>
            <div className="empty-actions">
              <button className="primary" onClick={() => setPage("addExpense")}>
                + Add Expense
              </button>
              <button className="secondary" onClick={() => setPage("addIncome")}>
                + Add Income
              </button>
            </div>
          </div>
        </Card>
      ) : (
        <>
          <div className="grid2">
            <Card>
              <div className="cardhead">
                <div style={{ minWidth: 0, flex: "1 1 auto" }}>
                  <h3 style={{ margin: 0, fontSize: "15.5px" }}>Spending by Category</h3>
                  <small style={{ color: "var(--text-muted, #7b857b)", fontSize: "11.5px" }}>{getMonthYearLabel(month)}</small>
                </div>
                <button className="textbtn" onClick={() => setPage("analytics")} title="View Analytics">
                  View Analytics →
                </button>
              </div>
              {cat.slice(0, 6).map(([k, v]) => (
                <div className="progress-row" key={k}>
                  <div>
                    <span>{k}</span>
                    <b>{money(v)}</b>
                  </div>
                  <div className="bar">
                    <i style={{ width: `${Math.min(100, (v / (cat[0]?.[1] || 1)) * 100)}%` }} />
                  </div>
                </div>
              ))}
              {!cat.length && <Empty text="No expenses this month yet." />}
            </Card>

            <Card>
              <div className="cardhead">
                <div style={{ minWidth: 0, flex: "1 1 auto" }}>
                  <h3 style={{ margin: 0, fontSize: "15.5px" }}>Recent Transactions</h3>
                  <small style={{ color: "var(--text-muted, #7b857b)", fontSize: "11.5px" }}>Latest records</small>
                </div>
                <button className="textbtn" onClick={() => setPage("transactions")} title="See All Transactions">
                  See All →
                </button>
              </div>
              {tx.slice(0, 5).map(x => (
                <TxRow x={x} key={x.id} money={money} onViewReceipt={onViewReceipt} />
              ))}
            </Card>
          </div>

          <div className="insight">
            <Icons.Sparkles size={22} />
            <div>
              <b>Smart insight</b>
              <p>
                {cat.length
                  ? `Your highest spending category this month is ${cat[0][0]} at ${money(cat[0][1])}.`
                  : "Start adding expenses to unlock spending insights."}
              </p>
            </div>
          </div>
        </>
      )}
    </>
  );
}

function Stat({ title, value, icon: I, kind }) {
  return (
    <Card className="stat">
      <div className={"staticon " + kind}>
        <I size={22} />
      </div>
      <div>
        <span>{title}</span>
        <b>{value}</b>
      </div>
    </Card>
  );
}

function TxRow({ x, money, onClick, onViewReceipt }) {
  const isExp = x.type === "expense";
  return (
    <div className="txrow" onClick={onClick}>
      <div className={"txicon " + x.type} title={isExp ? "Expense" : "Income"}>
        {isExp ? <Icons.ArrowDownRight size={19} /> : <Icons.ArrowUpRight size={19} />}
      </div>
      <div className="txname">
        <div style={{ display: "flex", alignItems: "center", gap: "6px", flexWrap: "wrap" }}>
          <span className={`tx-type-pill ${x.type}`}>
            {isExp ? "🔻 Expense" : "🔺 Income"}
          </span>
          <b>{x.category}</b>
          {x.receipt && (
            <span
              className="receipt-badge"
              title="Click to view receipt"
              onClick={e => {
                e.stopPropagation();
                if (onViewReceipt) onViewReceipt(x.receipt);
              }}
            >
              <Icons.Paperclip size={11} /> Receipt
            </span>
          )}
        </div>
        <small>
          {x.date} {x.time ? `• ${x.time}` : ""} • {x.method}
          {x.description ? ` • ${x.description}` : ""}
        </small>
      </div>
      <strong className={x.type}>
        {isExp ? "-" : "+"}
        {money(x.amount)}
      </strong>
    </div>
  );
}

// ----------------------------------------------------
// TRANSACTIONS LEDGER VIEW
// ----------------------------------------------------
function Transactions({ items, query, setQuery, filter, setFilter, categories, edit, del, money, onViewReceipt, setPage }) {
  const [category, setCategory] = useState("all");
  const [method, setMethod] = useState("all");
  const [sort, setSort] = useState("newest");
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");

  const catNames = [...new Set(categories.map(c => (typeof c === "string" ? c : c.name)))].sort();
  const methodList = methods;

  const filtered = items
    .filter(
      x =>
        (category === "all" || x.category === category) &&
        (method === "all" || x.method === method) &&
        (!from || x.date >= from) &&
        (!to || x.date <= to)
    )
    .sort((a, b) => {
      if (sort === "highest") return Number(b.amount) - Number(a.amount);
      if (sort === "lowest") return Number(a.amount) - Number(b.amount);
      if (sort === "oldest") return a.date.localeCompare(b.date) || (a.time || "").localeCompare(b.time || "");
      return b.date.localeCompare(a.date) || (b.time || "").localeCompare(a.time || "");
    });

  return (
    <Card>
      <div className="filter-title">
        <div>
          <h3>Find transactions</h3>
          <small>Search, filter and sort your local records.</small>
        </div>
        <button
          className="clearfilters"
          onClick={() => {
            setQuery("");
            setFilter("all");
            setCategory("all");
            setMethod("all");
            setSort("newest");
            setFrom("");
            setTo("");
          }}
        >
          Clear all
        </button>
      </div>

      <div className="toolbar">
        <div className="search">
          <Icons.Search />
          <input
            aria-label="Search transactions"
            placeholder="Search name, category, notes, amount..."
            value={query}
            onChange={e => setQuery(e.target.value)}
          />
        </div>
        <select value={filter} onChange={e => setFilter(e.target.value)}>
          <option value="all">All types</option>
          <option value="expense">Expenses</option>
          <option value="income">Income</option>
        </select>
        <select value={category} onChange={e => setCategory(e.target.value)}>
          <option value="all">All categories</option>
          {catNames.map(c => (
            <option key={c}>{c}</option>
          ))}
        </select>
      </div>

      <div className="advanced-filters">
        <select value={method} onChange={e => setMethod(e.target.value)}>
          <option value="all">All payment methods</option>
          {methodList.map(m => (
            <option key={m}>{m}</option>
          ))}
        </select>
        <label>
          From
          <input type="date" value={from} onChange={e => setFrom(e.target.value)} />
        </label>
        <label>
          To
          <input type="date" value={to} onChange={e => setTo(e.target.value)} />
        </label>
        <select value={sort} onChange={e => setSort(e.target.value)}>
          <option value="newest">Newest first</option>
          <option value="oldest">Oldest first</option>
          <option value="highest">Highest amount</option>
          <option value="lowest">Lowest amount</option>
        </select>
      </div>

      <div className="chips">
        {["all", "expense", "income"].map(f => (
          <button className={filter === f ? "chip active" : "chip"} onClick={() => setFilter(f)} key={f}>
            {f === "all" ? "All" : f === "expense" ? "Expenses" : "Income"}
          </button>
        ))}
      </div>

      {filtered.length ? (
        filtered.map(x => (
          <div className="transaction-line" key={x.id}>
            {x.receipt && (
              <img
                src={x.receipt}
                alt="receipt"
                className="receipt-thumb-mini"
                title="Click to view receipt"
                onClick={() => onViewReceipt(x.receipt)}
                style={{ marginRight: "10px" }}
              />
            )}
            <TxRow x={x} money={money} onViewReceipt={onViewReceipt} />
            <div className="rowactions">
              <button aria-label="Edit transaction" title="Edit" onClick={() => edit(x)}>
                <Icons.Pencil size={16} />
              </button>
              <button aria-label="Delete transaction" title="Delete" onClick={() => del(x.id)}>
                <Icons.Trash2 size={16} />
              </button>
            </div>
          </div>
        ))
      ) : (
        <div className="empty">
          <Icons.Inbox />
          <b>No transactions match your filters.</b>
          <small>Try clearing your filters or record a new transaction.</small>
          <div className="empty-actions">
            <button className="primary" onClick={() => setPage("addExpense")}>
              + Add Expense
            </button>
          </div>
        </div>
      )}
    </Card>
  );
}

// ----------------------------------------------------
// ----------------------------------------------------
// ----------------------------------------------------
// TRANSACTION CALCULATOR BOTTOM SHEET (MATCHING SCREENSHOT)
// ----------------------------------------------------
function AmountKeypadSheet({
  isOpen,
  onClose,
  initialValue = "",
  onApply,
  currencySymbol = "₹"
}) {
  const [expr, setExpr] = useState(initialValue !== undefined && initialValue !== null ? String(initialValue) : "");

  useEffect(() => {
    if (isOpen) {
      setExpr(initialValue !== undefined && initialValue !== null ? String(initialValue) : "");
    }
  }, [isOpen, initialValue]);

  const evalState = useMemo(() => {
    return parseAndEvaluateAmount(expr);
  }, [expr]);

  if (!isOpen) return null;

  const handleKeyPress = key => {
    const next = handleKeypadInput(expr, key);
    setExpr(next);
  };

  const handleBackspace = () => {
    const next = handleKeypadInput(expr, "⌫");
    setExpr(next);
  };

  const handleCalculate = () => {
    if (evalState.valid && evalState.result !== null) {
      setExpr(String(evalState.result));
    }
  };

  const handleConfirm = () => {
    let finalVal = expr;
    if (evalState.valid && evalState.result !== null) {
      finalVal = String(evalState.result);
    }
    onApply(finalVal);
    onClose();
  };

  const handleClose = () => {
    let finalVal = expr;
    if (evalState.valid && evalState.result !== null) {
      finalVal = String(evalState.result);
    }
    onApply(finalVal);
    onClose();
  };

  return (
    <div className="amount-calc-sheet-backdrop" onClick={handleClose}>
      <div className="amount-calc-sheet-card" onClick={e => e.stopPropagation()}>
        {/* Dark Header Bar with Title and Close button */}
        <div className="amount-calc-sheet-header">
          <div className="amount-calc-sheet-title">
            <span>Amount</span>
            {evalState.isExpression && evalState.valid && evalState.result !== null && (
              <span className="amount-calc-sheet-expr">
                = {currencySymbol} {evalState.result.toLocaleString("en-IN")}
              </span>
            )}
            {evalState.error && (
              <span style={{ fontSize: "12px", color: "#f87171" }}>
                ({evalState.error})
              </span>
            )}
          </div>
          <button
            type="button"
            className="amount-calc-sheet-close"
            onClick={handleClose}
            aria-label="Close"
            title="Close"
          >
            <Icons.X size={20} />
          </button>
        </div>

        {/* Live Calculation Display Row */}
        <div className="amount-calc-display-row">
          <span className="amount-calc-display-val">
            {expr || "0"}
          </span>
        </div>

        {/* 4x5 Keypad Grid (Matching Screenshot) */}
        <div className="amount-calc-sheet-body">
          <div className="amount-calc-grid">
            {/* Row 1: Operators (+, -, ×, ÷) */}
            <button type="button" className="amount-calc-key op" onClick={() => handleKeyPress("+")}>+</button>
            <button type="button" className="amount-calc-key op" onClick={() => handleKeyPress("-")}>-</button>
            <button type="button" className="amount-calc-key op" onClick={() => handleKeyPress("×")}>×</button>
            <button type="button" className="amount-calc-key op" onClick={() => handleKeyPress("÷")}>÷</button>

            {/* Row 2: 1, 2, 3, = */}
            <button type="button" className="amount-calc-key" onClick={() => handleKeyPress("1")}>1</button>
            <button type="button" className="amount-calc-key" onClick={() => handleKeyPress("2")}>2</button>
            <button type="button" className="amount-calc-key" onClick={() => handleKeyPress("3")}>3</button>
            <button type="button" className="amount-calc-key op" onClick={handleCalculate}>=</button>

            {/* Row 3: 4, 5, 6, . */}
            <button type="button" className="amount-calc-key" onClick={() => handleKeyPress("4")}>4</button>
            <button type="button" className="amount-calc-key" onClick={() => handleKeyPress("5")}>5</button>
            <button type="button" className="amount-calc-key" onClick={() => handleKeyPress("6")}>6</button>
            <button type="button" className="amount-calc-key" onClick={() => handleKeyPress(".")}>.</button>

            {/* Row 4: 7, 8, 9, ⌫ */}
            <button type="button" className="amount-calc-key" onClick={() => handleKeyPress("7")}>7</button>
            <button type="button" className="amount-calc-key" onClick={() => handleKeyPress("8")}>8</button>
            <button type="button" className="amount-calc-key" onClick={() => handleKeyPress("9")}>9</button>
            <button type="button" className="amount-calc-key op" onClick={handleBackspace} aria-label="Backspace">
              <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
                <path d="M21 4H8l-7 8 7 8h13a2 2 0 0 0 2-2V6a2 2 0 0 0-2-2z" />
                <line x1="18" y1="9" x2="12" y2="15" />
                <line x1="12" y1="9" x2="18" y2="15" />
              </svg>
            </button>

            {/* Row 5: 0 (span 3), OK */}
            <button type="button" className="amount-calc-key zero" onClick={() => handleKeyPress("0")}>0</button>
            <button type="button" className="amount-calc-key ok" onClick={handleConfirm}>OK</button>
          </div>
        </div>
      </div>
    </div>
  );
}

// ----------------------------------------------------
// SMART INTEGRATED AMOUNT INPUT & KEYPAD (NO eval)
// ----------------------------------------------------
function SmartAmountInput({
  value = "",
  onChange,
  currencySymbol = "₹",
  placeholder = "0",
  label = "Amount",
  type = "expense", // "expense" | "income" | "neutral"
  autoFocus = false,
  required = true
}) {
  const [showKeypad, setShowKeypad] = useState(false);
  const [rawText, setRawText] = useState(value !== undefined && value !== null ? String(value) : "");
  const inputRef = useRef(null);

  useEffect(() => {
    if (value !== undefined && value !== null && String(value) !== rawText) {
      setRawText(String(value));
    }
  }, [value]);

  const evalState = useMemo(() => {
    return parseAndEvaluateAmount(rawText);
  }, [rawText]);

  const handleInputChange = e => {
    const val = e.target.value;
    if (val.endsWith("=")) {
      const expr = val.slice(0, -1);
      const res = parseAndEvaluateAmount(expr);
      if (res.valid && res.result !== null) {
        const finalStr = String(res.result);
        setRawText(finalStr);
        if (onChange) onChange(finalStr);
        return;
      }
    }
    setRawText(val);
    if (onChange) onChange(val);
  };

  const handleApplyFromSheet = finalVal => {
    setRawText(finalVal);
    if (onChange) onChange(finalVal);
  };

  return (
    <div className={`smart-amount-box ${type}`}>
      <div className="smart-amount-label-row">
        <label>
          {type === "expense" && <span className="type-dot expense">Amount ({currencySymbol})</span>}
          {type === "income" && <span className="type-dot income">Amount ({currencySymbol})</span>}
          {type === "neutral" && <span>{label} ({currencySymbol})</span>}
        </label>
        {evalState.isExpression && evalState.valid && evalState.result !== null && (
          <button
            type="button"
            className="smart-amount-apply-chip"
            onClick={() => {
              const res = String(evalState.result);
              setRawText(res);
              if (onChange) onChange(res);
            }}
          >
            <span>✨ = {currencySymbol} {evalState.result.toLocaleString("en-IN")}</span>
          </button>
        )}
      </div>

      <div className="smart-amount-input-row" onClick={() => setShowKeypad(true)}>
        <span className="smart-currency-symbol">{currencySymbol}</span>
        <input
          ref={inputRef}
          type="text"
          placeholder={placeholder}
          value={rawText}
          onChange={handleInputChange}
          autoFocus={autoFocus}
          required={required}
          className="smart-amount-input"
          autoComplete="off"
          spellCheck="false"
        />
        <button
          type="button"
          className="smart-amount-calc-trigger"
          onClick={e => {
            e.stopPropagation();
            setShowKeypad(true);
          }}
          title="Open Calculator Keypad"
          aria-label="Calculator"
        >
          <Icons.Calculator size={20} />
        </button>
      </div>

      {evalState.isExpression && (
        <div className="smart-amount-live-bar">
          {evalState.error ? (
            <div className="smart-amount-error-pill">
              <Icons.AlertCircle size={13} /> {evalState.error}
            </div>
          ) : (
            <div
              className="smart-amount-success-pill"
              onClick={() => {
                const res = String(evalState.result);
                setRawText(res);
                if (onChange) onChange(res);
              }}
            >
              <Icons.CheckCircle2 size={13} /> Calculated amount: <b>{currencySymbol} {evalState.result?.toLocaleString("en-IN")}</b>
            </div>
          )}
        </div>
      )}

      {/* Integrated Bottom Sheet Calculator Keypad Matching Screenshot */}
      <AmountKeypadSheet
        isOpen={showKeypad}
        onClose={() => setShowKeypad(false)}
        initialValue={rawText}
        onApply={handleApplyFromSheet}
        currencySymbol={currencySymbol}
      />
    </div>
  );
}

// ----------------------------------------------------
// TRANSACTION FORM
// ----------------------------------------------------
function TransactionForm({ type, onTypeChange, onSave, categories, initial, currencySymbol = "₹" }) {
  const catOptions = useMemo(() => {
    const list = categories.filter(c => (typeof c === "string" ? true : c.type === type));
    const names = list.map(c => (typeof c === "string" ? c : c.name));
    if (!names.length) {
      return type === "expense" ? ["Food", "Bills", "Shopping", "Other"] : ["Salary", "Freelance", "Other"];
    }
    return names;
  }, [categories, type]);

  const [f, setF] = useState(
    initial || {
      amount: "",
      category: type === "expense" ? (catOptions[0] || "Other") : "Salary",
      date: today(),
      time: new Date().toTimeString().slice(0, 5),
      method: "UPI",
      description: "",
      notes: "",
      receipt: "",
      recurring: false,
      frequency: "Monthly"
    }
  );

  const fileInputRef = useRef(null);
  const set = (k, v) => setF(x => ({ ...x, [k]: v }));

  const handleImageUpload = async e => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const compressed = await compressImage(file);
      set("receipt", compressed);
    } catch {
      alert("Could not load image. Please select another image file.");
    }
  };

  const submit = e => {
    e.preventDefault();
    const evalRes = parseAndEvaluateAmount(f.amount);
    if (!evalRes.valid || evalRes.result === null || evalRes.result <= 0 || evalRes.result > 1e12) {
      alert(evalRes.error || "Please enter a valid positive amount.");
      return;
    }
    const num = evalRes.result;
    if (!f.category || !isValidDateString(f.date)) {
      alert("Please select a valid category and date.");
      return;
    }
    onSave({
      ...f,
      amount: num,
      type,
      id: initial?.id || uid(),
      description: sanitizeString(f.description, "", 200),
      notes: sanitizeString(f.notes, "", 500),
      category: sanitizeString(f.category, type === "expense" ? "Other" : "Salary", 40),
      method: sanitizeString(f.method, "UPI", 30)
    });
  };

  return (
    <Card>
      <form onSubmit={submit} className="form">
        {onTypeChange && !initial && (
          <div className="tx-type-toggle-bar">
            <button
              type="button"
              className={`tx-type-toggle-btn ${type === "expense" ? "active expense" : ""}`}
              onClick={() => onTypeChange("expense")}
            >
              Expense
            </button>
            <button
              type="button"
              className={`tx-type-toggle-btn ${type === "income" ? "active income" : ""}`}
              onClick={() => onTypeChange("income")}
            >
              Income
            </button>
          </div>
        )}

        <SmartAmountInput
          value={f.amount}
          onChange={val => set("amount", val)}
          currencySymbol={currencySymbol}
          type={type}
          label={type === "expense" ? "Expense Amount" : "Income Amount"}
          autoFocus
          required
        />

        <div className="formgrid">
          <Field label="Category / Source">
            <select value={f.category} onChange={e => set("category", e.target.value)}>
              {catOptions.map(c => (
                <option key={c}>{c}</option>
              ))}
            </select>
          </Field>

          <Field label="Payment method">
            <select value={f.method} onChange={e => set("method", e.target.value)}>
              {methods.map(m => (
                <option key={m}>{m}</option>
              ))}
            </select>
          </Field>

          <Field label="Date">
            <input type="date" value={f.date} onChange={e => set("date", e.target.value)} required />
          </Field>

          <Field label="Time">
            <input type="time" value={f.time} onChange={e => set("time", e.target.value)} />
          </Field>

          <Field label="Description">
            <input placeholder="Optional (e.g. Lunch, Grocery, Client Pay)" value={f.description} onChange={e => set("description", e.target.value)} />
          </Field>

          <Field label="Notes">
            <input placeholder="Optional extra notes" value={f.notes} onChange={e => set("notes", e.target.value)} />
          </Field>
        </div>

        {/* Receipt Attachment */}
        <div style={{ marginTop: "16px" }}>
          <span style={{ display: "block", fontSize: "12.5px", fontWeight: 700, marginBottom: "6px", color: "var(--text-secondary, #4b554b)" }}>
            Attach Receipt / Bill (Optional)
          </span>
          {f.receipt ? (
            <div className="receipt-preview-wrapper">
              <img src={f.receipt} alt="Receipt preview" className="receipt-preview-img" />
              <button
                type="button"
                className="receipt-remove-btn"
                title="Remove Receipt"
                onClick={() => set("receipt", "")}
              >
                ✕
              </button>
            </div>
          ) : (
            <div className="receipt-upload-area" onClick={() => fileInputRef.current?.click()}>
              <Icons.Camera size={24} color="#0f9f6e" />
              <div style={{ fontSize: "13px", fontWeight: 600 }}>Tap to attach receipt photo</div>
              <div style={{ fontSize: "11px", color: "var(--text-muted, #7b857b)" }}>Stores locally on device (no cloud)</div>
              <input
                ref={fileInputRef}
                type="file"
                accept="image/*"
                style={{ display: "none" }}
                onChange={handleImageUpload}
              />
            </div>
          )}
        </div>

        {type === "expense" && (
          <div className="toggleline">
            <span>Recurring expense</span>
            <input type="checkbox" checked={!!f.recurring} onChange={e => set("recurring", e.target.checked)} />
            {f.recurring && (
              <select value={f.frequency} onChange={e => set("frequency", e.target.value)}>
                <option>Daily</option>
                <option>Weekly</option>
                <option>Monthly</option>
                <option>Yearly</option>
              </select>
            )}
          </div>
        )}

        <button className="primary big" type="submit">
          {initial ? "Update" : "Save"} {type === "expense" ? "Expense" : "Income"}
        </button>
      </form>
    </Card>
  );
}

function Field({ label, children }) {
  return (
    <label className="field">
      <span>{label}</span>
      {children}
    </label>
  );
}

// ----------------------------------------------------
// STATEMENT PREVIEW MODAL FOR ANDROID & DESKTOP
// ----------------------------------------------------
function ReportStatementModal({ result, money, userName, currencyCode, onDownload, onShare, onOpenPDF, onClose }) {
  if (!result) return null;
  const { monthName, filename, income, expense, savings, transactions, catBreakdown } = result;

  return (
    <div className="modalbg" onClick={onClose}>
      <div
        className="modal report-statement-sheet"
        onClick={e => e.stopPropagation()}
        style={{ maxWidth: "720px", width: "95vw", maxHeight: "90vh", display: "flex", flexDirection: "column", padding: 0 }}
      >
        <div className="modalhead" style={{ padding: "16px 20px 12px", borderBottom: "1px solid var(--border, #e5e9e5)", flexShrink: 0 }}>
          <div style={{ display: "flex", alignItems: "center", gap: "10px", minWidth: 0 }}>
            <div style={{ width: "36px", height: "36px", borderRadius: "10px", background: "var(--brand-bg, #e5f7f0)", color: "var(--brand, #087f5b)", display: "grid", placeItems: "center", flexShrink: 0 }}>
              <Icons.FileText size={20} />
            </div>
            <div style={{ minWidth: 0 }}>
              <h3 style={{ margin: 0, fontSize: "16px" }}>Financial Statement Preview</h3>
              <small style={{ color: "var(--text-muted, #7b857b)" }}>{monthName} • {userName}</small>
            </div>
          </div>
          <button className="iconbtn" onClick={onClose} aria-label="Close Preview">✕</button>
        </div>

        <div style={{ padding: "20px", overflowY: "auto", flex: 1, minHeight: 0, WebkitOverflowScrolling: "touch" }}>
          {/* Header Banner */}
          <div className="statement-header-banner">
            <div>
              <div style={{ display: "flex", alignItems: "center", gap: "8px", marginBottom: "4px" }}>
                <span style={{ fontSize: "18px", fontWeight: 800, color: "#fff", letterSpacing: "0.5px" }}>{APP_NAME}</span>
                <span style={{ fontSize: "11px", background: "rgba(255,255,255,0.2)", padding: "2px 6px", borderRadius: "6px", color: "#fff" }}>OFFLINE REPORT</span>
              </div>
              <p style={{ margin: 0, fontSize: "13px", opacity: 0.9, color: "#fff" }}>Monthly Financial Statement — {monthName}</p>
            </div>
            <div style={{ textAlign: "right", color: "#fff", fontSize: "12px", opacity: 0.9 }}>
              <div><b>User:</b> {userName}</div>
              <div><b>Generated:</b> {today()}</div>
            </div>
          </div>

          {/* KPI Summary Grid */}
          <div className="statement-kpi-grid">
            <div className="statement-kpi-card income">
              <span className="statement-kpi-label">TOTAL INCOME</span>
              <b className="statement-kpi-val" style={{ color: "#0f9f6e" }}>{money(income)}</b>
            </div>
            <div className="statement-kpi-card expense">
              <span className="statement-kpi-label">TOTAL EXPENSE</span>
              <b className="statement-kpi-val" style={{ color: "#ef4444" }}>{money(expense)}</b>
            </div>
            <div className="statement-kpi-card savings">
              <span className="statement-kpi-label">NET SAVINGS / BALANCE</span>
              <b className="statement-kpi-val" style={{ color: savings >= 0 ? "#0f9f6e" : "#ef4444" }}>{money(savings)}</b>
            </div>
          </div>

          {/* Category Breakdown */}
          {catBreakdown && catBreakdown.length > 0 && (
            <div style={{ marginTop: "20px" }}>
              <h4 className="statement-section-title">Expense Breakdown by Category</h4>
              <div className="statement-cat-breakdown-list">
                {catBreakdown.map(([cat, amt]) => {
                  const pct = expense > 0 ? Math.round((amt / expense) * 100) : 0;
                  return (
                    <div key={cat} className="statement-cat-row">
                      <div className="statement-cat-header">
                        <span className="statement-cat-name">{cat}</span>
                        <span className="statement-cat-amount-group">
                          <b className="statement-cat-amount">{money(amt)}</b>{" "}
                          <small className="statement-cat-pct">({pct}%)</small>
                        </span>
                      </div>
                      <div className="statement-cat-progress-track">
                        <div className="statement-cat-progress-fill" style={{ width: `${pct}%` }} />
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {/* Transactions Ledger Table */}
          <div style={{ marginTop: "24px" }}>
            <h4 style={{ margin: "0 0 10px", fontSize: "14px", fontWeight: 700 }}>Transaction Ledger ({transactions?.length || 0} entries)</h4>
            {transactions && transactions.length > 0 ? (
              <div style={{ overflowX: "auto" }}>
                <table className="statement-table">
                  <thead>
                    <tr>
                      <th>Date</th>
                      <th>Category</th>
                      <th>Payment</th>
                      <th>Notes / Description</th>
                      <th style={{ textAlign: "right" }}>Amount</th>
                    </tr>
                  </thead>
                  <tbody>
                    {transactions.map(t => (
                      <tr key={t.id}>
                        <td style={{ whiteSpace: "nowrap", fontSize: "12px" }}>{t.date}</td>
                        <td style={{ fontWeight: 600 }}>{t.category}</td>
                        <td style={{ fontSize: "12px" }}>{t.method || "Cash"}</td>
                        <td style={{ fontSize: "12px", color: "var(--text-muted, #667066)" }}>
                          {t.description || t.notes || "—"}
                        </td>
                        <td style={{ textAlign: "right", fontWeight: 700, color: t.type === "income" ? "#0f9f6e" : "#ef4444", whiteSpace: "nowrap" }}>
                          {t.type === "income" ? "+" : "-"} {money(t.amount)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : (
              <p style={{ color: "var(--text-muted, #7b857b)", fontSize: "13px" }}>No transactions recorded for this month.</p>
            )}
          </div>
        </div>

        {/* Footer Actions */}
        <div className="report-preview-actions">
          <button type="button" className="primary" onClick={onDownload} style={{ flex: "1 1 150px", minHeight: "46px", display: "flex", alignItems: "center", justifyContent: "center", gap: "8px" }}>
            <Icons.Download size={18} /> Download / Save PDF
          </button>
          <button type="button" className="secondary" onClick={onShare} style={{ flex: "1 1 130px", minHeight: "46px", display: "flex", alignItems: "center", justifyContent: "center", gap: "8px" }}>
            <Icons.Share2 size={18} /> Share PDF
          </button>
          <button
            type="button"
            className="secondary"
            onClick={onOpenPDF}
            title="Open PDF in viewer"
            style={{ flex: "1 1 110px", minHeight: "46px", display: "flex", alignItems: "center", justifyContent: "center", gap: "6px", padding: "0 12px" }}
          >
            <Icons.ExternalLink size={16} /> Open PDF
          </button>
          <button type="button" className="secondary" onClick={onClose} style={{ minHeight: "46px", padding: "0 16px" }}>
            Close
          </button>
        </div>
      </div>
    </div>
  );
}

// ----------------------------------------------------
// FULLY FIXED MONTH-WISE OFFLINE PDF FINANCIAL REPORTS
// ----------------------------------------------------
function ReportsView({ tx, data, money, currencyCode, userName, notify }) {
  const [selectedMonth, setSelectedMonth] = useState(today().slice(0, 7));
  const [generatedResult, setGeneratedResult] = useState(null);
  const [showPreviewModal, setShowPreviewModal] = useState(false);
  const [isGenerating, setIsGenerating] = useState(false);

  // Filter transactions for chosen month
  const monthTransactions = useMemo(() => {
    return (tx || []).filter(x => x.date && x.date.startsWith(selectedMonth));
  }, [tx, selectedMonth]);

  const monthIncome = monthTransactions.filter(x => x.type === "income").reduce((s, x) => s + Number(x.amount), 0);
  const monthExpense = monthTransactions.filter(x => x.type === "expense").reduce((s, x) => s + Number(x.amount), 0);
  const monthSavings = monthIncome - monthExpense;

  const catBreakdown = useMemo(() => {
    const catMap = {};
    monthTransactions
      .filter(x => x.type === "expense")
      .forEach(x => {
        catMap[x.category] = (catMap[x.category] || 0) + Number(x.amount);
      });
    return Object.entries(catMap).sort((a, b) => b[1] - a[1]);
  }, [monthTransactions]);

  const handleGenerateReport = async () => {
    setIsGenerating(true);
    try {
      const logoBase64 = await getAppLogoBase64();
      const doc = buildMonthlyPDFDocument({
        monthStr: selectedMonth,
        userName,
        transactions: tx,
        budgets: data.budgets,
        goals: data.goals,
        currencyCode,
        logoBase64
      });

      const filename = getPDFFilename(selectedMonth);
      const monthName = getMonthYearLabel(selectedMonth);
      const rawDataUri = doc.output("datauristring") || "";
      const base64Data = rawDataUri.replace(/^data:[^;]+;base64,/, "").replace(/\s+/g, "").trim();
      if (!base64Data) {
        throw new Error("Generated PDF content is empty.");
      }

      let blobUrl = null;
      try {
        const blob = doc.output("blob");
        blobUrl = URL.createObjectURL(blob);
      } catch (e) {}

      setGeneratedResult({
        doc,
        base64Data,
        blobUrl,
        filename,
        monthName,
        income: monthIncome,
        expense: monthExpense,
        savings: monthSavings,
        transactions: monthTransactions,
        catBreakdown
      });

      notify(`PDF Report for ${monthName} generated!`);
    } catch (err) {
      console.error("PDF generation failed:", err);
      alert("Unable to generate PDF report. Please try again. Your financial data has not been changed.");
    } finally {
      setIsGenerating(false);
    }
  };

  const handleDownload = async () => {
    if (!generatedResult) return;
    try {
      const result = await savePDFFile({
        filename: generatedResult.filename,
        base64Data: generatedResult.base64Data
      });

      if (result.canceled) return;
      if (result.success) {
        notify(result.message || "✓ Report downloaded successfully");
      } else {
        notify(result.error || "Unable to export report. Please try again.");
      }
    } catch (err) {
      console.error("Report download error:", err);
      notify("Unable to export report. Please try again.");
    }
  };

  const handleShare = async () => {
    if (!generatedResult) return;
    try {
      const summaryText = `📊 ${APP_NAME} Report (${generatedResult.monthName}) for ${userName}\n• Total Income: ${money(generatedResult.income)}\n• Total Expense: ${money(generatedResult.expense)}\n• Net Savings: ${money(generatedResult.savings)}\n\nGenerated with ${APP_NAME} Offline App.`;

      const result = await sharePDFFile({
        filename: generatedResult.filename,
        base64Data: generatedResult.base64Data,
        title: `${APP_NAME} Report — ${generatedResult.monthName}`,
        text: summaryText
      });

      if (result.canceled) return;
      if (result.success) {
        notify(result.message || "Report ready to share!");
      } else {
        notify(result.error || "Unable to share report. Please try again.");
      }
    } catch (err) {
      console.error("Share error:", err);
      notify("Unable to share report. Please try again.");
    }
  };

  const handleOpenPDF = async () => {
    if (!generatedResult) return;
    try {
      const result = await openPDFFile({
        filename: generatedResult.filename,
        base64Data: generatedResult.base64Data,
        blobUrl: generatedResult.blobUrl
      });

      if (result.canceled) return;
      if (!result.success) {
        notify(result.error || "Unable to open PDF on this device.");
      } else if (result.message) {
        notify(result.message);
      }
    } catch (err) {
      console.error("Open PDF error:", err);
      notify("Unable to open PDF on this device.");
    }
  };

  return (
    <>
      <Card>
        <div className="cardhead">
          <div>
            <h3>Generate Monthly Report</h3>
            <small>Select any month to generate a verified, 100% offline PDF financial statement.</small>
          </div>
        </div>

        <div style={{ marginTop: "18px", display: "flex", flexDirection: "column", gap: "16px" }}>
          <Field label="Select Month">
            <input
              type="month"
              style={{ height: "48px", fontSize: "15px" }}
              value={selectedMonth}
              onChange={e => setSelectedMonth(e.target.value)}
            />
          </Field>

          <div>
            <button
              className="primary"
              onClick={handleGenerateReport}
              disabled={isGenerating}
              style={{ width: "100%", minHeight: "48px", fontSize: "15px", display: "flex", alignItems: "center", justifyContent: "center", gap: "8px" }}
            >
              <Icons.FileText size={18} /> {isGenerating ? "Generating Report..." : "Generate PDF Report"}
            </button>
          </div>
        </div>
      </Card>

      {/* Generated Report Success Dialog */}
      {generatedResult && !showPreviewModal && (
        <Modal onClose={() => setGeneratedResult(null)} title="Report Generated Successfully">
          <div style={{ textAlign: "center", padding: "10px 0" }}>
            <div style={{ width: "56px", height: "56px", borderRadius: "16px", background: "var(--brand-bg, #e5f7f0)", color: "var(--brand, #087f5b)", display: "grid", placeItems: "center", margin: "0 auto 12px" }}>
              <Icons.FileCheck size={32} />
            </div>

            <h3 style={{ margin: "0 0 4px", fontSize: "18px" }}>{generatedResult.monthName} Report</h3>
            <p style={{ margin: "0 0 16px", color: "var(--text-muted, #667066)", fontSize: "13px", overflowWrap: "anywhere" }}>
              File: <b>{generatedResult.filename}</b>
            </p>

            <div className="report-quick-stats-grid">
              <div className="report-quick-stat" style={{ padding: "10px 12px", borderRadius: "10px" }}>
                <small style={{ display: "block", fontSize: "11px", fontWeight: 700 }}>INCOME</small>
                <b style={{ color: "var(--income, #0f9f6e)", fontSize: "15px" }}>{money(generatedResult.income)}</b>
              </div>
              <div className="report-quick-stat" style={{ padding: "10px 12px", borderRadius: "10px" }}>
                <small style={{ display: "block", fontSize: "11px", fontWeight: 700 }}>EXPENSE</small>
                <b style={{ color: "var(--expense, #ef4444)", fontSize: "15px" }}>{money(generatedResult.expense)}</b>
              </div>
              <div className="report-quick-stat" style={{ padding: "10px 12px", borderRadius: "10px" }}>
                <small style={{ display: "block", fontSize: "11px", fontWeight: 700 }}>SAVINGS</small>
                <b style={{ color: generatedResult.savings >= 0 ? "var(--income, #0f9f6e)" : "var(--expense, #ef4444)", fontSize: "15px" }}>
                  {money(generatedResult.savings)}
                </b>
              </div>
            </div>

            <div className="report-quick-actions-grid">
              <button
                type="button"
                className="secondary"
                onClick={() => setShowPreviewModal(true)}
                style={{ display: "flex", alignItems: "center", justifyContent: "center", gap: "6px", minHeight: "46px" }}
              >
                <Icons.Eye size={18} /> Preview Statement
              </button>

              <button className="primary" onClick={handleDownload} style={{ minHeight: "46px" }}>
                <Icons.Download size={18} /> Download / Save
              </button>
            </div>

            <div style={{ display: "flex", gap: "10px", marginTop: "10px" }}>
              <button className="secondary" style={{ flex: 1, minHeight: "44px" }} onClick={handleShare}>
                <Icons.Share2 size={16} /> Share Report
              </button>
              <button className="secondary" style={{ flex: 1, minHeight: "44px" }} onClick={() => setGeneratedResult(null)}>
                Close
              </button>
            </div>
          </div>
        </Modal>
      )}

      {/* Full Screen / Responsive Financial Statement Preview Modal */}
      {showPreviewModal && generatedResult && (
        <ReportStatementModal
          result={generatedResult}
          money={money}
          userName={userName}
          currencyCode={currencyCode}
          onDownload={handleDownload}
          onShare={handleShare}
          onOpenPDF={handleOpenPDF}
          onClose={() => setShowPreviewModal(false)}
        />
      )}
    </>
  );
}

// ----------------------------------------------------
// FINANCIAL ANALYTICS
// ----------------------------------------------------
function Analytics({ tx, month, setMonth, money }) {
  const mt = tx.filter(x => x.date && x.date.startsWith(month));
  const by = Object.entries(
    mt
      .filter(x => x.type === "expense")
      .reduce((a, x) => ((a[x.category] = (a[x.category] || 0) + Number(x.amount)), a), {})
  ).map(([name, value]) => ({ name, value }));

  const months = [...Array(6)].map((_, i) => {
    const d = new Date();
    d.setMonth(d.getMonth() - 5 + i);
    const k = d.toISOString().slice(0, 7);
    return {
      name: k.slice(5) + "/" + k.slice(2, 4),
      income: tx.filter(x => x.date && x.date.startsWith(k) && x.type === "income").reduce((s, x) => s + Number(x.amount), 0),
      expense: tx.filter(x => x.date && x.date.startsWith(k) && x.type === "expense").reduce((s, x) => s + Number(x.amount), 0)
    };
  });

  const colors = ["#16a34a", "#f97316", "#ef4444", "#3b82f6", "#8b5cf6", "#eab308", "#06b6d4", "#ec4899"];

  return (
    <>
      <div className="monthpick">
        <label>
          Select Analytics Month:
          <input type="month" value={month} onChange={e => setMonth(e.target.value)} />
        </label>
      </div>

      <div className="grid2">
        <Card>
          <h3>Expense by category ({month})</h3>
          <div className="chart">
            <ResponsiveContainer>
              <PieChart>
                <Pie data={by} dataKey="value" nameKey="name" outerRadius={100} label>
                  {by.map((_, i) => (
                    <Cell key={i} fill={colors[i % colors.length]} />
                  ))}
                </Pie>
                <Tooltip formatter={v => money(v)} />
              </PieChart>
            </ResponsiveContainer>
          </div>
          {by.map((x, i) => (
            <div className="legendrow" key={x.name}>
              <i style={{ background: colors[i % colors.length] }} />
              <span>{x.name}</span>
              <b>{money(x.value)}</b>
            </div>
          ))}
          {!by.length && <Empty text="No expenses recorded for this month." />}
        </Card>

        <Card>
          <h3>Income vs Expense (6 Months)</h3>
          <div className="chart">
            <ResponsiveContainer>
              <BarChart data={months}>
                <CartesianGrid strokeDasharray="3 3" />
                <XAxis dataKey="name" />
                <YAxis />
                <Tooltip formatter={v => money(v)} />
                <Legend />
                <Bar dataKey="income" fill="#16a34a" name="Income" />
                <Bar dataKey="expense" fill="#ef4444" name="Expense" />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </Card>
      </div>
    </>
  );
}

// ----------------------------------------------------
// ENHANCED MONTHLY BUDGETS (AUTOMATIC CATEGORY TRACKING)
// ----------------------------------------------------
function Budgets({ data, setData, notify, money, month, setMonth }) {
  const [showAddModal, setShowAddModal] = useState(false);
  const [editingBudget, setEditingBudget] = useState(null);
  const [selectedCat, setSelectedCat] = useState("Food");
  const [budgetAmount, setBudgetAmount] = useState("");
  const [showCalc, setShowCalc] = useState(false);

  // Available categories list
  const catList = useMemo(() => {
    const defaultCats = DEFAULT_EXPENSE_CATS.map(c => c.name);
    const customCats = (data.categories || []).filter(c => typeof c === "string" || c.type === "expense").map(c => typeof c === "string" ? c : c.name);
    return [...new Set([...defaultCats, ...customCats])];
  }, [data.categories]);

  // Expenses strictly for active month
  const monthExpenses = useMemo(() => {
    return (data.transactions || []).filter(x => x.type === "expense" && x.date && x.date.startsWith(month));
  }, [data.transactions, month]);

  // Dynamic category spent calculation
  const getCategorySpent = catName => {
    return monthExpenses
      .filter(x => x.category === catName)
      .reduce((s, x) => s + Number(x.amount), 0);
  };

  // Active budgets for the month
  const activeBudgets = useMemo(() => {
    return (data.budgets || []).map(b => {
      const spent = getCategorySpent(b.category);
      const limit = Number(b.amount) || 1;
      const remaining = limit - spent;
      const percent = Math.round((spent / limit) * 100);
      return {
        ...b,
        spent,
        remaining,
        percent
      };
    });
  }, [data.budgets, monthExpenses]);

  // Overall totals
  const totalBudget = activeBudgets.reduce((s, b) => s + Number(b.amount), 0);
  const totalSpent = activeBudgets.reduce((s, b) => s + b.spent, 0);
  const totalRemaining = totalBudget - totalSpent;
  const overallPercent = totalBudget > 0 ? Math.round((totalSpent / totalBudget) * 100) : 0;

  const handleOpenAdd = () => {
    setEditingBudget(null);
    setSelectedCat(catList[0] || "Food");
    setBudgetAmount("");
    setShowAddModal(true);
  };

  const handleOpenEdit = b => {
    setEditingBudget(b);
    setSelectedCat(b.category);
    setBudgetAmount(String(b.amount));
    setShowAddModal(true);
  };

  const handleSaveBudget = e => {
    e.preventDefault();
    const evalRes = parseAndEvaluateAmount(budgetAmount);
    if (!evalRes.valid || evalRes.result === null || evalRes.result <= 0) {
      return alert(evalRes.error || "Please enter a valid budget amount");
    }
    const val = evalRes.result;

    if (editingBudget) {
      setData(d => ({
        ...d,
        budgets: (d.budgets || []).map(b => (b.id === editingBudget.id ? { ...b, category: selectedCat, amount: val, month } : b))
      }));
      notify(`Budget for ${selectedCat} updated`);
    } else {
      // If budget already exists for this category, update it
      const exists = (data.budgets || []).some(b => b.category === selectedCat);
      if (exists) {
        setData(d => ({
          ...d,
          budgets: (d.budgets || []).map(b => (b.category === selectedCat ? { ...b, amount: val, month } : b))
        }));
        notify(`Budget limit for ${selectedCat} updated`);
      } else {
        const newBudget = {
          id: uid(),
          category: selectedCat,
          amount: val,
          month
        };
        setData(d => ({
          ...d,
          budgets: [...(d.budgets || []), newBudget]
        }));
        notify(`Budget for ${selectedCat} created`);
      }
    }

    setShowAddModal(false);
  };

  const handleDeleteBudget = id => {
    if (confirm("Delete this budget limit? Your expenses will not be deleted.")) {
      setData(d => ({
        ...d,
        budgets: (d.budgets || []).filter(b => b.id !== id)
      }));
      notify("Budget deleted");
    }
  };

  return (
    <>
      {/* Month Picker & Header */}
      <div className="monthpick" style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "16px", flexWrap: "wrap", gap: "10px" }}>
        <label style={{ display: "flex", alignItems: "center", gap: "8px" }}>
          <span>Budget Month:</span>
          <input type="month" value={month} onChange={e => setMonth(e.target.value)} />
        </label>
        <button
          className="primary"
          style={{ fontSize: "13px", padding: "8px 14px", minHeight: "38px", display: "inline-flex", alignItems: "center", gap: "6px" }}
          onClick={handleOpenAdd}
        >
          <Icons.Plus size={16} /> New Budget
        </button>
      </div>

      {/* Monthly Budget Summary Banner */}
      <div className="budget-summary-banner">
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", flexWrap: "wrap", gap: "10px" }}>
          <div>
            <span style={{ fontSize: "12px", letterSpacing: "0.8px", textTransform: "uppercase", opacity: 0.9, fontWeight: 700 }}>
              MONTHLY BUDGET OVERVIEW ({getMonthYearLabel(month)})
            </span>
            <h2 style={{ fontSize: "28px", fontWeight: 800, margin: "4px 0 0", color: "#fff" }}>
              {money(totalSpent)} <small style={{ fontSize: "16px", opacity: 0.85 }}>of {money(totalBudget)}</small>
            </h2>
          </div>
          <div style={{ background: "rgba(255,255,255,0.2)", padding: "6px 12px", borderRadius: "10px", fontSize: "13px", fontWeight: 800 }}>
            {overallPercent}% Used
          </div>
        </div>

        <div className="bar" style={{ marginTop: "14px", height: "10px", background: "rgba(255,255,255,0.25)" }}>
          <i
            style={{
              width: `${Math.min(100, overallPercent)}%`,
              background: overallPercent >= 100 ? "#ef4444" : overallPercent >= 80 ? "#f59e0b" : "#ffffff",
              boxShadow: "0 0 10px rgba(255,255,255,0.5)"
            }}
          />
        </div>

        <div className="budget-kpi-grid">
          <div className="budget-kpi-box">
            <small>TOTAL BUDGET</small>
            <b>{money(totalBudget)}</b>
          </div>
          <div className="budget-kpi-box">
            <small>TOTAL SPENT</small>
            <b>{money(totalSpent)}</b>
          </div>
          <div className="budget-kpi-box">
            <small>{totalRemaining >= 0 ? "REMAINING" : "OVERSPENT"}</small>
            <b style={{ color: totalRemaining >= 0 ? "#ffffff" : "#fca5a5" }}>
              {money(Math.abs(totalRemaining))}
            </b>
          </div>
        </div>
      </div>

      {/* Add / Edit Budget Modal */}
      {showAddModal && (
        <Modal onClose={() => setShowAddModal(false)} title={editingBudget ? "Edit Category Budget" : "Create Category Budget"}>
          <form onSubmit={handleSaveBudget} className="form">
            <Field label="Expense Category">
              <select
                value={selectedCat}
                onChange={e => setSelectedCat(e.target.value)}
                disabled={!!editingBudget}
              >
                {catList.map(c => (
                  <option key={c}>{c}</option>
                ))}
              </select>
            </Field>

            <SmartAmountInput
              value={budgetAmount}
              onChange={setBudgetAmount}
              type="expense"
              label="Monthly Budget Limit"
              required
              autoFocus
            />

            <p style={{ fontSize: "12px", color: "var(--text-muted, #7b857b)", margin: "8px 0 16px" }}>
              💡 Every expense recorded in <b>{selectedCat}</b> automatically counts toward this budget.
            </p>

            <div style={{ display: "flex", gap: "10px", justifyContent: "flex-end" }}>
              <button type="button" className="secondary" onClick={() => setShowAddModal(false)}>
                Cancel
              </button>
              <button type="submit" className="primary">
                {editingBudget ? "Update Budget" : "Save Budget"}
              </button>
            </div>
          </form>
        </Modal>
      )}

      {/* Category Budgets Grid */}
      <div className="cardsgrid">
        {activeBudgets.map(b => {
          const isOver = b.spent > b.amount;
          const isNear = !isOver && b.percent >= 80;
          return (
            <div key={b.id} className="budget-card-new">
              <div className="cardhead" style={{ marginBottom: "6px" }}>
                <div style={{ display: "flex", alignItems: "center", gap: "8px" }}>
                  <h3 style={{ margin: 0, fontSize: "16px" }}>{b.category}</h3>
                </div>
                <div style={{ display: "flex", gap: "4px" }}>
                  <button title="Edit Budget" onClick={() => handleOpenEdit(b)} className="iconbtn" style={{ width: "32px", height: "32px" }}>
                    <Icons.Pencil size={15} />
                  </button>
                  <button title="Delete Budget" onClick={() => handleDeleteBudget(b.id)} className="iconbtn" style={{ width: "32px", height: "32px" }}>
                    <Icons.Trash2 size={15} />
                  </button>
                </div>
              </div>

              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline" }}>
                <b style={{ fontSize: "18px" }}>{money(b.spent)}</b>
                <span style={{ fontSize: "13px", color: "var(--text-muted, #7b857b)" }}>limit {money(b.amount)}</span>
              </div>

              <div className="bar" style={{ height: "8px", margin: "4px 0" }}>
                <i
                  className={isOver ? "danger" : isNear ? "warning" : ""}
                  style={{ width: `${Math.min(100, b.percent)}%` }}
                />
              </div>

              <div>
                <span className={`budget-status-pill ${isOver ? "danger" : isNear ? "warning" : "normal"}`}>
                  {isOver
                    ? `⚠️ Exceeded by ${money(b.spent - b.amount)} (${b.percent}%)`
                    : isNear
                    ? `⚠️ ${money(b.remaining)} remaining (${b.percent}% - near limit)`
                    : `✓ ${money(b.remaining)} remaining (${b.percent}%)`}
                </span>
              </div>
            </div>
          );
        })}
      </div>

      {!activeBudgets.length && (
        <Empty text="No budgets set up yet. Tap '+ New Budget' to set limits for Shopping, Food, Travel, etc." />
      )}
    </>
  );
}

// ----------------------------------------------------
// ENHANCED SAVINGS & GOALS TRACKER
// ----------------------------------------------------
function Goals({ data, setData, notify, money }) {
  const [selectedPeriod, setSelectedPeriod] = useState("3m"); // "thisMonth", "3m", "6m", "year", "all"
  const [showAddGoalModal, setShowAddGoalModal] = useState(false);
  const [editingGoal, setEditingGoal] = useState(null);
  const [goalName, setGoalName] = useState("");
  const [goalTarget, setGoalTarget] = useState("");
  const [goalSaved, setGoalSaved] = useState("");
  const [goalCategory, setGoalCategory] = useState("General");
  const [goalIcon, setGoalIcon] = useState("🎯");
  const [goalTargetDate, setGoalTargetDate] = useState("");
  const [showGoalCalc, setShowGoalCalc] = useState(false);

  // Add Savings Modal State
  const [contributeGoal, setContributeGoal] = useState(null);
  const [contribAmount, setContribAmount] = useState("");
  const [contribNote, setContribNote] = useState("");
  const [showContribCalc, setShowContribCalc] = useState(false);

  const tx = data.transactions || [];
  const currentMonthStr = today().slice(0, 7);

  // This Month Savings Calculation: Savings = Total Income - Total Expenses
  const thisMonthIncome = tx.filter(x => x.type === "income" && x.date && x.date.startsWith(currentMonthStr)).reduce((s, x) => s + Number(x.amount), 0);
  const thisMonthExpense = tx.filter(x => x.type === "expense" && x.date && x.date.startsWith(currentMonthStr)).reduce((s, x) => s + Number(x.amount), 0);
  const thisMonthSavings = thisMonthIncome - thisMonthExpense;
  const thisMonthSavingsRate = thisMonthIncome > 0 ? Math.round((Math.max(0, thisMonthSavings) / thisMonthIncome) * 100) : 0;

  // Historical Savings per Month
  const savingsHistory = useMemo(() => {
    const monthMap = {};
    for (const t of tx) {
      if (!t.date) continue;
      const m = t.date.slice(0, 7);
      if (!monthMap[m]) monthMap[m] = { income: 0, expense: 0 };
      if (t.type === "income") monthMap[m].income += Number(t.amount);
      if (t.type === "expense") monthMap[m].expense += Number(t.amount);
    }

    const months = Object.keys(monthMap).sort().reverse();
    let filteredMonths = months;

    if (selectedPeriod === "thisMonth") {
      filteredMonths = months.filter(m => m === currentMonthStr);
    } else if (selectedPeriod === "3m") {
      filteredMonths = months.slice(0, 3);
    } else if (selectedPeriod === "6m") {
      filteredMonths = months.slice(0, 6);
    } else if (selectedPeriod === "year") {
      const thisYear = currentMonthStr.slice(0, 4);
      filteredMonths = months.filter(m => m.startsWith(thisYear));
    }

    return filteredMonths.map(m => {
      const inc = monthMap[m]?.income || 0;
      const exp = monthMap[m]?.expense || 0;
      const sav = inc - exp;
      const rate = inc > 0 ? Math.round((Math.max(0, sav) / inc) * 100) : 0;
      return {
        month: m,
        monthName: getMonthYearLabel(m),
        income: inc,
        expense: exp,
        savings: sav,
        rate
      };
    });
  }, [tx, selectedPeriod, currentMonthStr]);

  const EMOJI_OPTIONS = ["🎯", "💻", "✈️", "🚗", "🏠", "📱", "🎓", "💍", "🏖️", "💰", "🏆", "🚲", "🎸", "⌚", "🎮", "🛡️"];

  const handleOpenCreateGoal = () => {
    setEditingGoal(null);
    setGoalName("");
    setGoalTarget("");
    setGoalSaved("");
    setGoalCategory("General");
    setGoalIcon("🎯");
    setGoalTargetDate("");
    setShowAddGoalModal(true);
  };

  const handleOpenEditGoal = g => {
    setEditingGoal(g);
    setGoalName(g.name);
    setGoalTarget(String(g.target));
    setGoalSaved(String(g.saved || 0));
    setGoalCategory(g.category || "General");
    setGoalIcon(g.icon || "🎯");
    setGoalTargetDate(g.targetDate || "");
    setShowAddGoalModal(true);
  };

  const handleSaveGoal = e => {
    e.preventDefault();
    const evalRes = parseAndEvaluateAmount(goalTarget);
    if (!evalRes.valid || evalRes.result === null || evalRes.result <= 0) {
      return alert(evalRes.error || "Please enter a valid target amount");
    }
    const targetVal = evalRes.result;
    const savedVal = Number(goalSaved) || 0;
    if (!goalName.trim()) return alert("Please enter a goal name");

    if (editingGoal) {
      setData(d => ({
        ...d,
        goals: (d.goals || []).map(g =>
          g.id === editingGoal.id
            ? {
                ...g,
                name: goalName.trim(),
                target: targetVal,
                saved: savedVal,
                category: goalCategory.trim() || "General",
                icon: goalIcon,
                targetDate: goalTargetDate
              }
            : g
        )
      }));
      notify(`Goal "${goalName}" updated`);
    } else {
      const newGoal = {
        id: uid(),
        name: goalName.trim(),
        target: targetVal,
        saved: savedVal,
        category: goalCategory.trim() || "General",
        icon: goalIcon,
        targetDate: goalTargetDate,
        createdAt: today(),
        contributions: savedVal > 0 ? [{ id: uid(), amount: savedVal, date: today(), note: "Initial savings" }] : []
      };
      setData(d => ({
        ...d,
        goals: [...(d.goals || []), newGoal]
      }));
      notify(`Goal "${goalName}" created!`);
    }

    setShowAddGoalModal(false);
  };

  const handleDeleteGoal = id => {
    if (confirm("Delete this savings goal?")) {
      setData(d => ({
        ...d,
        goals: (d.goals || []).filter(g => g.id !== id)
      }));
      notify("Goal removed");
    }
  };

  const handleAddContribution = e => {
    e.preventDefault();
    const evalRes = parseAndEvaluateAmount(contribAmount);
    if (!evalRes.valid || evalRes.result === null || evalRes.result <= 0) {
      return alert(evalRes.error || "Please enter a valid contribution amount");
    }
    const val = evalRes.result;
    if (!contributeGoal) return;

    const newContrib = {
      id: uid(),
      amount: val,
      date: today(),
      note: contribNote.trim() || "Savings added"
    };

    setData(d => ({
      ...d,
      goals: (d.goals || []).map(g =>
        g.id === contributeGoal.id
          ? {
              ...g,
              saved: (Number(g.saved) || 0) + val,
              contributions: [newContrib, ...(g.contributions || [])]
            }
          : g
      )
    }));

    notify(`Added ${money(val)} to ${contributeGoal.name}!`);
    setContributeGoal(null);
    setContribAmount("");
    setContribNote("");
  };

  return (
    <>
      {/* Purpose & Disclaimer Banner */}
      <div className="savings-disclaimer">
        <Icons.ShieldCheck size={20} style={{ flexShrink: 0 }} />
        <span>
          <b>Kharcha Book Savings & Goals:</b> Tracks your savings progress and planning. It does NOT hold, transfer, or store real money.
        </span>
      </div>

      {/* This Month Savings Summary Card */}
      <Card style={{ padding: "20px" }}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "12px" }}>
          <div>
            <h3 style={{ margin: 0, fontSize: "17px" }}>💰 This Month's Savings</h3>
            <small style={{ color: "var(--text-muted, #7b857b)" }}>{getMonthYearLabel(currentMonthStr)} Overview</small>
          </div>
          <div style={{ background: "var(--brand-bg, #e5f7f0)", color: "var(--brand, #087f5b)", padding: "4px 10px", borderRadius: "8px", fontWeight: 800, fontSize: "13px" }}>
            {thisMonthSavingsRate}% Savings Rate
          </div>
        </div>

        <div className="savings-kpi-grid">
          <div className="savings-kpi-card">
            <small>INCOME</small>
            <b style={{ color: "#0f9f6e" }}>{money(thisMonthIncome)}</b>
          </div>
          <div className="savings-kpi-card">
            <small>EXPENSES</small>
            <b style={{ color: "#ef4444" }}>{money(thisMonthExpense)}</b>
          </div>
          <div className="savings-kpi-card">
            <small>NET SAVED</small>
            <b style={{ color: thisMonthSavings >= 0 ? "#0f9f6e" : "#ef4444" }}>
              {money(thisMonthSavings)}
            </b>
          </div>
          <div className="savings-kpi-card">
            <small>SAVINGS RATE</small>
            <b style={{ color: thisMonthSavingsRate >= 20 ? "#0f9f6e" : "#f59e0b" }}>
              {thisMonthSavingsRate}%
            </b>
          </div>
        </div>
      </Card>

      {/* Target Savings Goals */}
      <div style={{ marginTop: "24px" }}>
        <div className="cardhead" style={{ marginBottom: "14px" }}>
          <div>
            <h3 style={{ fontSize: "18px", margin: 0 }}>🎯 My Goals</h3>
            <small style={{ color: "var(--text-muted, #7b857b)" }}>Track savings milestones and targets.</small>
          </div>
          <button
            className="primary"
            style={{ fontSize: "13px", padding: "8px 14px", minHeight: "38px", display: "inline-flex", alignItems: "center", gap: "6px" }}
            onClick={handleOpenCreateGoal}
          >
            <Icons.Plus size={16} /> New Goal
          </button>
        </div>

        <div className="cardsgrid">
          {(data.goals || []).map(g => {
            const savedAmt = Number(g.saved) || 0;
            const targetAmt = Number(g.target) || 1;
            const remaining = Math.max(0, targetAmt - savedAmt);
            const percent = Math.min(100, Math.round((savedAmt / targetAmt) * 100));
            const isCompleted = savedAmt >= targetAmt;

            return (
              <div key={g.id} className="goal-card-new">
                <div className="goal-head-row">
                  <div className="goal-icon-box">{g.icon || "🎯"}</div>
                  <div className="goal-info">
                    <h4>{g.name}</h4>
                    <span>{g.category || "General"} {g.targetDate ? `• Target: ${g.targetDate}` : ""}</span>
                  </div>
                  <div style={{ display: "flex", gap: "4px" }}>
                    <button title="Edit Goal" onClick={() => handleOpenEditGoal(g)} className="iconbtn" style={{ width: "32px", height: "32px" }}>
                      <Icons.Pencil size={14} />
                    </button>
                    <button title="Delete Goal" onClick={() => handleDeleteGoal(g.id)} className="iconbtn" style={{ width: "32px", height: "32px" }}>
                      <Icons.Trash2 size={14} />
                    </button>
                  </div>
                </div>

                <div className="goal-amounts-row">
                  <b>{money(savedAmt)}</b>
                  <span style={{ color: "var(--text-muted, #7b857b)" }}>of {money(targetAmt)}</span>
                </div>

                <div className="bar" style={{ height: "9px" }}>
                  <i
                    style={{
                      width: `${percent}%`,
                      background: isCompleted ? "linear-gradient(90deg, #10b981, #34d399)" : "linear-gradient(90deg, #0f9f6e, #10b981)"
                    }}
                  />
                </div>

                {isCompleted ? (
                  <div className="goal-completed-banner">
                    <span>🎉</span>
                    <span>Goal Completed! ({money(savedAmt)})</span>
                  </div>
                ) : (
                  <div style={{ display: "flex", justifyContent: "space-between", fontSize: "12.5px", color: "var(--text-muted, #7b857b)" }}>
                    <span><b>{money(remaining)}</b> remaining</span>
                    <span style={{ fontWeight: 700 }}>{percent}%</span>
                  </div>
                )}

                <div className="goal-actions-row">
                  <button
                    className="primary"
                    onClick={() => {
                      setContributeGoal(g);
                      setContribAmount("");
                      setContribNote("");
                    }}
                  >
                    <Icons.PlusCircle size={15} /> Add Savings
                  </button>
                </div>
              </div>
            );
          })}
        </div>

        {!(data.goals || []).length && (
          <Empty text="No goals created yet. Tap '+ New Goal' to save toward a Laptop, Trip, Emergency Fund, etc." />
        )}
      </div>

      {/* Savings History Breakdown */}
      <div style={{ marginTop: "28px" }}>
        <div className="cardhead" style={{ marginBottom: "12px" }}>
          <div>
            <h3 style={{ fontSize: "17px", margin: 0 }}>📊 Savings History</h3>
            <small style={{ color: "var(--text-muted, #7b857b)" }}>Monthly savings and savings rate performance.</small>
          </div>
        </div>

        <div className="chips" style={{ marginBottom: "14px" }}>
          {[
            ["thisMonth", "This Month"],
            ["3m", "Last 3 Months"],
            ["6m", "Last 6 Months"],
            ["year", "This Year"],
            ["all", "All Time"]
          ].map(([id, label]) => (
            <button
              key={id}
              className={selectedPeriod === id ? "chip active" : "chip"}
              onClick={() => setSelectedPeriod(id)}
            >
              {label}
            </button>
          ))}
        </div>

        <Card style={{ padding: "0", overflow: "hidden" }}>
          {savingsHistory.length > 0 ? (
            <div style={{ overflowX: "auto" }}>
              <table className="statement-table">
                <thead>
                  <tr>
                    <th>Month</th>
                    <th>Income</th>
                    <th>Expenses</th>
                    <th>Saved Amount</th>
                    <th style={{ textAlign: "right" }}>Savings Rate</th>
                  </tr>
                </thead>
                <tbody>
                  {savingsHistory.map(row => (
                    <tr key={row.month}>
                      <td style={{ fontWeight: 700 }}>{row.monthName}</td>
                      <td style={{ color: "#0f9f6e", fontWeight: 600 }}>{money(row.income)}</td>
                      <td style={{ color: "#ef4444", fontWeight: 600 }}>{money(row.expense)}</td>
                      <td style={{ fontWeight: 800, color: row.savings >= 0 ? "#0f9f6e" : "#ef4444" }}>
                        {row.savings >= 0 ? "+" : ""}{money(row.savings)}
                      </td>
                      <td style={{ textAlign: "right" }}>
                        <span className="statement-pill">
                          {row.rate}%
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <div style={{ padding: "24px", textAlign: "center", color: "var(--text-muted, #7b857b)" }}>
              No transaction history available for this period.
            </div>
          )}
        </Card>
      </div>

      {/* Add / Edit Goal Modal */}
      {showAddGoalModal && (
        <Modal onClose={() => setShowAddGoalModal(false)} title={editingGoal ? "Edit Savings Goal" : "Create New Savings Goal"}>
          <form onSubmit={handleSaveGoal} className="form">
            <Field label="Goal Name">
              <input
                placeholder="e.g. New Laptop, Vacation Trip, Emergency Fund"
                value={goalName}
                onChange={e => setGoalName(e.target.value)}
                required
                autoFocus
              />
            </Field>

            <Field label="Choose Goal Icon">
              <div className="emoji-picker-grid">
                {EMOJI_OPTIONS.map(em => (
                  <button
                    key={em}
                    type="button"
                    className={`emoji-btn ${goalIcon === em ? "active" : ""}`}
                    onClick={() => setGoalIcon(em)}
                  >
                    {em}
                  </button>
                ))}
              </div>
            </Field>

            <SmartAmountInput
              value={goalTarget}
              onChange={setGoalTarget}
              type="income"
              label="Target Amount"
              placeholder="e.g. 70000"
              required
            />

            <div className="formgrid">
              <Field label="Category / Milestone">
                <input
                  placeholder="e.g. Electronics, Travel, Education"
                  value={goalCategory}
                  onChange={e => setGoalCategory(e.target.value)}
                />
              </Field>
              <Field label="Target Date (Optional)">
                <input
                  type="date"
                  value={goalTargetDate}
                  onChange={e => setGoalTargetDate(e.target.value)}
                />
              </Field>
            </div>

            <div style={{ display: "flex", gap: "10px", marginTop: "18px", justifyContent: "flex-end" }}>
              <button type="button" className="secondary" onClick={() => setShowAddGoalModal(false)}>
                Cancel
              </button>
              <button type="submit" className="primary">
                {editingGoal ? "Update Goal" : "Create Goal"}
              </button>
            </div>
          </form>
        </Modal>
      )}

      {/* Add Savings Contribution Modal */}
      {contributeGoal && (
        <Modal onClose={() => setContributeGoal(null)} title={`Add Savings to ${contributeGoal.name}`}>
          <form onSubmit={handleAddContribution} className="form">
            <div style={{ padding: "12px 14px", background: "var(--card-subtle, #f8faf8)", borderRadius: "12px", border: "1px solid var(--border, #e5ebe5)", marginBottom: "16px" }}>
              <div style={{ display: "flex", justifyContent: "space-between", marginBottom: "4px" }}>
                <span style={{ fontSize: "13px", color: "var(--text-muted, #7b857b)" }}>Current Saved:</span>
                <b>{money(contributeGoal.saved || 0)}</b>
              </div>
              <div style={{ display: "flex", justifyContent: "space-between" }}>
                <span style={{ fontSize: "13px", color: "var(--text-muted, #7b857b)" }}>Target Amount:</span>
                <b>{money(contributeGoal.target)}</b>
              </div>
            </div>

            <SmartAmountInput
              value={contribAmount}
              onChange={setContribAmount}
              type="income"
              label="Savings Contribution Amount"
              placeholder="e.g. 5000"
              autoFocus
              required
            />

            <Field label="Note (Optional)">
              <input
                placeholder="e.g. Monthly salary savings, Gift money"
                value={contribNote}
                onChange={e => setContribNote(e.target.value)}
              />
            </Field>

            <p style={{ fontSize: "11.5px", color: "var(--text-muted, #7b857b)", margin: "8px 0 16px" }}>
              🔒 Savings contributions are tracked as planning goals and do not count as expense transactions.
            </p>

            <div style={{ display: "flex", gap: "10px", justifyContent: "flex-end" }}>
              <button type="button" className="secondary" onClick={() => setContributeGoal(null)}>
                Cancel
              </button>
              <button type="submit" className="primary">
                + Add Savings
              </button>
            </div>
          </form>
        </Modal>
      )}
    </>
  );
}

// ----------------------------------------------------
// KHATA & DEBTS TRACKER (WITH CALCULATOR & SETTLEMENT)
// ----------------------------------------------------
function DebtsView({ debts, setData, money, notify }) {
  const [person, setPerson] = useState("");
  const [amount, setAmount] = useState("");
  const [type, setType] = useState("lent");
  const [dueDate, setDueDate] = useState(today());
  const [notes, setNotes] = useState("");
  const [filter, setFilter] = useState("active");
  const [showAddCalc, setShowAddCalc] = useState(false);
  const [settlingDebt, setSettlingDebt] = useState(null);

  const addDebt = e => {
    e.preventDefault();
    if (!person.trim()) return alert("Please enter a person/contact name");
    const evalRes = parseAndEvaluateAmount(amount);
    if (!evalRes.valid || evalRes.result === null || evalRes.result <= 0) {
      return alert(evalRes.error || "Please enter a valid amount.");
    }
    const newDebt = {
      id: uid(),
      person: person.trim(),
      type,
      amount: evalRes.result,
      dueDate,
      notes: notes.trim(),
      settled: false,
      createdAt: today()
    };
    setData(d => ({ ...d, debts: [newDebt, ...(d.debts || [])] }));
    setPerson("");
    setAmount("");
    setNotes("");
    notify(type === "lent" ? "Lent record added" : "Borrowing record added");
  };

  const handleSettleRecord = (id, settledAmt, note) => {
    setData(d => ({
      ...d,
      debts: (d.debts || []).map(x =>
        x.id === id
          ? {
              ...x,
              settled: true,
              settledAt: today(),
              settledAmount: settledAmt,
              settleNote: note
            }
          : x
      )
    }));
    notify("Khata record marked as settled!");
  };

  const toggleSettleQuick = id => {
    setData(d => ({
      ...d,
      debts: (d.debts || []).map(x => (x.id === id ? { ...x, settled: !x.settled } : x))
    }));
    notify("Khata status updated");
  };

  const deleteDebt = id => {
    if (confirm("Delete this khata record?")) {
      setData(d => ({ ...d, debts: (d.debts || []).filter(x => x.id !== id) }));
      notify("Record deleted");
    }
  };

  const totalLent = (debts || []).filter(d => d.type === "lent" && !d.settled).reduce((s, d) => s + Number(d.amount), 0);
  const totalBorrowed = (debts || []).filter(d => d.type === "borrowed" && !d.settled).reduce((s, d) => s + Number(d.amount), 0);

  const filteredDebts = (debts || []).filter(d => {
    if (filter === "active") return !d.settled;
    if (filter === "settled") return d.settled;
    if (filter === "lent") return d.type === "lent" && !d.settled;
    if (filter === "borrowed") return d.type === "borrowed" && !d.settled;
    return true;
  });

  return (
    <>
      {/* 2 Clean Summary Cards (NO Net Khata) */}
      <div className="grid2" style={{ marginBottom: "18px" }}>
        <Stat title="Total Lent (To Receive)" value={money(totalLent)} icon={Icons.ArrowDownLeft} kind="income" />
        <Stat title="Total Borrowed (To Pay)" value={money(totalBorrowed)} icon={Icons.ArrowUpRight} kind="expense" />
      </div>

      <Card>
        <h3>Add Lent / Borrowed Record (Khata)</h3>
        <form onSubmit={addDebt} className="formgrid" style={{ marginTop: "12px" }}>
          <Field label="Person / Contact">
            <input placeholder="Name (e.g. Rahul, Store)" value={person} onChange={e => setPerson(e.target.value)} required />
          </Field>

          <Field label="Type">
            <select value={type} onChange={e => setType(e.target.value)}>
              <option value="lent">🟢 I Lent Money (They owe me)</option>
              <option value="borrowed">🔴 I Borrowed Money (I owe them)</option>
            </select>
          </Field>

          <div style={{ gridColumn: "1 / -1" }}>
            <SmartAmountInput
              value={amount}
              onChange={setAmount}
              type={type === "lent" ? "income" : "expense"}
              label={type === "lent" ? "Lent Amount (To Receive)" : "Borrowed Amount (To Pay)"}
              required
            />
          </div>

          <Field label="Due Date">
            <input type="date" value={dueDate} onChange={e => setDueDate(e.target.value)} />
          </Field>

          <Field label="Purpose / Note">
            <input placeholder="e.g. Dinner bill, Trip share" value={notes} onChange={e => setNotes(e.target.value)} />
          </Field>

          <button className="primary" style={{ gridColumn: "1 / -1", padding: "12px" }} type="submit">
            + Save Khata Record
          </button>
        </form>
      </Card>

      <div style={{ marginTop: "20px" }}>
        <div className="chips">
          {[
            ["active", "Pending"],
            ["all", "All Records"],
            ["lent", "Lent Only"],
            ["borrowed", "Borrowed Only"],
            ["settled", "Settled History"]
          ].map(([id, label]) => (
            <button className={filter === id ? "chip active" : "chip"} onClick={() => setFilter(id)} key={id}>
              {label}
            </button>
          ))}
        </div>

        <div className="cardsgrid">
          {filteredDebts.map(d => (
            <Card key={d.id} className={`debt-card ${d.type} ${d.settled ? "settled" : ""}`}>
              <div className="cardhead">
                <span className={`debt-badge ${d.settled ? "settled" : d.type}`}>
                  {d.settled ? "✓ Settled" : d.type === "lent" ? "You Lent" : "You Borrowed"}
                </span>
                <button title="Delete" onClick={() => deleteDebt(d.id)}>
                  <Icons.Trash2 size={16} />
                </button>
              </div>
              <h2 style={{ margin: "10px 0 4px", fontSize: "20px" }}>{money(d.amount)}</h2>
              <b style={{ fontSize: "14px", display: "block" }}>{d.person}</b>
              <small style={{ color: "var(--text-muted, #7b857b)", display: "block", marginTop: "4px" }}>
                Due: {d.dueDate} {d.notes ? `• ${d.notes}` : ""}
              </small>

              <div style={{ marginTop: "14px", display: "flex", gap: "8px" }}>
                {d.settled ? (
                  <button
                    className="secondary"
                    style={{ width: "100%", padding: "8px", fontSize: "12px" }}
                    onClick={() => toggleSettleQuick(d.id)}
                  >
                    Mark as Pending
                  </button>
                ) : (
                  <button
                    className="primary"
                    style={{ width: "100%", padding: "8px", fontSize: "12px", display: "flex", alignItems: "center", justifyContent: "center", gap: "6px" }}
                    onClick={() => setSettlingDebt(d)}
                  >
                    <Icons.CheckCircle size={15} /> Settle / Pay
                  </button>
                )}
              </div>
            </Card>
          ))}
        </div>
        {!filteredDebts.length && <Empty text="No khata or debt records in this filter." />}
      </div>

      {/* Settle Modal with Integrated Calculator */}
      {settlingDebt && (
        <SettleDebtModal
          debt={settlingDebt}
          money={money}
          onSettle={handleSettleRecord}
          onClose={() => setSettlingDebt(null)}
        />
      )}
    </>
  );
}

function SettleDebtModal({ debt, money, onSettle, onClose }) {
  const [settleAmount, setSettleAmount] = useState(String(debt.amount));
  const [note, setNote] = useState("");

  const handleSubmit = e => {
    e.preventDefault();
    const evalRes = parseAndEvaluateAmount(settleAmount);
    if (!evalRes.valid || evalRes.result === null || evalRes.result <= 0) {
      return alert(evalRes.error || "Please enter a valid settlement amount");
    }
    onSettle(debt.id, evalRes.result, note);
    onClose();
  };

  return (
    <Modal onClose={onClose} title="Settle Khata Record">
      <form onSubmit={handleSubmit} className="form">
        <div style={{ padding: "12px 14px", background: "var(--card-subtle, #f8faf8)", borderRadius: "12px", border: "1px solid var(--border, #e5ebe5)", marginBottom: "16px" }}>
          <div style={{ display: "flex", justifyContent: "space-between", marginBottom: "4px" }}>
            <span style={{ fontSize: "13px", color: "var(--text-muted, #7b857b)" }}>Contact:</span>
            <b>{debt.person}</b>
          </div>
          <div style={{ display: "flex", justifyContent: "space-between" }}>
            <span style={{ fontSize: "13px", color: "var(--text-muted, #7b857b)" }}>Record Type:</span>
            <span className={`debt-badge ${debt.type}`} style={{ fontSize: "11px" }}>
              {debt.type === "lent" ? "You Lent" : "You Borrowed"}
            </span>
          </div>
        </div>

        <SmartAmountInput
          value={settleAmount}
          onChange={setSettleAmount}
          type={debt.type === "lent" ? "income" : "expense"}
          label="Settlement Amount"
          autoFocus
          required
        />

        <Field label="Settlement Note (Optional)">
          <input
            placeholder="e.g. Paid via UPI, Cash settled"
            value={note}
            onChange={e => setNote(e.target.value)}
          />
        </Field>

        <div style={{ display: "flex", gap: "10px", marginTop: "20px" }}>
          <button type="button" className="secondary" style={{ flex: 1 }} onClick={onClose}>
            Cancel
          </button>
          <button type="submit" className="primary" style={{ flex: 1 }}>
            ✓ Confirm Settlement
          </button>
        </div>
      </form>
    </Modal>
  );
}

// ----------------------------------------------------
// CUSTOM CATEGORIES MANAGER
// ----------------------------------------------------
function CategoriesManager({ categories, setData, notify, tx }) {
  const [name, setName] = useState("");
  const [type, setType] = useState("expense");
  const [color, setColor] = useState("#0f9f6e");

  const colors = [
    "#0f9f6e", "#06b6d4", "#3b82f6", "#8b5cf6",
    "#ec4899", "#ef4444", "#f97316", "#f59e0b",
    "#10b981", "#6b7280"
  ];

  const addCategory = e => {
    e.preventDefault();
    if (!name.trim()) return;
    const exists = categories.some(
      c => (typeof c === "string" ? c : c.name).toLowerCase() === name.trim().toLowerCase() && (typeof c === "string" ? "expense" : c.type) === type
    );
    if (exists) {
      alert("This category already exists!");
      return;
    }
    const newCat = { name: name.trim(), type, color };
    setData(d => ({ ...d, categories: [...d.categories, newCat] }));
    setName("");
    notify("Category added");
  };

  const deleteCategory = catName => {
    const count = tx.filter(x => x.category === catName).length;
    if (count > 0 && !confirm(`Category "${catName}" is used in ${count} transaction(s). Still delete?`)) {
      return;
    }
    setData(d => ({
      ...d,
      categories: d.categories.filter(c => (typeof c === "string" ? c !== catName : c.name !== catName))
    }));
    notify("Category removed");
  };

  const expenseCats = categories.filter(c => (typeof c === "string" ? true : c.type === "expense"));
  const incomeCats = categories.filter(c => (typeof c === "string" ? false : c.type === "income"));

  return (
    <>
      <Card>
        <h3>Create Custom Category</h3>
        <form onSubmit={addCategory} className="formgrid" style={{ marginTop: "12px" }}>
          <Field label="Category Name">
            <input placeholder="e.g. Gym, Pet, Crypto" value={name} onChange={e => setName(e.target.value)} required />
          </Field>

          <Field label="Type">
            <select value={type} onChange={e => setType(e.target.value)}>
              <option value="expense">Expense Category</option>
              <option value="income">Income Category</option>
            </select>
          </Field>

          <div style={{ gridColumn: "1 / -1" }}>
            <span className="category-field-label" style={{ display: "block", fontSize: "12.5px", fontWeight: 700, marginBottom: "8px" }}>
              Tag Color
            </span>
            <div style={{ display: "flex", gap: "10px", flexWrap: "wrap" }}>
              {colors.map(c => (
                <button
                  type="button"
                  key={c}
                  onClick={() => setColor(c)}
                  style={{
                    width: "30px",
                    height: "30px",
                    borderRadius: "50%",
                    backgroundColor: c,
                    border: color === c ? "3px solid var(--text-primary, #111)" : "2px solid transparent"
                  }}
                />
              ))}
            </div>
          </div>

          <button className="primary" style={{ gridColumn: "1 / -1", padding: "12px" }} type="submit">
            + Add Category
          </button>
        </form>
      </Card>

      <div className="grid2" style={{ marginTop: "20px" }}>
        <Card>
          <h3>Expense Categories ({expenseCats.length})</h3>
          {expenseCats.map(c => {
            const catName = typeof c === "string" ? c : c.name;
            const catColor = typeof c === "string" ? "#0f9f6e" : c.color;
            const count = tx.filter(x => x.category === catName && x.type === "expense").length;
            return (
              <div className="category-item" key={catName}>
                <div className="category-tag">
                  <span className="category-color-dot" style={{ backgroundColor: catColor }} />
                  <span className="category-name">{catName}</span>
                  <small className="category-count">({count} tx)</small>
                </div>
                <button className="category-delete-btn" title="Delete Category" onClick={() => deleteCategory(catName)}>
                  <Icons.Trash2 size={16} />
                </button>
              </div>
            );
          })}
        </Card>

        <Card>
          <h3>Income Categories ({incomeCats.length})</h3>
          {incomeCats.map(c => {
            const catName = typeof c === "string" ? c : c.name;
            const catColor = typeof c === "string" ? "#10b981" : c.color;
            const count = tx.filter(x => x.category === catName && x.type === "income").length;
            return (
              <div className="category-item" key={catName}>
                <div className="category-tag">
                  <span className="category-color-dot" style={{ backgroundColor: catColor }} />
                  <span className="category-name">{catName}</span>
                  <small className="category-count">({count} tx)</small>
                </div>
                <button className="category-delete-btn" title="Delete Category" onClick={() => deleteCategory(catName)}>
                  <Icons.Trash2 size={16} />
                </button>
              </div>
            );
          })}
        </Card>
      </div>
    </>
  );
}

// ----------------------------------------------------
// SUBSCRIPTIONS & RECURRING TRANSACTIONS
// ----------------------------------------------------
function Recurring({ data, setData, notify, money, onLogPayment, categories = [] }) {
  const [tab, setTab] = useState("expense"); // "expense" (Subscriptions) or "income" (Recurring Income)
  const [name, setName] = useState("Netflix");
  const [amount, setAmount] = useState("649");
  const [category, setCategory] = useState("Entertainment");
  const [method, setMethod] = useState("UPI");
  const [frequency, setFrequency] = useState("Monthly");
  const [startDate, setStartDate] = useState(today());
  const [nextDueDate, setNextDueDate] = useState(() => calculateNextDueDate(today(), "Monthly"));

  // Auto-update next due date when start date or frequency changes
  const handleStartDateChange = newDate => {
    setStartDate(newDate);
    setNextDueDate(calculateNextDueDate(newDate, frequency));
  };

  const handleFrequencyChange = newFreq => {
    setFrequency(newFreq);
    setNextDueDate(calculateNextDueDate(startDate, newFreq));
  };

  const handleTabChange = newTab => {
    setTab(newTab);
    if (newTab === "expense") {
      setName("Netflix");
      setAmount("649");
      setCategory("Entertainment");
      setMethod("UPI");
    } else {
      setName("Salary");
      setAmount("30000");
      setCategory("Salary");
      setMethod("Bank Transfer");
    }
  };

  const presets = [
    { name: "Netflix", amount: "649", cat: "Entertainment", method: "UPI", freq: "Monthly" },
    { name: "Spotify", amount: "119", cat: "Entertainment", method: "UPI", freq: "Monthly" },
    { name: "Amazon Prime", amount: "299", cat: "Entertainment", method: "UPI", freq: "Monthly" },
    { name: "YouTube Premium", amount: "149", cat: "Entertainment", method: "UPI", freq: "Monthly" },
    { name: "Mobile Recharge", amount: "299", cat: "Recharge", method: "UPI", freq: "Monthly" },
    { name: "WiFi / Internet", amount: "799", cat: "Bills", method: "UPI", freq: "Monthly" },
    { name: "Gym Membership", amount: "1500", cat: "Health", method: "UPI", freq: "Monthly" },
    { name: "House Rent", amount: "12000", cat: "Rent", method: "Bank Transfer", freq: "Monthly" }
  ];

  const applyPreset = p => {
    setTab("expense");
    setName(p.name);
    setAmount(p.amount);
    setCategory(p.cat);
    setMethod(p.method);
    setFrequency(p.freq);
    setNextDueDate(calculateNextDueDate(startDate, p.freq));
  };

  const expenseCategories = useMemo(() => {
    const fromCats = (categories || []).filter(c => (typeof c === "object" ? c.type === "expense" : true)).map(c => typeof c === "object" ? c.name : c);
    return [...new Set([...fromCats, ...DEFAULT_EXPENSE_CATS.map(c => c.name)])];
  }, [categories]);

  const incomeCategories = useMemo(() => {
    const fromCats = (categories || []).filter(c => (typeof c === "object" ? c.type === "income" : true)).map(c => typeof c === "object" ? c.name : c);
    return [...new Set([...fromCats, ...DEFAULT_INCOME_CATS.map(c => c.name)])];
  }, [categories]);

  const activeCategories = tab === "expense" ? expenseCategories : incomeCategories;

  const handleSubmit = e => {
    e.preventDefault();
    const evalRes = parseAndEvaluateAmount(amount);
    if (!name.trim()) return alert("Please enter a name");
    if (!evalRes.valid || evalRes.result === null || evalRes.result <= 0) {
      return alert(evalRes.error || "Please enter a valid amount");
    }
    const num = evalRes.result;

    const newRecord = {
      id: uid(),
      type: tab, // Strictly "expense" for Subscriptions or "income" for Recurring Income
      name: name.trim(),
      amount: num,
      category: category || (tab === "expense" ? "Entertainment" : "Salary"),
      method: method || "UPI",
      frequency: frequency || "Monthly",
      startDate: startDate || today(),
      nextDueDate: nextDueDate || calculateNextDueDate(startDate, frequency),
      active: true,
      recurring: true
    };

    setData(d => ({
      ...d,
      recurring: [newRecord, ...(d.recurring || []).filter(x => x.id !== newRecord.id)]
    }));

    notify(`${tab === "expense" ? "Subscription" : "Recurring income"} added as ${tab.toUpperCase()}`);
    setAmount("");
  };

  const handlePay = r => {
    const txType = r.type === "income" ? "income" : "expense";
    // 1. Record transaction (strictly "expense" for subscriptions)
    onLogPayment({
      type: txType,
      amount: Number(r.amount),
      description: r.name,
      category: r.category || (txType === "expense" ? "Entertainment" : "Salary"),
      method: r.method || "UPI",
      paymentMethod: r.method || "UPI",
      date: today(),
      time: new Date().toTimeString().slice(0, 5),
      recurring: true,
      notes: `Recurring ${r.frequency} ${txType === "expense" ? "subscription payment" : "income"}`
    });

    // 2. Advance next due date
    const nextDue = advanceNextDueDate(r.nextDueDate || today(), r.frequency);
    setData(d => ({
      ...d,
      recurring: d.recurring.map(x => (x.id === r.id ? { ...x, nextDueDate: nextDue, lastPaid: today() } : x))
    }));

    notify(`Payment for ${r.name} logged as ${txType.toUpperCase()}!`);
  };

  const handleDelete = id => {
    if (confirm("Delete this recurring item?")) {
      setData(d => ({
        ...d,
        recurring: d.recurring.filter(x => x.id !== id)
      }));
      notify("Item removed");
    }
  };

  // Filter items for current tab
  const allRecurring = (data.recurring || []).map(r => ({
    ...r,
    type: r.type === "income" ? "income" : "expense" // default fallback
  }));

  const tabItems = allRecurring.filter(r => r.type === tab);

  // Overdue / Due today items
  const dueItems = allRecurring.filter(r => r.type === "expense" && r.nextDueDate && r.nextDueDate <= today());

  // Metrics
  const totalMonthlySubscriptions = allRecurring
    .filter(r => r.type === "expense")
    .reduce((sum, r) => {
      const amt = Number(r.amount) || 0;
      const f = (r.frequency || "Monthly").toLowerCase();
      if (f === "daily") return sum + amt * 30;
      if (f === "weekly") return sum + amt * 4.33;
      if (f === "yearly") return sum + amt / 12;
      return sum + amt;
    }, 0);

  return (
    <>
      {/* Due Today Alert Banner */}
      {dueItems.length > 0 && (
        <div className="alert-banner warning" style={{ marginBottom: "16px" }}>
          <div className="alert-content">
            <Icons.BellRing size={22} />
            <div>
              <b>{dueItems.length} Subscription{dueItems.length === 1 ? "" : "s"} Due for Payment</b>
              <small style={{ display: "block" }}>
                {dueItems.map(x => `${x.name} (${money(x.amount)})`).join(", ")}
              </small>
            </div>
          </div>
          <button
            className="primary"
            style={{ padding: "6px 14px", fontSize: "12px", minHeight: "36px" }}
            onClick={() => handlePay(dueItems[0])}
          >
            Pay {dueItems[0].name}
          </button>
        </div>
      )}

      {/* Subscriptions Overview Summary Cards */}
      <div className="stats" style={{ marginBottom: "16px" }}>
        <Card className="stat">
          <div className="staticon expense">
            <Icons.CalendarClock size={22} />
          </div>
          <div>
            <span>Monthly Subscriptions</span>
            <b>{money(Math.round(totalMonthlySubscriptions))} / mo</b>
          </div>
        </Card>
        <Card className="stat">
          <div className="staticon income">
            <Icons.Layers size={22} />
          </div>
          <div>
            <span>Active Subscriptions</span>
            <b>{allRecurring.filter(r => r.type === "expense").length} Active</b>
          </div>
        </Card>
      </div>

      {/* Mode Switcher Tabs */}
      <div className="sub-tabs">
        <button
          className={`sub-tab-btn ${tab === "expense" ? "active expense" : ""}`}
          onClick={() => handleTabChange("expense")}
        >
          <Icons.CreditCard size={18} /> Subscriptions (Expenses)
        </button>
        <button
          className={`sub-tab-btn ${tab === "income" ? "active income" : ""}`}
          onClick={() => handleTabChange("income")}
        >
          <Icons.TrendingUp size={18} /> Recurring Income
        </button>
      </div>

      {/* Add Subscription / Recurring Form */}
      <Card>
        <div className="cardhead">
          <div>
            <h3>{tab === "expense" ? "Add Subscription / Bill" : "Add Recurring Income"}</h3>
            <small>
              {tab === "expense"
                ? "Subscriptions (e.g. Netflix, Spotify, Rent, WiFi) are strictly recorded as Expenses."
                : "Recurring income (e.g. Salary, Freelance retainers) are recorded as Income."}
            </small>
          </div>
          <span className={`badge-tag ${tab}`}>
            ● STRICT {tab.toUpperCase()}
          </span>
        </div>

        {tab === "expense" && (
          <div style={{ marginTop: "12px" }}>
            <small style={{ color: "var(--text-muted, #667066)", display: "block", marginBottom: "6px" }}>Popular Subscriptions Quick Pick:</small>
            <div className="sub-presets">
              {presets.map(p => (
                <button key={p.name} type="button" className="sub-preset-chip" onClick={() => applyPreset(p)}>
                  + {p.name} ({money(p.amount)})
                </button>
              ))}
            </div>
          </div>
        )}

        <form onSubmit={handleSubmit} style={{ marginTop: "16px", display: "flex", flexDirection: "column", gap: "14px" }}>
          <Field label={tab === "expense" ? "Subscription Name" : "Income Source Name"}>
            <input
              value={name}
              onChange={e => setName(e.target.value)}
              placeholder={tab === "expense" ? "e.g. Netflix, Spotify, Rent, Mobile Recharge" : "e.g. Monthly Salary, Freelance Retainer"}
              required
            />
          </Field>

          <SmartAmountInput
            value={amount}
            onChange={setAmount}
            type={tab === "expense" ? "expense" : "income"}
            label="Recurring Amount"
            placeholder="e.g. 649"
            required
          />

          <div className="grid2">
            <Field label="Category">
              <select value={category} onChange={e => setCategory(e.target.value)}>
                {activeCategories.map(c => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
            </Field>

            <Field label="Payment Method">
              <select value={method} onChange={e => setMethod(e.target.value)}>
                {methods.map(m => (
                  <option key={m} value={m}>
                    {m}
                  </option>
                ))}
              </select>
            </Field>
          </div>

          <div className="grid3" style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(140px, 1fr))", gap: "12px" }}>
            <Field label="Frequency">
              <select value={frequency} onChange={e => handleFrequencyChange(e.target.value)}>
                <option value="Daily">Daily</option>
                <option value="Weekly">Weekly</option>
                <option value="Monthly">Monthly</option>
                <option value="Yearly">Yearly</option>
              </select>
            </Field>

            <Field label="Start Date">
              <input type="date" value={startDate} onChange={e => handleStartDateChange(e.target.value)} required />
            </Field>

            <Field label="Next Due Date">
              <input type="date" value={nextDueDate} onChange={e => setNextDueDate(e.target.value)} required />
            </Field>
          </div>

          <button
            className="primary"
            type="submit"
            style={{ minHeight: "48px", fontSize: "15px", display: "flex", alignItems: "center", justifyContent: "center", gap: "8px", marginTop: "6px" }}
          >
            <Icons.PlusCircle size={18} /> {tab === "expense" ? "Save Subscription (Expense)" : "Save Recurring Income"}
          </button>
        </form>
      </Card>

      {/* Subscriptions / Recurring List */}
      <div style={{ marginTop: "20px" }}>
        <h3 style={{ margin: "0 0 12px", fontSize: "17px" }}>
          {tab === "expense" ? "Active Subscriptions & Recurring Bills" : "Active Recurring Incomes"}
        </h3>

        {tabItems.map(r => {
          const isDue = r.nextDueDate && r.nextDueDate <= today();
          return (
            <div className="sub-card" key={r.id}>
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", flexWrap: "wrap", gap: "10px" }}>
                <div>
                  <div style={{ display: "flex", alignItems: "center", gap: "8px", flexWrap: "wrap", marginBottom: "4px" }}>
                    <b style={{ fontSize: "16px" }}>{r.name}</b>
                    <span className={`badge-tag ${r.type}`}>
                      {r.type === "expense" ? "EXPENSE" : "INCOME"}
                    </span>
                    <span className="badge-tag active">ACTIVE</span>
                    {isDue && <span className="badge-tag due">⚠️ DUE TODAY</span>}
                  </div>
                  <div style={{ fontSize: "18px", fontWeight: 800, color: r.type === "expense" ? "#ef4444" : "#0f9f6e", margin: "4px 0" }}>
                    {money(r.amount)} <span style={{ fontSize: "12.5px", fontWeight: 500, color: "var(--text-muted, #667066)" }}>/ {r.frequency.toLowerCase()}</span>
                  </div>
                </div>

                <div style={{ display: "flex", gap: "8px", alignItems: "center" }}>
                  <button
                    className="primary"
                    style={{ fontSize: "12.5px", padding: "8px 14px", minHeight: "38px", display: "inline-flex", alignItems: "center", gap: "6px" }}
                    title={r.type === "expense" ? "Record payment as Expense" : "Record payment as Income"}
                    onClick={() => handlePay(r)}
                  >
                    <Icons.CheckCircle2 size={15} /> {r.type === "expense" ? "Pay Expense" : "Receive Income"}
                  </button>
                  <button
                    className="secondary"
                    style={{ padding: "8px", minHeight: "38px", color: "#ef4444" }}
                    title="Delete Subscription"
                    onClick={() => handleDelete(r.id)}
                  >
                    <Icons.Trash2 size={16} />
                  </button>
                </div>
              </div>

              <div style={{ display: "flex", gap: "16px", flexWrap: "wrap", marginTop: "10px", fontSize: "12.5px", color: "var(--text-muted, #667066)", borderTop: "1px solid var(--border-subtle, #edf2ed)", paddingTop: "10px" }}>
                <span>📁 <b>{r.category}</b></span>
                <span>💳 <b>{r.method}</b></span>
                <span>📅 Next Due: <b>{formatShortDate(r.nextDueDate)}</b></span>
                <span>🏁 Started: <b>{formatShortDate(r.startDate)}</b></span>
              </div>
            </div>
          );
        })}

        {!tabItems.length && (
          <Empty
            text={
              tab === "expense"
                ? "No subscriptions or recurring bills added yet. Add Netflix, Rent, Mobile Recharge, etc. above!"
                : "No recurring income sources added yet. Add Salary, Freelance, Allowance, etc. above!"
            }
          />
        )}
      </div>
    </>
  );
}

// ----------------------------------------------------
// CALENDAR VIEW
// ----------------------------------------------------
function CalendarView({ tx, money, onViewReceipt }) {
  const [date, setDate] = useState(today());
  const list = tx.filter(x => x.date === date);

  return (
    <Card>
      <div className="monthpick">
        <label>
          Select date <input type="date" value={date} onChange={e => setDate(e.target.value)} />
        </label>
      </div>
      <h3>{date}</h3>
      {list.map(x => (
        <TxRow x={x} key={x.id} money={money} onViewReceipt={onViewReceipt} />
      ))}
      {!list.length && <Empty text="No transactions on this date." />}
    </Card>
  );
}

// ----------------------------------------------------
// RESTORE PREVIEW MODAL
// ----------------------------------------------------
function RestorePreviewModal({ candidate, onMerge, onReplace, onClose }) {
  if (!candidate) return null;
  const { sanitized, newTxCount, dupTxCount } = candidate;

  return (
    <Modal onClose={onClose} title="Restore Backup Preview">
      <div className="restore-preview">
        <div className="backup-meta-banner">
          <div>
            <b>{APP_NAME} Backup File</b>
            <small style={{ display: "block", color: "var(--text-muted, #667066)" }}>
              Exported: {sanitized.exportedAt ? formatShortDate(sanitized.exportedAt.slice(0, 10)) : "Unknown date"} • Version: {sanitized.appVersion || "2.0.0"}
            </small>
          </div>
          <span className="badge-tag income" style={{ fontWeight: 700 }}>VALID BACKUP</span>
        </div>

        <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "10px", margin: "16px 0" }}>
          <div className="preview-stat-card">
            <span style={{ fontSize: "12px", color: "var(--text-muted, #667066)" }}>Backup Transactions</span>
            <b style={{ fontSize: "18px", display: "block", margin: "2px 0" }}>{sanitized.transactions.length} total</b>
            <small style={{ color: "var(--brand, #0f9f6e)", fontWeight: 600 }}>{newTxCount} new • {dupTxCount} already present</small>
          </div>
          <div className="preview-stat-card">
            <span style={{ fontSize: "12px", color: "var(--text-muted, #667066)" }}>Other Data Items</span>
            <b style={{ fontSize: "18px", display: "block", margin: "2px 0" }}>
              {(sanitized.budgets?.length || 0) + (sanitized.goals?.length || 0) + (sanitized.debts?.length || 0) + (sanitized.recurring?.length || 0)} items
            </b>
            <small style={{ color: "var(--text-muted, #667066)" }}>
              {sanitized.budgets?.length || 0} budgets, {sanitized.goals?.length || 0} goals, {sanitized.recurring?.length || 0} subs
            </small>
          </div>
        </div>

        <div style={{ display: "flex", flexDirection: "column", gap: "12px", marginTop: "16px" }}>
          <button
            className="primary"
            style={{ padding: "12px", display: "flex", flexDirection: "column", alignItems: "flex-start", gap: "2px", textAlign: "left" }}
            onClick={() => onMerge(candidate)}
          >
            <b>1. Merge Data (Recommended)</b>
            <small style={{ opacity: 0.9 }}>
              Adds {newTxCount} new transactions without duplicating existing records. Keeps all your current data safe.
            </small>
          </button>

          <button
            className="secondary"
            style={{ padding: "12px", display: "flex", flexDirection: "column", alignItems: "flex-start", gap: "2px", textAlign: "left", border: "1px solid #fecaca", background: "#fef2f2", color: "#b91c1c" }}
            onClick={() => onReplace(candidate)}
          >
            <b>2. Replace All Existing Data</b>
            <small style={{ color: "#991b1b" }}>
              Replaces local data with backup. An automatic safety snapshot will be created before replacing.
            </small>
          </button>
        </div>

        <div style={{ display: "flex", justifyContent: "flex-end", marginTop: "16px" }}>
          <button className="textbtn" onClick={onClose} style={{ color: "var(--text-muted, #667066)" }}>
            Cancel / Abort
          </button>
        </div>
      </div>
    </Modal>
  );
}

// ----------------------------------------------------
// DANGER ZONE: 2-STEP RESET CONFIRMATION MODAL
// ----------------------------------------------------
function ResetConfirmationModal({ onConfirm, onExportBackupFirst, onClose }) {
  return (
    <Modal onClose={onClose} title="⚠️ Reset Kharcha Book">
      <div className="danger-modal-content">
        <p style={{ color: "#b91c1c", fontWeight: 700, fontSize: "14.5px", margin: "0 0 10px" }}>
          Are you sure you want to delete all financial data?
        </p>
        <p style={{ fontSize: "13px", color: "var(--text-secondary, #4b554b)", lineHeight: "1.5", margin: "0 0 16px" }}>
          This will permanently delete all transactions, budgets, savings goals, debts, and custom settings from this device.
        </p>

        <div style={{ display: "flex", flexDirection: "column", gap: "10px" }}>
          <button
            className="secondary"
            onClick={onExportBackupFirst}
            style={{ padding: "12px", display: "flex", alignItems: "center", justifyContent: "center", gap: "8px", fontWeight: 700 }}
          >
            <Icons.Download size={16} /> Export Safety Backup First
          </button>

          <button
            className="primary"
            style={{ background: "#dc2626", color: "#fff", padding: "12px", fontWeight: 700 }}
            onClick={onConfirm}
          >
            Permanently Delete Everything
          </button>

          <button
            className="textbtn"
            style={{ padding: "8px", textAlign: "center", color: "var(--text-muted, #667066)" }}
            onClick={onClose}
          >
            Cancel
          </button>
        </div>
      </div>
    </Modal>
  );
}

// ----------------------------------------------------
// SETTINGS
// ----------------------------------------------------
function Settings({
  data,
  setData,
  exportJSON,
  exportCSV,
  onShowRestorePreview,
  onOpenResetModal,
  notify,
  onEditProfile,
  authUser,
  authRecoveryMode,
  onClearAuthRecovery,
  updateState,
  onCheckUpdates,
  onOpenUpdateModal,
  onDownloadUpdate,
  onCancelUpdateDownload,
  onInstallUpdate,
  onOpenUnknownSources
}) {
  const fileInputRef = useRef(null);

  const importFile = async e => {
    const f = e.target.files?.[0];
    if (!f) return;

    if (f.size > 25 * 1024 * 1024) {
      alert("File is too large (maximum 25MB allowed for backup file).");
      if (fileInputRef.current) fileInputRef.current.value = "";
      return;
    }

    try {
      const text = await readTextFile(f);
      if (!text || !text.trim()) {
        notify("The selected backup file is empty.");
        if (fileInputRef.current) fileInputRef.current.value = "";
        return;
      }

      const parsed = JSON.parse(text);
      const sanitized = validateAndSanitizeBackup(parsed);

      // Compute new vs duplicate transactions
      const existingSignatures = new Set((data.transactions || []).map(getTxSignature));
      const existingIds = new Set((data.transactions || []).map(x => x.id));

      let newTxCount = 0;
      let dupTxCount = 0;
      for (const t of sanitized.transactions) {
        const sig = getTxSignature(t);
        if (existingIds.has(t.id) || existingSignatures.has(sig)) {
          dupTxCount++;
        } else {
          newTxCount++;
        }
      }

      const candidate = {
        sanitized,
        newTxCount,
        dupTxCount
      };

      onShowRestorePreview(candidate);
    } catch (err) {
      console.error("Backup parse error:", err);
      notify("Invalid or corrupted backup file. Existing data was not modified.");
    } finally {
      if (fileInputRef.current) fileInputRef.current.value = "";
    }
  };

  const userName = data.user?.name || "Maan Patel";
  const userInitials = getInitials(userName);
  const lastBackup = data.settings?.lastBackup || "Never";

  return (
    <div className="settings">
      {/* Profile Card */}
      <Card className="admin-profile">
        <div className="profile-head">
          <div className="avatar large">{userInitials}</div>
          <div style={{ flex: 1 }}>
            <span className="eyebrow">ACCOUNT</span>
            <h2>{userName}</h2>
            <p>Administrator • Local device owner</p>
          </div>
          <button className="secondary" onClick={onEditProfile} style={{ display: "flex", gap: "6px", alignItems: "center" }}>
            <Icons.Pencil size={15} /> Edit Name
          </button>
        </div>
      </Card>

      {/* General Preferences */}
      <Card>
        <h3>Appearance & Currency</h3>
        <div className="settingrow">
          <div>
            <b>Currency</b>
            <small>Display currency across all screens.</small>
          </div>
          <select
            style={{ width: "180px" }}
            value={data.settings?.currency || "INR"}
            onChange={e => setData(d => ({ ...d, settings: { ...d.settings, currency: e.target.value } }))}
          >
            {CURRENCIES.map(c => (
              <option key={c.code} value={c.code}>
                {c.name}
              </option>
            ))}
          </select>
        </div>

        <div className="settingrow" style={{ marginTop: "12px" }}>
          <div>
            <b>Dark mode</b>
            <small>Switch between light and dark theme.</small>
          </div>
          <button
            className={"switch " + (data.settings?.dark ? "on" : "")}
            onClick={() => setData(d => ({ ...d, settings: { ...d.settings, dark: !d.settings.dark } }))}
          >
            <i />
          </button>
        </div>
      </Card>

      {/* Backup & Restore */}
      <Card>
        <h3>Backup & Restore</h3>
        <div className="settingbuttons">
          <button type="button" onClick={exportJSON}>
            <Icons.Download size={16} /> Export Backup
          </button>
          <button
            type="button"
            onClick={() => {
              if (fileInputRef.current) {
                fileInputRef.current.value = "";
                fileInputRef.current.click();
              }
            }}
          >
            <Icons.Upload size={16} /> Import Backup
          </button>
          <input
            ref={fileInputRef}
            type="file"
            className="file-hidden-input"
            accept={Capacitor.isNativePlatform() ? "*/*" : ".json,application/json,text/plain"}
            onChange={importFile}
          />
          <button type="button" onClick={exportCSV}>
            <Icons.FileSpreadsheet size={16} /> Export CSV
          </button>
        </div>

        <div style={{ marginTop: "14px", fontSize: "12.5px", color: "var(--text-muted, #667066)" }}>
          Last backup: <b>{lastBackup}</b>
        </div>

        <p className="privacy">
          🔒 <b>Your financial data stays on this device.</b> No cloud, no external servers, no tracking.
        </p>
      </Card>

      {/* Optional Supabase Online Account */}
      <AuthSection
        sessionUser={authUser}
        recoveryMode={authRecoveryMode}
        onClearRecovery={onClearAuthRecovery}
        notify={notify}
      />

      {/* Centralized APK Update System */}
      <UpdateSection
        updateState={updateState}
        onCheckNow={onCheckUpdates}
        onOpenModal={onOpenUpdateModal}
        onDownload={onDownloadUpdate}
        onCancelDownload={onCancelUpdateDownload}
        onInstall={onInstallUpdate}
        onOpenUnknownSources={onOpenUnknownSources}
      />

      {/* About Screen */}
      <Card>
        <div style={{ display: "flex", alignItems: "center", gap: "12px", marginBottom: "12px" }}>
          <div style={{ width: "48px", height: "48px", borderRadius: "14px", overflow: "hidden", boxShadow: "0 4px 12px rgba(15, 159, 110, 0.25)" }}>
            <img src="/logo.png" alt={APP_NAME} className="app-logo-img" />
          </div>
          <div>
            <h3 style={{ margin: 0, fontSize: "16px" }}>{APP_NAME}</h3>
            <p style={{ margin: "2px 0 0", color: "var(--text-muted, #667066)", fontSize: "13px" }}>
              Track your money. Control your future.
            </p>
          </div>
        </div>
        <div style={{ fontSize: "12px", color: "var(--text-muted, #7b857b)" }}>
          Version {APP_VERSION} • Production Offline Finance Engine
        </div>
      </Card>

      {/* Danger Zone */}
      <Card className="dangerbox">
        <h3>Danger Zone</h3>
        <p>Permanently delete all transactions, budgets, goals and settings from this device.</p>
        <button className="dangerbtn" onClick={onOpenResetModal}>
          Reset Application
        </button>
      </Card>
    </div>
  );
}

function Modal({ children, onClose, title }) {
  return (
    <div className="modalbg" onClick={onClose}>
      <div className="modal" onClick={e => e.stopPropagation()}>
        {title && (
          <div className="modal-header">
            <h2>{title}</h2>
            <button className="modal-close-icon" onClick={onClose}>
              <Icons.X size={18} />
            </button>
          </div>
        )}
        {children}
      </div>
    </div>
  );
}

function Empty({ text }) {
  return (
    <div className="empty">
      <Icons.Inbox />
      <b>{text}</b>
      <small>Start tracking your money to see it here.</small>
    </div>
  );
}

createRoot(document.getElementById("root")).render(<App />);