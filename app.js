// ==================== NEXUSBOOKS WEB ====================
// Fully offline accounting app using localStorage

const STORAGE_KEY = 'nexusbooks_data_v1';

// Default categories
const DEFAULT_CATEGORIES = {
  income: ['Salary', 'Freelance', 'Investment', 'Gift', 'Refund', 'Other Income'],
  expense: ['Food & Dining', 'Transport', 'Shopping', 'Bills & Utilities', 'Rent', 'Entertainment', 'Health', 'Education', 'Travel', 'Other Expense']
};

// ==================== DATA LAYER ====================
function loadData() {
  const raw = localStorage.getItem(STORAGE_KEY);
  if (raw) {
    try { return JSON.parse(raw); } catch(e) {}
  }
  // First run – seed defaults
  const data = {
    accounts: [
      { id: 1, name: 'Cash', type: 'ASSET', balance: 0, currency: 'USD' },
      { id: 2, name: 'Bank Account', type: 'ASSET', balance: 0, currency: 'USD' }
    ],
    transactions: [],
    categories: {
      income: DEFAULT_CATEGORIES.income,
      expense: DEFAULT_CATEGORIES.expense
    },
    settings: { theme: 'system', currency: 'USD' },
    nextId: { account: 3, transaction: 1 }
  };
  saveData(data);
  return data;
}

function saveData(data) {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(data));
}

let DB = loadData();

// ==================== HELPERS ====================
function money(centsOrAmount, isCents = false) {
  const amount = isCents ? centsOrAmount / 100 : Number(centsOrAmount) || 0;
  return new Intl.NumberFormat('en-US', { style: 'currency', currency: DB.settings.currency || 'USD' }).format(amount);
}

function formatDate(ts) {
  return new Date(ts).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
}

function formatShortDate(ts) {
  return new Date(ts).toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
}

function startOfMonth() {
  const d = new Date();
  d.setDate(1); d.setHours(0,0,0,0);
  return d.getTime();
}

function endOfMonth() {
  const d = new Date();
  d.setMonth(d.getMonth() + 1); d.setDate(0); d.setHours(23,59,59,999);
  return d.getTime();
}

function uid(type) {
  const id = DB.nextId[type]++;
  saveData(DB);
  return id;
}

// ==================== THEME ====================
function applyTheme() {
  const mode = DB.settings.theme || 'system';
  const prefersDark = window.matchMedia('(prefers-color-scheme: dark)').matches;
  const isDark = mode === 'dark' || (mode === 'system' && prefersDark);
  document.documentElement.classList.toggle('dark', isDark);
  document.getElementById('theme-icon').textContent = isDark ? '☀️' : '🌙';

  // Update radio checks
  ['system','light','dark'].forEach(t => {
    const el = document.getElementById('theme-' + t);
    if (el) el.classList.toggle('hidden', mode !== t);
  });
}

function setTheme(mode) {
  DB.settings.theme = mode;
  saveData(DB);
  applyTheme();
}

function toggleTheme() {
  const current = DB.settings.theme || 'system';
  const next = current === 'dark' ? 'light' : 'dark';
  setTheme(next);
}

// ==================== NAVIGATION ====================
function showView(name) {
  document.querySelectorAll('.view').forEach(v => v.classList.add('hidden'));
  document.getElementById('view-' + name).classList.remove('hidden');

  document.querySelectorAll('.nav-btn').forEach(btn => {
    const isActive = btn.dataset.view === name;
    btn.classList.toggle('text-primary-600', isActive);
    btn.classList.toggle('text-slate-400', !isActive);
  });

  // Refresh data for the view
  if (name === 'dashboard') renderDashboard();
  if (name === 'accounts') renderAccounts();
  if (name === 'transactions') renderTransactions();
  if (name === 'reports') renderReports();
}

// ==================== RENDER DASHBOARD ====================
function renderDashboard() {
  const start = startOfMonth();
  const end = endOfMonth();

  // Net worth from accounts
  let assets = 0, liabilities = 0;
  DB.accounts.forEach(a => {
    if (a.type === 'ASSET') assets += a.balance;
    if (a.type === 'LIABILITY') liabilities += a.balance;
  });
  // Adjust with transactions (simplified running balance)
  DB.transactions.forEach(t => {
    if (t.type === 'income') assets += t.amount;
    if (t.type === 'expense') assets -= t.amount;
  });
  const netWorth = assets - liabilities;

  const monthTxns = DB.transactions.filter(t => t.date >= start && t.date <= end);
  const income = monthTxns.filter(t => t.type === 'income').reduce((s,t) => s + t.amount, 0);
  const expense = monthTxns.filter(t => t.type === 'expense').reduce((s,t) => s + t.amount, 0);
  const monthNet = income - expense;

  document.getElementById('net-worth').textContent = money(netWorth);
  document.getElementById('month-net').textContent = money(monthNet);
  document.getElementById('cash-flow-label').textContent = monthNet >= 0 ? 'Positive' : 'Negative';
  document.getElementById('total-income').textContent = money(income);
  document.getElementById('total-expense').textContent = money(expense);

  // Recent
  const recent = [...DB.transactions].sort((a,b) => b.date - a.date).slice(0, 8);
  const list = document.getElementById('recent-list');
  if (recent.length === 0) {
    list.innerHTML = `
      <div class="bg-white dark:bg-gray-900 rounded-2xl p-8 text-center card-shadow">
        <p class="font-medium text-slate-600 dark:text-slate-300">No transactions yet</p>
        <p class="text-sm text-slate-400 mt-1">Tap + on Transactions to add your first entry</p>
      </div>`;
  } else {
    list.innerHTML = recent.map(t => txnRowHTML(t)).join('');
  }
}

function txnRowHTML(t) {
  const isIncome = t.type === 'income';
  const isTransfer = t.type === 'transfer';
  const color = isIncome ? 'text-income' : (isTransfer ? 'text-primary-600' : 'text-expense');
  const sign = isIncome ? '+' : (isTransfer ? '' : '-');
  const icon = isIncome ? '↓' : (isTransfer ? '↔' : '↑');
  const bg = isIncome ? 'bg-emerald-100 dark:bg-emerald-900/40' : (isTransfer ? 'bg-indigo-100 dark:bg-indigo-900/40' : 'bg-red-100 dark:bg-red-900/40');

  return `
    <div class="bg-white dark:bg-gray-900 rounded-xl p-3.5 flex items-center gap-3 card-shadow">
      <div class="w-10 h-10 rounded-full ${bg} flex items-center justify-center ${color} font-bold">${icon}</div>
      <div class="flex-1 min-w-0">
        <p class="font-medium truncate">${t.note || t.category || t.type}</p>
        <p class="text-xs text-slate-400">${formatShortDate(t.date)}</p>
      </div>
      <p class="font-semibold ${color}">${sign}${money(t.amount)}</p>
    </div>`;
}

// ==================== ACCOUNTS ====================
function renderAccounts() {
  const list = document.getElementById('accounts-list');
  if (DB.accounts.length === 0) {
    list.innerHTML = `<div class="text-center py-16 text-slate-400">No accounts yet. Tap + to create one.</div>`;
    return;
  }

  const groups = { ASSET: [], LIABILITY: [], EQUITY: [] };
  DB.accounts.forEach(a => { if (groups[a.type]) groups[a.type].push(a); });

  let html = '';
  ['ASSET','LIABILITY','EQUITY'].forEach(type => {
    if (groups[type].length === 0) return;
    html += `<p class="text-xs font-semibold text-primary-600 uppercase tracking-wider mt-2 mb-2">${type}</p>`;
    groups[type].forEach(a => {
      // Compute live balance
      let bal = a.balance;
      DB.transactions.forEach(t => {
        if (t.accountId === a.id) {
          if (t.type === 'income') bal += t.amount;
          if (t.type === 'expense') bal -= t.amount;
          if (t.type === 'transfer') bal -= t.amount;
        }
        if (t.toAccountId === a.id && t.type === 'transfer') bal += t.amount;
      });
      const icon = type === 'ASSET' ? '💰' : (type === 'LIABILITY' ? '💳' : '📈');
      html += `
        <div class="bg-white dark:bg-gray-900 rounded-2xl p-4 flex items-center gap-4 card-shadow">
          <div class="w-12 h-12 rounded-full bg-primary-100 dark:bg-primary-900/40 flex items-center justify-center text-xl">${icon}</div>
          <div class="flex-1">
            <p class="font-semibold">${a.name}</p>
            <p class="text-xs text-slate-400">${a.currency}</p>
          </div>
          <p class="font-bold text-lg">${money(bal)}</p>
        </div>`;
    });
  });
  list.innerHTML = html;
}

// ==================== TRANSACTIONS ====================
function renderTransactions() {
  const list = document.getElementById('transactions-list');
  const sorted = [...DB.transactions].sort((a,b) => b.date - a.date);
  if (sorted.length === 0) {
    list.innerHTML = `<div class="text-center py-16 text-slate-400">No transactions yet</div>`;
    return;
  }
  list.innerHTML = sorted.map(t => txnRowHTML(t)).join('');
}

// ==================== REPORTS ====================
function renderReports() {
  const start = startOfMonth();
  const end = endOfMonth();
  const monthTxns = DB.transactions.filter(t => t.date >= start && t.date <= end);
  const income = monthTxns.filter(t => t.type === 'income').reduce((s,t) => s + t.amount, 0);
  const expense = monthTxns.filter(t => t.type === 'expense').reduce((s,t) => s + t.amount, 0);
  const net = income - expense;

  document.getElementById('report-period').textContent = new Date().toLocaleDateString('en-US', { month: 'long', year: 'numeric' });
  document.getElementById('report-income').textContent = money(income);
  document.getElementById('report-expense').textContent = money(expense);
  const netEl = document.getElementById('report-net');
  netEl.textContent = money(net);
  netEl.className = 'font-bold text-lg ' + (net >= 0 ? 'text-income' : 'text-expense');

  // Category breakdown (expenses)
  const cats = {};
  monthTxns.filter(t => t.type === 'expense').forEach(t => {
    const c = t.category || 'Other';
    cats[c] = (cats[c] || 0) + t.amount;
  });
  const breakdown = document.getElementById('category-breakdown');
  const entries = Object.entries(cats).sort((a,b) => b[1] - a[1]);
  if (entries.length === 0) {
    breakdown.innerHTML = `<p class="text-sm text-slate-400">No expenses this month</p>`;
  } else {
    const total = entries.reduce((s,e) => s + e[1], 0);
    breakdown.innerHTML = entries.map(([name, amt]) => {
      const pct = total ? Math.round(amt / total * 100) : 0;
      return `
        <div>
          <div class="flex justify-between text-sm mb-1">
            <span>${name}</span>
            <span class="font-medium">${money(amt)} (${pct}%)</span>
          </div>
          <div class="h-2 bg-slate-100 dark:bg-gray-800 rounded-full overflow-hidden">
            <div class="h-full bg-primary-500 rounded-full" style="width:${pct}%"></div>
          </div>
        </div>`;
    }).join('');
  }
}

// ==================== MODALS ====================
let currentTxnType = 'income';

function openAddTransaction() {
  currentTxnType = 'income';
  setTxnType('income');
  document.getElementById('txn-amount').value = '';
  document.getElementById('txn-note').value = '';
  document.getElementById('txn-date').value = new Date().toISOString().slice(0,10);
  populateSelects();
  document.getElementById('modal-transaction').classList.remove('hidden');
}

function openAddAccount() {
  document.getElementById('acc-name').value = '';
  document.getElementById('acc-balance').value = '';
  document.getElementById('acc-type').value = 'ASSET';
  document.getElementById('modal-account').classList.remove('hidden');
}

function closeModal(name) {
  document.getElementById('modal-' + name).classList.add('hidden');
}

function setTxnType(type) {
  currentTxnType = type;
  ['income','expense','transfer'].forEach(t => {
    const btn = document.getElementById('btn-type-' + t);
    if (t === type) {
      btn.className = 'flex-1 py-2.5 rounded-xl font-medium ' + 
        (t === 'income' ? 'bg-emerald-100 text-income dark:bg-emerald-900/40' :
         t === 'expense' ? 'bg-red-100 text-expense dark:bg-red-900/40' :
         'bg-indigo-100 text-primary-600 dark:bg-indigo-900/40');
    } else {
      btn.className = 'flex-1 py-2.5 rounded-xl font-medium bg-slate-100 dark:bg-gray-800 text-slate-500';
    }
  });
  document.getElementById('to-account-wrap').classList.toggle('hidden', type !== 'transfer');
  populateSelects();
}

function populateSelects() {
  // Categories
  const catSelect = document.getElementById('txn-category');
  const cats = currentTxnType === 'transfer' ? ['Transfer'] : (DB.categories[currentTxnType] || []);
  catSelect.innerHTML = cats.map(c => `<option value="${c}">${c}</option>`).join('');

  // Accounts
  const accSelect = document.getElementById('txn-account');
  const toSelect = document.getElementById('txn-to-account');
  const opts = DB.accounts.map(a => `<option value="${a.id}">${a.name}</option>`).join('');
  accSelect.innerHTML = opts;
  toSelect.innerHTML = opts;
}

function saveTransaction() {
  const amount = parseFloat(document.getElementById('txn-amount').value);
  if (!amount || amount <= 0) { alert('Please enter a valid amount'); return; }

  const note = document.getElementById('txn-note').value.trim();
  const category = document.getElementById('txn-category').value;
  const accountId = parseInt(document.getElementById('txn-account').value);
  const toAccountId = currentTxnType === 'transfer' ? parseInt(document.getElementById('txn-to-account').value) : null;
  const dateStr = document.getElementById('txn-date').value;
  const date = dateStr ? new Date(dateStr).getTime() : Date.now();

  if (currentTxnType === 'transfer' && accountId === toAccountId) {
    alert('From and To accounts must be different');
    return;
  }

  DB.transactions.push({
    id: uid('transaction'),
    type: currentTxnType,
    amount: amount,
    note: note,
    category: category,
    accountId: accountId,
    toAccountId: toAccountId,
    date: date,
    createdAt: Date.now()
  });
  saveData(DB);
  closeModal('transaction');
  showView(document.querySelector('.nav-btn.text-primary-600')?.dataset.view || 'dashboard');
  // Re-render current view
  const current = document.querySelector('.view:not(.hidden)').id.replace('view-','');
  showView(current);
}

function saveAccount() {
  const name = document.getElementById('acc-name').value.trim();
  if (!name) { alert('Please enter account name'); return; }
  const type = document.getElementById('acc-type').value;
  const balance = parseFloat(document.getElementById('acc-balance').value) || 0;

  DB.accounts.push({
    id: uid('account'),
    name: name,
    type: type,
    balance: balance,
    currency: DB.settings.currency || 'USD'
  });
  saveData(DB);
  closeModal('account');
  renderAccounts();
}

// ==================== DATA MANAGEMENT ====================
function exportData() {
  const blob = new Blob([JSON.stringify(DB, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `nexusbooks-backup-${new Date().toISOString().slice(0,10)}.json`;
  a.click();
  URL.revokeObjectURL(url);
}

function importData(event) {
  const file = event.target.files[0];
  if (!file) return;
  const reader = new FileReader();
  reader.onload = (e) => {
    try {
      const data = JSON.parse(e.target.result);
      if (data.accounts && data.transactions) {
        if (confirm('This will replace all current data. Continue?')) {
          DB = data;
          saveData(DB);
          applyTheme();
          showView('dashboard');
          alert('Data imported successfully!');
        }
      } else {
        alert('Invalid backup file');
      }
    } catch (err) {
      alert('Failed to read file');
    }
  };
  reader.readAsText(file);
  event.target.value = '';
}

function clearAllData() {
  if (confirm('Delete ALL data? This cannot be undone.')) {
    if (confirm('Are you absolutely sure?')) {
      localStorage.removeItem(STORAGE_KEY);
      DB = loadData();
      applyTheme();
      showView('dashboard');
    }
  }
}

// ==================== INIT ====================
document.addEventListener('DOMContentLoaded', () => {
  applyTheme();
  showView('dashboard');

  // Listen for system theme changes
  window.matchMedia('(prefers-color-scheme: dark)').addEventListener('change', () => {
    if (DB.settings.theme === 'system') applyTheme();
  });
});

// PWA: register service worker if available
if ('serviceWorker' in navigator) {
  navigator.serviceWorker.register('sw.js').catch(() => {});
}
