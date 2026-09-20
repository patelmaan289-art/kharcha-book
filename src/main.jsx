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
import "./styles.css";

const APP_VERSION = "2.0.0";
const GITHUB_REPO = "patelmaan289-art/vault-expense";
const KEY = "expence-manager-data-v1";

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
  { code: "INR", symbol: "₹", name: "Indian Rupee (INR)", locale: "en-IN" },
  { code: "USD", symbol: "$", name: "US Dollar (USD)", locale: "en-US" },
  { code: "EUR", symbol: "€", name: "Euro (EUR)", locale: "de-DE" },
  { code: "GBP", symbol: "£", name: "British Pound (GBP)", locale: "en-GB" },
  { code: "AED", symbol: "AED", name: "UAE Dirham (AED)", locale: "ar-AE" },
  { code: "JPY", symbol: "¥", name: "Japanese Yen (JPY)", locale: "ja-JP" },
  { code: "CAD", symbol: "CA$", name: "Canadian Dollar (CAD)", locale: "en-CA" },
  { code: "AUD", symbol: "A$", name: "Australian Dollar (AUD)", locale: "en-AU" }
];

const methods = ["Cash", "UPI", "Credit Card", "Debit Card", "Bank Transfer", "Net Banking", "Other"];
const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
const today = () => new Date().toISOString().slice(0, 10);

function formatCurrency(n, currencyCode = "INR") {
  const cur = CURRENCIES.find(c => c.code === currencyCode) || CURRENCIES[0];
  const val = Number(n) || 0;
  try {
    return new Intl.NumberFormat(cur.locale, {
      style: "currency",
      currency: cur.code,
      maximumFractionDigits: cur.code === "JPY" ? 0 : 0
    }).format(val);
  } catch {
    return `${cur.symbol} ${val.toLocaleString()}`;
  }
}

const seed = () => [
  { id: uid(), type: "income", amount: 12000, category: "Pocket Money", date: today(), time: "09:00", method: "UPI", description: "Monthly allowance", notes: "", sample: true },
  { id: uid(), type: "expense", amount: 350, category: "Food", date: today(), time: "13:10", method: "UPI", description: "Lunch with friends", notes: "Dominos", sample: true },
  { id: uid(), type: "expense", amount: 200, category: "Travel", date: today(), time: "18:20", method: "Cash", description: "Auto fare", notes: "", sample: true },
  { id: uid(), type: "expense", amount: 1200, category: "Shopping", date: today(), time: "16:00", method: "Debit Card", description: "T-shirt", notes: "Weekend sale", sample: true },
  { id: uid(), type: "expense", amount: 800, category: "Bills", date: today(), time: "10:30", method: "UPI", description: "Electricity", notes: "Monthly bill", sample: true }
];

function loadData() {
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (!parsed) return null;

    // Migrate old category structure if strings
    let cats = parsed.categories;
    if (!Array.isArray(cats) || typeof cats[0] === "string") {
      cats = [...DEFAULT_EXPENSE_CATS, ...DEFAULT_INCOME_CATS];
    }

    return {
      transactions: parsed.transactions || seed(),
      categories: cats,
      budgets: parsed.budgets || [],
      goals: parsed.goals || [],
      debts: parsed.debts || [],
      recurring: parsed.recurring || [],
      settings: {
        dark: false,
        currency: "INR",
        ...parsed.settings
      }
    };
  } catch {
    return null;
  }
}

// Image compression helper for receipt upload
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

function App() {
  const initial = loadData() || {
    transactions: seed(),
    categories: [...DEFAULT_EXPENSE_CATS, ...DEFAULT_INCOME_CATS],
    budgets: [],
    goals: [],
    debts: [
      { id: uid(), person: "Rahul Sharma", type: "lent", amount: 1500, dueDate: today(), notes: "Dinner split", settled: false },
      { id: uid(), person: "Aman Verma", type: "borrowed", amount: 500, dueDate: today(), notes: "Book purchase", settled: false }
    ],
    recurring: [
      { id: uid(), name: "Netflix Subscription", amount: 499, frequency: "Monthly", startDate: today(), category: "Entertainment" },
      { id: uid(), name: "Wi-Fi Fiber", amount: 799, frequency: "Monthly", startDate: today(), category: "Bills" }
    ],
    settings: { dark: false, currency: "INR" }
  };

  const [data, setData] = useState(initial);
  const [page, setPage] = useState("dashboard");
  const [toast, setToast] = useState("");
  const [editing, setEditing] = useState(null);
  const [selectedReceipt, setSelectedReceipt] = useState(null);
  const [showWhatsNew, setShowWhatsNew] = useState(false);
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState("all");
  const [month, setMonth] = useState(today().slice(0, 7));

  const cur = data.settings?.currency || "INR";
  const money = n => formatCurrency(n, cur);

  // Sync to local storage
  useEffect(() => {
    localStorage.setItem(KEY, JSON.stringify(data));
  }, [data]);

  // Dark mode & status bar
  useEffect(() => {
    document.documentElement.classList.toggle("dark", !!data.settings.dark);
    if (Capacitor.isNativePlatform()) {
      StatusBar.setStyle({ style: data.settings.dark ? Style.Dark : Style.Light }).catch(() => {});
      StatusBar.setBackgroundColor({ color: data.settings.dark ? "#111711" : "#ffffff" }).catch(() => {});
    }
  }, [data.settings.dark]);

  // Back button handling on Android
  useEffect(() => {
    if (Capacitor.isNativePlatform()) {
      const listener = CapApp.addListener("backButton", () => {
        if (selectedReceipt) {
          setSelectedReceipt(null);
        } else if (editing) {
          setEditing(null);
        } else if (showWhatsNew) {
          setShowWhatsNew(false);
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
  }, [page, editing, selectedReceipt, showWhatsNew]);

  // Service worker registration
  useEffect(() => {
    if (!Capacitor.isNativePlatform() && "serviceWorker" in navigator) {
      navigator.serviceWorker.register("/sw.js").catch(() => {});
    }
  }, []);

  const notify = text => setToast(text);
  useEffect(() => {
    if (toast) {
      const t = setTimeout(() => setToast(""), 2400);
      return () => clearTimeout(t);
    }
  }, [toast]);

  // Calculations
  const tx = data.transactions || [];
  const income = tx.filter(x => x.type === "income").reduce((s, x) => s + Number(x.amount), 0);
  const expense = tx.filter(x => x.type === "expense").reduce((s, x) => s + Number(x.amount), 0);
  const balance = income - expense;

  const monthTx = tx.filter(x => x.date && x.date.startsWith(month));
  const mExpense = monthTx.filter(x => x.type === "expense").reduce((s, x) => s + Number(x.amount), 0);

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

  // Action Handlers
  const addTx = t => {
    setData(d => ({ ...d, transactions: [{ ...t, id: uid() }, ...(d.transactions || [])] }));
    notify(t.type === "expense" ? "Expense added" : "Income added");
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

  const resetAll = () => {
    if (confirm("⚠️ This will permanently erase all local financial data, debts, and settings.")) {
      localStorage.removeItem(KEY);
      location.reload();
    }
  };

  const exportJSON = () => {
    const b = new Blob([JSON.stringify(data, null, 2)], { type: "application/json" });
    downloadFile(b, `expense-manager-backup-${today()}.json`);
    notify("Backup JSON exported");
  };

  const exportCSV = () => {
    const rows = [
      ["Type", "Amount", "Category", "Date", "Time", "Payment Method", "Description", "Notes", "Has Receipt"],
      ...tx.map(x => [
        x.type,
        x.amount,
        x.category,
        x.date,
        x.time,
        x.method,
        x.description,
        x.notes,
        x.receipt ? "Yes" : "No"
      ])
    ];
    const b = new Blob(
      [rows.map(r => r.map(v => `"${String(v ?? "").replaceAll('"', '""')}"`).join(",")).join("\n")],
      { type: "text/csv" }
    );
    downloadFile(b, `transactions-${today()}.csv`);
    notify("CSV exported");
  };

  const filtered = tx
    .filter(x => {
      const matchQuery = (x.category + " " + (x.description || "") + " " + (x.notes || ""))
        .toLowerCase()
        .includes(query.toLowerCase());
      const matchType = filter === "all" || x.type === filter;
      return matchQuery && matchType;
    })
    .sort((a, b) => b.date.localeCompare(a.date) || (b.time || "").localeCompare(a.time || ""));

  const navItems = [
    ["dashboard", "Dashboard", Icons.LayoutDashboard],
    ["transactions", "Transactions", Icons.Receipt],
    ["addExpense", "Add Expense", Icons.PlusCircle],
    ["addIncome", "Add Income", Icons.CircleDollarSign],
    ["analytics", "Analytics", Icons.BarChart3],
    ["reports", "PDF Statements", Icons.FileText],
    ["budgets", "Budgets & Limits", Icons.Target],
    ["debts", "Debts & Khata", Icons.Handshake],
    ["recurring", "Subscriptions", Icons.RefreshCw],
    ["categories", "Categories", Icons.Tags],
    ["goals", "Savings Goals", Icons.Trophy],
    ["calendar", "Calendar View", Icons.CalendarDays],
    ["settings", "Settings & App", Icons.Settings]
  ];

  return (
    <div className="app">
      {/* Sidebar Navigation */}
      <aside className="sidebar">
        <div className="brand">
          <div className="logo">
            <Icons.Wallet size={24} />
          </div>
          <div>
            <div style={{ display: "flex", alignItems: "center" }}>
              <b>Expense Vault</b>
              <span className="brand-badge">v{APP_VERSION}</span>
            </div>
            <small>Local & Private Finance</small>
          </div>
        </div>

        <div className="admin-card">
          <div className="avatar">MP</div>
          <div>
            <b>Maan Patel</b>
            <small>Owner & Administrator</small>
          </div>
        </div>

        <div className="nav-section-title">Menu</div>
        <nav>
          {navItems.map(([id, label, I]) => (
            <button className={page === id ? "active" : ""} onClick={() => setPage(id)} key={id}>
              <I size={18} />
              <span>{label}</span>
            </button>
          ))}
        </nav>

        <div className="sidefoot">
          <div>
            <span className="dot" /> Offline Mode
          </div>
          <button
            onClick={() => setShowWhatsNew(true)}
            style={{ fontSize: "11px", color: "#087f5b", fontWeight: 700 }}
          >
            What's New?
          </button>
        </div>
      </aside>

      {/* Main Container */}
      <main>
        <header>
          <button className="mobile-menu" onClick={() => setPage("dashboard")}>
            <Icons.Menu size={20} />
          </button>
          <div>
            <h1>{getPageTitle(page)}</h1>
            <p>100% On-device secure financial tracker</p>
          </div>
          <div className="admin-badge">
            <span className="avatar small">MP</span>
            <span>
              <b>Maan Patel</b>
              <small>Admin</small>
            </span>
          </div>
          <div className="header-actions">
            <span className="offline">● Offline Data</span>
            <button
              className="iconbtn"
              title="Toggle Theme"
              onClick={() => setData(d => ({ ...d, settings: { ...d.settings, dark: !d.settings.dark } }))}
            >
              {data.settings.dark ? <Icons.Sun size={19} /> : <Icons.Moon size={19} />}
            </button>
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
                    Spent {money(budgetAlerts[0].spent)} of {money(budgetAlerts[0].amount)} monthly limit.
                  </small>
                </div>
              </div>
              <button className="primary" style={{ padding: "6px 12px", fontSize: "12px" }} onClick={() => setPage("budgets")}>
                View Budgets
              </button>
            </div>
          )}

          {page === "dashboard" && (
            <Dashboard
              balance={balance}
              income={income}
              expense={expense}
              tx={tx}
              monthTx={monthTx}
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
            />
          )}

          {(page === "addExpense" || page === "addIncome") && (
            <TransactionForm
              type={page === "addExpense" ? "expense" : "income"}
              onSave={addTx}
              categories={data.categories || []}
              currencySymbol={CURRENCIES.find(c => c.code === cur)?.symbol || "₹"}
            />
          )}

          {page === "analytics" && <Analytics tx={tx} month={month} setMonth={setMonth} money={money} />}

          {page === "reports" && <ReportsView tx={tx} money={money} currencyCode={cur} categories={data.categories} />}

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
            <Budgets data={data} setData={setData} notify={notify} money={money} month={month} />
          )}

          {page === "goals" && <Goals data={data} setData={setData} notify={notify} money={money} />}

          {page === "recurring" && (
            <Recurring data={data} setData={setData} notify={notify} money={money} onLogPayment={addTx} />
          )}

          {page === "calendar" && <CalendarView tx={tx} money={money} onViewReceipt={setSelectedReceipt} />}

          {page === "settings" && (
            <Settings
              data={data}
              setData={setData}
              exportJSON={exportJSON}
              exportCSV={exportCSV}
              reset={resetAll}
              notify={notify}
              onOpenWhatsNew={() => setShowWhatsNew(true)}
            />
          )}
        </section>
      </main>

      {/* Mobile Bottom Navigation */}
      <div className="mobile-nav">
        {[
          ["dashboard", Icons.Home, "Home"],
          ["transactions", Icons.Receipt, "Ledger"],
          ["addExpense", Icons.PlusCircle, "Add"],
          ["debts", Icons.Handshake, "Khata"],
          ["reports", Icons.FileText, "Report"],
          ["settings", Icons.Settings, "Settings"]
        ].map(([id, I, label]) => (
          <button onClick={() => setPage(id)} className={page === id ? "active" : ""} key={id}>
            <I size={20} />
            <span>{label}</span>
          </button>
        ))}
      </div>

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
        <Modal onClose={() => setSelectedReceipt(null)} title="Receipt Image">
          <div className="image-modal-content">
            <img src={selectedReceipt} alt="Receipt preview" />
            <div style={{ marginTop: "14px", display: "flex", gap: "10px", justifyContent: "center" }}>
              <a
                href={selectedReceipt}
                download={`receipt-${Date.now()}.jpg`}
                className="primary"
                style={{ textDecoration: "none", display: "inline-flex", alignItems: "center", gap: "6px" }}
              >
                <Icons.Download size={16} /> Download Image
              </a>
              <button className="secondary" onClick={() => setSelectedReceipt(null)}>
                Close
              </button>
            </div>
          </div>
        </Modal>
      )}

      {/* What's New v2.0 Modal */}
      {showWhatsNew && (
        <Modal onClose={() => setShowWhatsNew(false)} title={`🎉 What's New in v${APP_VERSION} Update`}>
          <div className="version-banner">
            <div>
              <b>Expense Vault v{APP_VERSION} Feature Release</b>
              <small>Explore the new professional financial tools added in this update.</small>
            </div>
            <Icons.Sparkles color="#087f5b" size={24} />
          </div>
          <div className="whats-new-list">
            <div className="whats-new-item">
              <div className="whats-new-icon">
                <Icons.Camera size={18} />
              </div>
              <div>
                <b>Receipt Attachments & Viewer</b>
                <p>Attach photo receipts directly to expenses with instant zoom & download.</p>
              </div>
            </div>

            <div className="whats-new-item">
              <div className="whats-new-icon">
                <Icons.Handshake size={18} />
              </div>
              <div>
                <b>Debts & Khata Tracker</b>
                <p>Track money lent to friends and borrowed from others with due dates and settlement status.</p>
              </div>
            </div>

            <div className="whats-new-item">
              <div className="whats-new-icon">
                <Icons.FileText size={18} />
              </div>
              <div>
                <b>Printable PDF Statements & Reports</b>
                <p>Generate itemized financial statement summaries ready to print or save as PDF.</p>
              </div>
            </div>

            <div className="whats-new-item">
              <div className="whats-new-icon">
                <Icons.Tags size={18} />
              </div>
              <div>
                <b>Custom Categories Manager</b>
                <p>Create and customize your own expense & income categories with personalized color tags.</p>
              </div>
            </div>

            <div className="whats-new-item">
              <div className="whats-new-icon">
                <Icons.Globe size={18} />
              </div>
              <div>
                <b>Multi-Currency Switcher</b>
                <p>Support for ₹ (INR), $ (USD), € (EUR), £ (GBP), AED, JPY, CAD, AUD formatting across all screens.</p>
              </div>
            </div>

            <div className="whats-new-item">
              <div className="whats-new-icon">
                <Icons.AlertTriangle size={18} />
              </div>
              <div>
                <b>Smart Budget Alerts & 1-Click Bill Payments</b>
                <p>Proactive warnings when approaching budget limits and quick-log recurring bills.</p>
              </div>
            </div>
          </div>
          <button className="primary big" onClick={() => setShowWhatsNew(false)}>
            Got it, Let's Go!
          </button>
        </Modal>
      )}

      {/* Toast Notification */}
      {toast && <div className="toast">✓ {toast}</div>}
    </div>
  );
}

function getPageTitle(p) {
  const titles = {
    dashboard: "Dashboard",
    transactions: "Transactions Ledger",
    addExpense: "Add New Expense",
    addIncome: "Add New Income",
    analytics: "Financial Analytics",
    reports: "PDF Statements & Reports",
    budgets: "Monthly Budgets",
    debts: "Debts & Khata Tracker",
    recurring: "Recurring & Subscriptions",
    categories: "Custom Categories",
    goals: "Savings Goals",
    calendar: "Calendar Ledger",
    settings: "Settings & Profile"
  };
  return titles[p] || "Expense Vault";
}

function downloadFile(blob, name) {
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = name;
  a.click();
  URL.revokeObjectURL(a.href);
}

function Card({ children, className = "" }) {
  return <div className={"card " + className}>{children}</div>;
}

// ----------------------------------------------------
// DASHBOARD VIEW
// ----------------------------------------------------
function Dashboard({ balance, income, expense, tx, monthTx, totalLent, totalBorrowed, money, setPage, onViewReceipt }) {
  const cat = Object.entries(
    monthTx
      .filter(x => x.type === "expense")
      .reduce((a, x) => ((a[x.category] = (a[x.category] || 0) + Number(x.amount)), a), {})
  ).sort((a, b) => b[1] - a[1]);

  return (
    <>
      <div className="hero">
        <div>
          <span>Total Net Balance</span>
          <strong>{money(balance)}</strong>
          <p>Available balance across all recorded transactions</p>
        </div>
        <div className="wallet">
          <Icons.WalletCards size={34} color="#fff" />
        </div>
      </div>

      <div className="stats">
        <Stat title="Total Income" value={money(income)} icon={Icons.ArrowDownLeft} kind="income" />
        <Stat title="Total Expense" value={money(expense)} icon={Icons.ArrowUpRight} kind="expense" />
        <Stat title="Net Savings" value={money(income - expense)} icon={Icons.PiggyBank} kind="save" />
      </div>

      {/* Debts summary pill if any */}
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
          <Icons.PlusCircle size={17} /> Add Expense
        </button>
        <button onClick={() => setPage("addIncome")}>
          <Icons.CircleDollarSign size={17} /> Add Income
        </button>
        <button onClick={() => setPage("debts")}>
          <Icons.Handshake size={17} /> Khata / Debts
        </button>
        <button onClick={() => setPage("reports")}>
          <Icons.Printer size={17} /> PDF Statement
        </button>
      </div>

      <div className="grid2">
        <Card>
          <div className="cardhead">
            <h3>This Month Spending by Category</h3>
            <button className="textbtn" onClick={() => setPage("analytics")}>
              Analytics
            </button>
          </div>
          {cat.slice(0, 5).map(([k, v]) => (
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
          {!cat.length && <Empty text="No expenses recorded this month." />}
        </Card>

        <Card>
          <div className="cardhead">
            <h3>Recent Transactions</h3>
            <button className="textbtn" onClick={() => setPage("transactions")}>
              See All
            </button>
          </div>
          {tx.slice(0, 5).map(x => (
            <TxRow x={x} key={x.id} money={money} onViewReceipt={onViewReceipt} />
          ))}
          {!tx.length && <Empty text="No recent transactions." />}
        </Card>
      </div>

      <div className="insight">
        <Icons.Sparkles size={22} />
        <div>
          <b>Financial Insight</b>
          <p>
            {cat.length
              ? `Your highest expenditure this month is in ${cat[0][0]} totaling ${money(cat[0][1])}.`
              : "Start recording daily transactions to reveal smart spending patterns."}
          </p>
        </div>
      </div>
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
  return (
    <div className="txrow" onClick={onClick}>
      <div className={"txicon " + x.type}>
        {x.type === "expense" ? <Icons.ArrowUpRight size={18} /> : <Icons.ArrowDownLeft size={18} />}
      </div>
      <div className="txname">
        <div style={{ display: "flex", alignItems: "center" }}>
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
        {x.type === "expense" ? "-" : "+"}
        {money(x.amount)}
      </strong>
    </div>
  );
}

// ----------------------------------------------------
// TRANSACTIONS LEDGER VIEW
// ----------------------------------------------------
function Transactions({ items, query, setQuery, filter, setFilter, categories, edit, del, money, onViewReceipt }) {
  const [category, setCategory] = useState("all");
  const [method, setMethod] = useState("all");
  const [sort, setSort] = useState("newest");
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [onlyReceipts, setOnlyReceipts] = useState(false);

  const catNames = [...new Set(categories.map(c => (typeof c === "string" ? c : c.name)))].sort();
  const methodList = methods;

  const filtered = items
    .filter(
      x =>
        (category === "all" || x.category === category) &&
        (method === "all" || x.method === method) &&
        (!from || x.date >= from) &&
        (!to || x.date <= to) &&
        (!onlyReceipts || Boolean(x.receipt))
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
          <h3>Transaction History</h3>
          <small>Search, filter, inspect receipts and manage records.</small>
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
            setOnlyReceipts(false);
          }}
        >
          Reset Filters
        </button>
      </div>

      <div className="toolbar">
        <div className="search">
          <Icons.Search />
          <input
            aria-label="Search transactions"
            placeholder="Search category, description, note..."
            value={query}
            onChange={e => setQuery(e.target.value)}
          />
        </div>
        <select value={filter} onChange={e => setFilter(e.target.value)}>
          <option value="all">All Types</option>
          <option value="expense">Expenses Only</option>
          <option value="income">Income Only</option>
        </select>
        <select value={category} onChange={e => setCategory(e.target.value)}>
          <option value="all">All Categories</option>
          {catNames.map(c => (
            <option key={c}>{c}</option>
          ))}
        </select>
      </div>

      <div className="advanced-filters">
        <select value={method} onChange={e => setMethod(e.target.value)}>
          <option value="all">All Payment Methods</option>
          {methodList.map(m => (
            <option key={m}>{m}</option>
          ))}
        </select>
        <label>
          From Date
          <input type="date" value={from} onChange={e => setFrom(e.target.value)} />
        </label>
        <label>
          To Date
          <input type="date" value={to} onChange={e => setTo(e.target.value)} />
        </label>
        <select value={sort} onChange={e => setSort(e.target.value)}>
          <option value="newest">Newest First</option>
          <option value="oldest">Oldest First</option>
          <option value="highest">Highest Amount</option>
          <option value="lowest">Lowest Amount</option>
        </select>
      </div>

      <div className="chips">
        {["all", "expense", "income"].map(f => (
          <button className={filter === f ? "chip active" : "chip"} onClick={() => setFilter(f)} key={f}>
            {f === "all" ? "All" : f === "expense" ? "Expenses" : "Income"}
          </button>
        ))}
        <button
          className={onlyReceipts ? "chip active" : "chip"}
          onClick={() => setOnlyReceipts(!onlyReceipts)}
          style={{ display: "inline-flex", alignItems: "center", gap: "4px" }}
        >
          <Icons.Paperclip size={12} /> With Receipts Only
        </button>
      </div>

      {filtered.length ? (
        filtered.map(x => (
          <div className="transaction-line" key={x.id}>
            {x.receipt && (
              <img
                src={x.receipt}
                alt="receipt"
                className="receipt-thumb-mini"
                title="Click to view full receipt"
                onClick={() => onViewReceipt(x.receipt)}
                style={{ marginRight: "10px" }}
              />
            )}
            <TxRow x={x} money={money} onViewReceipt={onViewReceipt} />
            <div className="rowactions">
              <button aria-label="Edit" title="Edit" onClick={() => edit(x)}>
                <Icons.Pencil size={15} />
              </button>
              <button aria-label="Delete" title="Delete" onClick={() => del(x.id)}>
                <Icons.Trash2 size={15} />
              </button>
            </div>
          </div>
        ))
      ) : (
        <Empty text="No transactions match your current filters." />
      )}
    </Card>
  );
}

// ----------------------------------------------------
// TRANSACTION FORM (WITH RECEIPT UPLOADER)
// ----------------------------------------------------
function TransactionForm({ type, onSave, categories, initial, currencySymbol = "₹" }) {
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
      category: catOptions[0] || "Other",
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
    if (Number(f.amount) <= 0 || !f.category || !f.date) return;
    onSave({ ...f, type, id: initial?.id });
  };

  return (
    <Card>
      <form onSubmit={submit} className="form">
        <div className="amountbox">
          <label>Transaction Amount</label>
          <div>
            <span>{currencySymbol}</span>
            <input
              autoFocus
              type="number"
              min="1"
              step="any"
              placeholder="0"
              value={f.amount}
              onChange={e => set("amount", e.target.value)}
              required
            />
          </div>
        </div>

        <div className="formgrid">
          <Field label="Category / Head">
            <select value={f.category} onChange={e => set("category", e.target.value)}>
              {catOptions.map(c => (
                <option key={c}>{c}</option>
              ))}
            </select>
          </Field>

          <Field label="Payment Method">
            <select value={f.method} onChange={e => set("method", e.target.value)}>
              {methods.map(m => (
                <option key={m}>{m}</option>
              ))}
            </select>
          </Field>

          <Field label="Transaction Date">
            <input type="date" value={f.date} onChange={e => set("date", e.target.value)} required />
          </Field>

          <Field label="Time">
            <input type="time" value={f.time} onChange={e => set("time", e.target.value)} />
          </Field>

          <Field label="Description / Payee">
            <input placeholder="e.g. Starbucks, Amazon, Salary" value={f.description} onChange={e => set("description", e.target.value)} />
          </Field>

          <Field label="Notes / Tag">
            <input placeholder="Optional extra details" value={f.notes} onChange={e => set("notes", e.target.value)} />
          </Field>
        </div>

        {/* Receipt Attachment Upload */}
        <div style={{ marginTop: "16px" }}>
          <span style={{ display: "block", fontSize: "12px", fontWeight: 700, marginBottom: "6px", color: "#556055" }}>
            Receipt / Bill Photo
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
              <div style={{ fontSize: "12.5px", fontWeight: 600 }}>Click to attach receipt photo</div>
              <div style={{ fontSize: "10.5px", color: "#7b857b" }}>JPEG, PNG, WebP supported</div>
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
            <span>Mark as recurring expense</span>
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
// DEBTS & KHATA TRACKER (LENT & BORROWED)
// ----------------------------------------------------
function DebtsView({ debts, setData, money, notify }) {
  const [person, setPerson] = useState("");
  const [amount, setAmount] = useState("");
  const [type, setType] = useState("lent");
  const [dueDate, setDueDate] = useState(today());
  const [notes, setNotes] = useState("");
  const [filter, setFilter] = useState("active");

  const addDebt = e => {
    e.preventDefault();
    if (!person.trim() || Number(amount) <= 0) return;
    const newDebt = {
      id: uid(),
      person: person.trim(),
      type,
      amount: Number(amount),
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

  const toggleSettle = id => {
    setData(d => ({
      ...d,
      debts: d.debts.map(x => (x.id === id ? { ...x, settled: !x.settled } : x))
    }));
    notify("Debt status updated");
  };

  const deleteDebt = id => {
    if (confirm("Delete this debt entry?")) {
      setData(d => ({ ...d, debts: d.debts.filter(x => x.id !== id) }));
      notify("Record deleted");
    }
  };

  const totalLent = debts.filter(d => d.type === "lent" && !d.settled).reduce((s, d) => s + Number(d.amount), 0);
  const totalBorrowed = debts.filter(d => d.type === "borrowed" && !d.settled).reduce((s, d) => s + Number(d.amount), 0);
  const netDebt = totalLent - totalBorrowed;

  const filteredDebts = debts.filter(d => {
    if (filter === "active") return !d.settled;
    if (filter === "settled") return d.settled;
    if (filter === "lent") return d.type === "lent";
    if (filter === "borrowed") return d.type === "borrowed";
    return true;
  });

  return (
    <>
      <div className="stats">
        <Stat title="Total You Lent (To Receive)" value={money(totalLent)} icon={Icons.ArrowDownLeft} kind="income" />
        <Stat title="Total You Borrowed (To Pay)" value={money(totalBorrowed)} icon={Icons.ArrowUpRight} kind="expense" />
        <Stat
          title="Net Position"
          value={(netDebt >= 0 ? "+" : "") + money(netDebt)}
          icon={Icons.Scale}
          kind={netDebt >= 0 ? "save" : "expense"}
        />
      </div>

      <Card>
        <h3>Add Lent / Borrowed Record (Khata)</h3>
        <form onSubmit={addDebt} className="formgrid" style={{ marginTop: "12px" }}>
          <Field label="Person / Contact Name">
            <input placeholder="e.g. Rahul, Aman, Store" value={person} onChange={e => setPerson(e.target.value)} required />
          </Field>

          <Field label="Transaction Type">
            <select value={type} onChange={e => setType(e.target.value)}>
              <option value="lent">🟢 I Lent Money (They owe me)</option>
              <option value="borrowed">🔴 I Borrowed Money (I owe them)</option>
            </select>
          </Field>

          <Field label="Amount">
            <input type="number" min="1" placeholder="0" value={amount} onChange={e => setAmount(e.target.value)} required />
          </Field>

          <Field label="Due / Promise Date">
            <input type="date" value={dueDate} onChange={e => setDueDate(e.target.value)} />
          </Field>

          <div style={{ gridColumn: "1 / -1" }}>
            <Field label="Purpose / Note">
              <input placeholder="e.g. Dinner bill, Trip share, Urgent loan" value={notes} onChange={e => setNotes(e.target.value)} />
            </Field>
          </div>

          <button className="primary" style={{ gridColumn: "1 / -1", padding: "12px" }} type="submit">
            + Save Khata Entry
          </button>
        </form>
      </Card>

      <div style={{ marginTop: "20px" }}>
        <div className="chips">
          {[
            ["active", "Pending / Unsettled"],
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
                  <Icons.Trash2 size={15} />
                </button>
              </div>
              <h2 style={{ margin: "10px 0 4px", fontSize: "20px" }}>{money(d.amount)}</h2>
              <b style={{ fontSize: "14px", display: "block" }}>{d.person}</b>
              <small style={{ color: "#7b857b", display: "block", marginTop: "4px" }}>
                Due: {d.dueDate} {d.notes ? `• ${d.notes}` : ""}
              </small>

              <div style={{ marginTop: "14px", display: "flex", gap: "8px" }}>
                <button
                  className={d.settled ? "secondary" : "primary"}
                  style={{ width: "100%", padding: "8px", fontSize: "12px" }}
                  onClick={() => toggleSettle(d.id)}
                >
                  {d.settled ? "Mark as Pending" : "✓ Mark as Settled"}
                </button>
              </div>
            </Card>
          ))}
        </div>
        {!filteredDebts.length && <Empty text="No debts or lending records in this filter." />}
      </div>
    </>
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
    "#0f9f6e",
    "#06b6d4",
    "#3b82f6",
    "#8b5cf6",
    "#ec4899",
    "#ef4444",
    "#f97316",
    "#f59e0b",
    "#10b981",
    "#6b7280"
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
    notify("Custom category added");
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
            <input placeholder="e.g. Gym, Pet, Crypto, Freelance" value={name} onChange={e => setName(e.target.value)} required />
          </Field>

          <Field label="Category Type">
            <select value={type} onChange={e => setType(e.target.value)}>
              <option value="expense">Expense Category</option>
              <option value="income">Income Category</option>
            </select>
          </Field>

          <div style={{ gridColumn: "1 / -1" }}>
            <span style={{ display: "block", fontSize: "12px", fontWeight: 700, marginBottom: "8px", color: "#556055" }}>
              Tag Color
            </span>
            <div style={{ display: "flex", gap: "10px", flexWrap: "wrap" }}>
              {colors.map(c => (
                <button
                  type="button"
                  key={c}
                  onClick={() => setColor(c)}
                  style={{
                    width: "28px",
                    height: "28px",
                    borderRadius: "50%",
                    backgroundColor: c,
                    border: color === c ? "3px solid #111" : "2px solid transparent",
                    cursor: "pointer"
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
                  <span>{catName}</span>
                  <small style={{ color: "#7b857b", fontWeight: 400 }}>({count} tx)</small>
                </div>
                <button title="Delete Category" onClick={() => deleteCategory(catName)}>
                  <Icons.Trash2 size={15} color="#ef4444" />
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
                  <span>{catName}</span>
                  <small style={{ color: "#7b857b", fontWeight: 400 }}>({count} tx)</small>
                </div>
                <button title="Delete Category" onClick={() => deleteCategory(catName)}>
                  <Icons.Trash2 size={15} color="#ef4444" />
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
// PRINTABLE PDF STATEMENTS & REPORTS
// ----------------------------------------------------
function ReportsView({ tx, money, currencyCode, categories }) {
  const [period, setPeriod] = useState("month");
  const [selectedMonth, setSelectedMonth] = useState(today().slice(0, 7));
  const [from, setFrom] = useState(today().slice(0, 8) + "01");
  const [to, setTo] = useState(today());

  const filteredTx = useMemo(() => {
    return tx.filter(x => {
      if (period === "month") return x.date.startsWith(selectedMonth);
      if (period === "custom") return (!from || x.date >= from) && (!to || x.date <= to);
      return true; // all
    });
  }, [tx, period, selectedMonth, from, to]);

  const inc = filteredTx.filter(x => x.type === "income").reduce((s, x) => s + Number(x.amount), 0);
  const exp = filteredTx.filter(x => x.type === "expense").reduce((s, x) => s + Number(x.amount), 0);
  const sav = inc - exp;

  const catBreakdown = useMemo(() => {
    const map = {};
    filteredTx
      .filter(x => x.type === "expense")
      .forEach(x => {
        map[x.category] = (map[x.category] || 0) + Number(x.amount);
      });
    return Object.entries(map).sort((a, b) => b[1] - a[1]);
  }, [filteredTx]);

  const handlePrint = () => {
    window.print();
  };

  return (
    <>
      <Card className="print-hide">
        <div className="cardhead">
          <div>
            <h3>Generate Financial Statement</h3>
            <small>Filter and export a printable PDF audit report for tax or personal records.</small>
          </div>
          <button className="primary" onClick={handlePrint} style={{ display: "flex", gap: "6px", alignItems: "center" }}>
            <Icons.Printer size={16} /> Print / Save PDF
          </button>
        </div>

        <div className="toolbar" style={{ marginTop: "14px" }}>
          <select value={period} onChange={e => setPeriod(e.target.value)}>
            <option value="month">Specific Month</option>
            <option value="custom">Custom Date Range</option>
            <option value="all">All-Time History</option>
          </select>
          {period === "month" && (
            <input type="month" value={selectedMonth} onChange={e => setSelectedMonth(e.target.value)} />
          )}
          {period === "custom" && (
            <>
              <input type="date" value={from} onChange={e => setFrom(e.target.value)} />
              <input type="date" value={to} onChange={e => setTo(e.target.value)} />
            </>
          )}
        </div>
      </Card>

      {/* Printable Statement Document */}
      <div className="statement-doc">
        <div className="statement-header">
          <div>
            <h2>EXPENSE VAULT FINANCIAL STATEMENT</h2>
            <p style={{ margin: "2px 0", color: "#667066", fontSize: "12px" }}>
              Account: <b>Maan Patel</b> (Local Ledger) • Generated on {today()}
            </p>
            <small style={{ color: "#7b857b" }}>
              Period: {period === "month" ? selectedMonth : period === "custom" ? `${from} to ${to}` : "All Records"} •
              Currency: {currencyCode}
            </small>
          </div>
          <div style={{ textAlign: "right" }}>
            <span style={{ fontSize: "18px", fontWeight: 800, color: "#0f9f6e" }}>VAULT EXPENSE</span>
            <div style={{ fontSize: "11px", color: "#7b857b" }}>Verified Local Export</div>
          </div>
        </div>

        <div className="statement-summary-pills">
          <div className="statement-pill">
            <span>TOTAL INCOME</span>
            <b style={{ color: "#0f9f6e" }}>{money(inc)}</b>
          </div>
          <div className="statement-pill">
            <span>TOTAL EXPENSES</span>
            <b style={{ color: "#ef4444" }}>{money(exp)}</b>
          </div>
          <div className="statement-pill">
            <span>NET SAVINGS</span>
            <b style={{ color: sav >= 0 ? "#0f9f6e" : "#ef4444" }}>{money(sav)}</b>
          </div>
          <div className="statement-pill">
            <span>TRANSACTIONS</span>
            <b>{filteredTx.length}</b>
          </div>
        </div>

        {catBreakdown.length > 0 && (
          <div style={{ margin: "20px 0" }}>
            <h4 style={{ margin: "0 0 8px", fontSize: "13px" }}>Expense Category Breakdown</h4>
            <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(180px, 1fr))", gap: "8px" }}>
              {catBreakdown.map(([name, val]) => (
                <div
                  key={name}
                  style={{
                    padding: "8px 12px",
                    background: "#f9fbf9",
                    borderRadius: "8px",
                    border: "1px solid #edf0ed",
                    fontSize: "12px"
                  }}
                >
                  <div style={{ color: "#667066" }}>{name}</div>
                  <b>
                    {money(val)} ({Math.round((val / (exp || 1)) * 100)}%)
                  </b>
                </div>
              ))}
            </div>
          </div>
        )}

        <h4 style={{ margin: "16px 0 6px", fontSize: "14px" }}>Itemized Transactions Ledger</h4>
        <table className="statement-table">
          <thead>
            <tr>
              <th>Date</th>
              <th>Category</th>
              <th>Method</th>
              <th>Description / Notes</th>
              <th>Type</th>
              <th style={{ textAlign: "right" }}>Amount</th>
            </tr>
          </thead>
          <tbody>
            {filteredTx.map(t => (
              <tr key={t.id}>
                <td>{t.date}</td>
                <td>
                  <b>{t.category}</b>
                </td>
                <td>{t.method}</td>
                <td>{t.description || t.notes || "-"}</td>
                <td style={{ color: t.type === "expense" ? "#ef4444" : "#0f9f6e", fontWeight: 700 }}>
                  {t.type.toUpperCase()}
                </td>
                <td
                  style={{
                    textAlign: "right",
                    fontWeight: 800,
                    color: t.type === "expense" ? "#ef4444" : "#0f9f6e"
                  }}
                >
                  {t.type === "expense" ? "-" : "+"}
                  {money(t.amount)}
                </td>
              </tr>
            ))}
          </tbody>
        </table>

        {!filteredTx.length && <Empty text="No transaction records found in this period." />}
      </div>
    </>
  );
}

// ----------------------------------------------------
// ANALYTICS VIEW
// ----------------------------------------------------
function Analytics({ tx, month, setMonth, money }) {
  const mt = tx.filter(x => x.date.startsWith(month));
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
      income: tx.filter(x => x.date.startsWith(k) && x.type === "income").reduce((s, x) => s + Number(x.amount), 0),
      expense: tx.filter(x => x.date.startsWith(k) && x.type === "expense").reduce((s, x) => s + Number(x.amount), 0)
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
          <h3>Expenses by Category ({month})</h3>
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
          <h3>Income vs Expense (Last 6 Months)</h3>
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
// BUDGETS & LIMITS
// ----------------------------------------------------
function Budgets({ data, setData, notify, money, month }) {
  const [name, setName] = useState("Food");
  const [amount, setAmount] = useState("");

  const spent = c =>
    data.transactions
      .filter(x => x.type === "expense" && x.category === c && x.date.startsWith(month))
      .reduce((s, x) => s + Number(x.amount), 0);

  const add = e => {
    e.preventDefault();
    if (Number(amount) > 0) {
      setData(d => ({
        ...d,
        budgets: [...d.budgets, { id: uid(), category: name, amount: Number(amount), month }]
      }));
      setAmount("");
      notify("Monthly budget limit set");
    }
  };

  const catList = [
    ...new Set(data.categories.map(c => (typeof c === "string" ? c : c.name)))
  ];

  return (
    <>
      <Card>
        <h3>Set Monthly Category Budget</h3>
        <form className="inlineform" onSubmit={add} style={{ marginTop: "12px" }}>
          <select value={name} onChange={e => setName(e.target.value)}>
            {catList.map(c => (
              <option key={c}>{c}</option>
            ))}
          </select>
          <input
            type="number"
            min="1"
            placeholder="Monthly Budget Limit"
            value={amount}
            onChange={e => setAmount(e.target.value)}
            required
          />
          <button className="primary" type="submit">
            Set Budget
          </button>
        </form>
      </Card>

      <div className="cardsgrid">
        {data.budgets.map(b => {
          const s = spent(b.category);
          const p = Math.round((s / (b.amount || 1)) * 100);
          return (
            <Card key={b.id}>
              <div className="cardhead">
                <h3>{b.category}</h3>
                <button
                  title="Delete Budget"
                  onClick={() => setData(d => ({ ...d, budgets: d.budgets.filter(x => x.id !== b.id) }))}
                >
                  <Icons.Trash2 size={15} />
                </button>
              </div>
              <b style={{ fontSize: "16px" }}>
                {money(s)} / <span style={{ color: "#7b857b" }}>{money(b.amount)}</span>
              </b>
              <div className="bar">
                <i
                  className={p >= 100 ? "danger" : p >= 80 ? "warning" : ""}
                  style={{ width: Math.min(100, p) + "%" }}
                />
              </div>
              <small style={{ display: "block", marginTop: "6px", fontWeight: 600, color: p >= 100 ? "#ef4444" : p >= 80 ? "#f59e0b" : "#0f9f6e" }}>
                {p >= 100 ? "⚠️ Budget Exceeded!" : p >= 80 ? `⚠️ High Usage (${p}%)` : `${p}% used • On Track`}
              </small>
            </Card>
          );
        })}
      </div>
      {!data.budgets.length && <Empty text="No budgets set yet. Create your first category limit above." />}
    </>
  );
}

// ----------------------------------------------------
// SAVINGS GOALS
// ----------------------------------------------------
function Goals({ data, setData, notify, money }) {
  const [name, setName] = useState("Emergency Fund");
  const [target, setTarget] = useState("");

  const add = e => {
    e.preventDefault();
    if (Number(target) > 0) {
      setData(d => ({
        ...d,
        goals: [...d.goals, { id: uid(), name, target: Number(target), saved: 0 }]
      }));
      setTarget("");
      notify("Savings goal created");
    }
  };

  return (
    <>
      <Card>
        <h3>Create New Savings Goal</h3>
        <form className="inlineform" onSubmit={add} style={{ marginTop: "12px" }}>
          <input value={name} onChange={e => setName(e.target.value)} placeholder="Goal Name (e.g. New Laptop, Vacation)" required />
          <input type="number" min="1" value={target} onChange={e => setTarget(e.target.value)} placeholder="Target Amount" required />
          <button className="primary" type="submit">
            Create Goal
          </button>
        </form>
      </Card>

      <div className="cardsgrid">
        {data.goals.map(g => {
          const percent = Math.min(100, Math.round((g.saved / (g.target || 1)) * 100));
          return (
            <Card key={g.id}>
              <div className="cardhead">
                <h3>🏆 {g.name}</h3>
                <button
                  title="Delete Goal"
                  onClick={() => setData(d => ({ ...d, goals: d.goals.filter(x => x.id !== g.id) }))}
                >
                  <Icons.Trash2 size={15} />
                </button>
              </div>
              <h2>
                {money(g.saved)} <small style={{ color: "#7b857b", fontSize: "14px" }}>/ {money(g.target)}</small>
              </h2>
              <div className="bar">
                <i style={{ width: percent + "%" }} />
              </div>
              <div className="goalactions">
                <button
                  onClick={() => {
                    const v = Number(prompt("Amount to add towards this goal:"));
                    if (v > 0) {
                      setData(d => ({
                        ...d,
                        goals: d.goals.map(x => (x.id === g.id ? { ...x, saved: x.saved + v } : x))
                      }));
                      notify("Goal savings updated!");
                    }
                  }}
                >
                  + Add Money
                </button>
                <span style={{ fontWeight: 800, fontSize: "13px" }}>{percent}%</span>
              </div>
            </Card>
          );
        })}
      </div>
      {!data.goals.length && <Empty text="No savings goals yet. Create a target to stay motivated!" />}
    </>
  );
}

// ----------------------------------------------------
// SUBSCRIPTIONS & RECURRING BILLS
// ----------------------------------------------------
function Recurring({ data, setData, notify, money, onLogPayment }) {
  const [name, setName] = useState("Netflix");
  const [amount, setAmount] = useState("");
  const [frequency, setFrequency] = useState("Monthly");
  const [category, setCategory] = useState("Entertainment");

  const add = e => {
    e.preventDefault();
    if (Number(amount) > 0) {
      setData(d => ({
        ...d,
        recurring: [
          ...d.recurring,
          { id: uid(), name, amount: Number(amount), frequency, category, startDate: today() }
        ]
      }));
      setAmount("");
      notify("Subscription reminder added");
    }
  };

  const logQuickPayment = r => {
    onLogPayment({
      amount: r.amount,
      category: r.category || "Bills",
      date: today(),
      time: new Date().toTimeString().slice(0, 5),
      method: "UPI",
      description: `${r.name} (${r.frequency})`,
      notes: "Recurring bill logged"
    });
  };

  const monthlyRunRate = (data.recurring || []).reduce((s, r) => {
    if (r.frequency === "Daily") return s + Number(r.amount) * 30;
    if (r.frequency === "Weekly") return s + Number(r.amount) * 4;
    if (r.frequency === "Yearly") return s + Number(r.amount) / 12;
    return s + Number(r.amount);
  }, 0);

  return (
    <>
      <div className="stats">
        <Stat
          title="Active Subscriptions"
          value={String(data.recurring.length)}
          icon={Icons.RefreshCw}
          kind="save"
        />
        <Stat
          title="Est. Monthly Subscriptions"
          value={money(monthlyRunRate)}
          icon={Icons.CreditCard}
          kind="expense"
        />
      </div>

      <Card>
        <h3>Add Recurring Subscription / Bill</h3>
        <form className="inlineform" onSubmit={add} style={{ marginTop: "12px" }}>
          <input value={name} onChange={e => setName(e.target.value)} placeholder="Service (e.g. Spotify, Rent, Gym)" required />
          <input type="number" min="1" value={amount} onChange={e => setAmount(e.target.value)} placeholder="Amount" required />
          <select value={frequency} onChange={e => setFrequency(e.target.value)}>
            <option>Daily</option>
            <option>Weekly</option>
            <option>Monthly</option>
            <option>Yearly</option>
          </select>
          <button className="primary" type="submit">
            + Add Reminder
          </button>
        </form>
      </Card>

      <div style={{ marginTop: "18px" }}>
        {data.recurring.map(r => (
          <Card className="listcard" key={r.id}>
            <div>
              <b>{r.name}</b>
              <small>
                {r.frequency} • Category: {r.category || "General"}
              </small>
            </div>
            <strong>{money(r.amount)}</strong>
            <button
              className="primary"
              style={{ fontSize: "11px", padding: "6px 10px" }}
              title="Record this payment in transactions today"
              onClick={() => logQuickPayment(r)}
            >
              ✓ Pay / Log
            </button>
            <button
              title="Delete Subscription"
              onClick={() => setData(d => ({ ...d, recurring: d.recurring.filter(x => x.id !== r.id) }))}
            >
              <Icons.Trash2 size={15} />
            </button>
          </Card>
        ))}
        {!data.recurring.length && <Empty text="No active subscriptions or recurring bills." />}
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

  const dayInc = list.filter(x => x.type === "income").reduce((s, x) => s + Number(x.amount), 0);
  const dayExp = list.filter(x => x.type === "expense").reduce((s, x) => s + Number(x.amount), 0);

  return (
    <Card>
      <div className="monthpick">
        <label>
          Select Ledger Date:
          <input type="date" value={date} onChange={e => setDate(e.target.value)} />
        </label>
      </div>

      <div style={{ display: "flex", gap: "16px", margin: "14px 0", padding: "12px", background: "#f8faf8", borderRadius: "12px" }}>
        <div>
          <small style={{ color: "#7b857b", display: "block" }}>Date Income</small>
          <b style={{ color: "#0f9f6e" }}>{money(dayInc)}</b>
        </div>
        <div>
          <small style={{ color: "#7b857b", display: "block" }}>Date Expense</small>
          <b style={{ color: "#ef4444" }}>{money(dayExp)}</b>
        </div>
      </div>

      <h3>Transactions on {date}</h3>
      {list.map(x => (
        <TxRow x={x} key={x.id} money={money} onViewReceipt={onViewReceipt} />
      ))}
      {!list.length && <Empty text="No transactions recorded on this date." />}
    </Card>
  );
}

// ----------------------------------------------------
// SETTINGS & APP MANAGEMENT
// ----------------------------------------------------
function Settings({ data, setData, exportJSON, exportCSV, reset, notify, onOpenWhatsNew }) {
  const [updateStatus, setUpdateStatus] = useState("idle"); // 'idle' | 'checking' | 'latest' | 'available' | 'error'
  const [latestRelease, setLatestRelease] = useState(null);

  const importFile = e => {
    const f = e.target.files?.[0];
    if (!f) return;
    const r = new FileReader();
    r.onload = () => {
      try {
        const x = JSON.parse(r.result);
        if (!x.transactions || !x.settings) throw Error();
        setData(x);
        notify("Backup successfully imported");
      } catch {
        notify("Invalid backup JSON file");
      }
    };
    r.readAsText(f);
  };

  const checkForUpdates = async () => {
    setUpdateStatus("checking");
    try {
      const res = await fetch(`https://api.github.com/repos/${GITHUB_REPO}/releases/latest`);
      if (res.ok) {
        const json = await res.json();
        setLatestRelease(json);
        if (json.tag_name && json.tag_name !== `v${APP_VERSION}`) {
          setUpdateStatus("available");
        } else {
          setUpdateStatus("latest");
        }
      } else {
        // Fallback if no releases tagged yet
        setUpdateStatus("latest");
      }
    } catch {
      setUpdateStatus("error");
    }
  };

  return (
    <div className="settings">
      <Card className="admin-profile">
        <div className="profile-head">
          <div className="avatar large">MP</div>
          <div>
            <span className="eyebrow">ACCOUNT & VAULT</span>
            <h2>Maan Patel</h2>
            <p>Administrator • Local Device Owner</p>
          </div>
        </div>
      </Card>

      <Card>
        <h3>General Preferences</h3>
        <div className="settingrow">
          <div>
            <b>Currency Formatter</b>
            <small>Choose your default display currency symbol.</small>
          </div>
          <select
            style={{ width: "190px" }}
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
            <b>Dark Theme</b>
            <small>Toggle dark/light appearance across the app.</small>
          </div>
          <button
            className={"switch " + (data.settings?.dark ? "on" : "")}
            onClick={() => setData(d => ({ ...d, settings: { ...d.settings, dark: !d.settings.dark } }))}
          >
            <i />
          </button>
        </div>
      </Card>

      {/* Version & Update Center */}
      <Card>
        <div className="cardhead">
          <h3>App Version & Updates</h3>
          <span className="brand-badge">Version {APP_VERSION}</span>
        </div>
        <p style={{ fontSize: "12.5px", color: "#667066", margin: "4px 0 14px" }}>
          Vault Expense is an open-source, offline-first personal finance platform.
        </p>
        <div className="settingbuttons">
          <button onClick={onOpenWhatsNew}>
            <Icons.Sparkles size={15} color="#087f5b" /> What's New in v{APP_VERSION}
          </button>
          <button onClick={checkForUpdates} disabled={updateStatus === "checking"}>
            <Icons.RefreshCw size={15} className={updateStatus === "checking" ? "spin" : ""} />
            {updateStatus === "checking" ? "Checking GitHub..." : "Check for App Updates"}
          </button>
        </div>

        {updateStatus === "latest" && (
          <div style={{ marginTop: "12px", padding: "10px 14px", background: "#f0fdf4", border: "1px solid #bbf7d0", borderRadius: "10px", fontSize: "12px", color: "#166534" }}>
            ✓ You are using the latest version (v{APP_VERSION}).
          </div>
        )}

        {updateStatus === "available" && latestRelease && (
          <div style={{ marginTop: "12px", padding: "12px 14px", background: "#eff6ff", border: "1px solid #bfdbfe", borderRadius: "10px", fontSize: "12px", color: "#1e40af" }}>
            <b>🚀 Update Available: {latestRelease.tag_name}</b>
            <p style={{ margin: "4px 0 8px" }}>{latestRelease.name || "A new release APK is available for download."}</p>
            {latestRelease.html_url && (
              <a
                href={latestRelease.html_url}
                target="_blank"
                rel="noreferrer"
                className="primary"
                style={{ fontSize: "11px", padding: "5px 10px", textDecoration: "none", display: "inline-block" }}
              >
                View & Download APK →
              </a>
            )}
          </div>
        )}

        {updateStatus === "error" && (
          <div style={{ marginTop: "12px", padding: "10px 14px", background: "#fffbeb", border: "1px solid #fef3c7", borderRadius: "10px", fontSize: "12px", color: "#92400e" }}>
            Could not reach GitHub Releases. Check your internet connection.
          </div>
        )}
      </Card>

      <Card>
        <h3>Backup & Data Portability</h3>
        <div className="settingbuttons">
          <button onClick={exportJSON}>
            <Icons.Download size={16} /> Export JSON Backup
          </button>
          <label className="button">
            <Icons.Upload size={16} /> Import JSON Backup
            <input type="file" accept=".json" onChange={importFile} />
          </label>
          <button onClick={exportCSV}>
            <Icons.FileSpreadsheet size={16} /> Export CSV Ledger
          </button>
        </div>
        <p className="privacy">
          🔒 <b>100% Private:</b> All financial records and receipts remain strictly within your device's local storage.
        </p>
      </Card>

      <Card className="dangerbox">
        <h3>Danger Zone</h3>
        <p>Permanently delete all transactions, receipts, custom categories, budgets, and debts.</p>
        <button className="dangerbtn" onClick={reset}>
          Clear All App Data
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
      <small>Start tracking transactions to populate this view.</small>
    </div>
  );
}

createRoot(document.getElementById("root")).render(<App />);