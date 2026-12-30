const STORAGE_KEY = 'nexusbooks_sp_v1';

function loadData() {
  const raw = localStorage.getItem(STORAGE_KEY);
  if (raw) { try { return JSON.parse(raw); } catch(e) {} }
  const data = { parties: [], sales: [], purchases: [], settings: { theme: 'system', currency: 'INR', businessName: 'My Business' }, nextId: { party: 1, sale: 1, purchase: 1 } };
  saveData(data);
  return data;
}
function saveData(data) { localStorage.setItem(STORAGE_KEY, JSON.stringify(data)); }

let DB = loadData();
let currentPartyFilter = 'all';
let selectedPartyId = null;

function money(amount) {
  return new Intl.NumberFormat('en-IN', { style: 'currency', currency: DB.settings.currency || 'INR', maximumFractionDigits: 2 }).format(Number(amount) || 0);
}
function formatDate(ts) {
  return new Date(ts).toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' });
}
function uid(type) {
  const id = DB.nextId[type]++;
  saveData(DB);
  return id;
}
function startOfMonth() {
  const d = new Date(); d.setDate(1); d.setHours(0,0,0,0); return d.getTime();
}
function applyTheme() {
  const mode = DB.settings.theme || 'system';
  const prefersDark = window.matchMedia('(prefers-color-scheme: dark)').matches;
  document.documentElement.classList.toggle('dark', mode === 'dark' || (mode === 'system' && prefersDark));
}
function toggleTheme() {
  const isDark = document.documentElement.classList.contains('dark');
  DB.settings.theme = isDark ? 'light' : 'dark';
  saveData(DB); applyTheme();
}
function showView(name) {
  document.querySelectorAll('.view').forEach(v => v.classList.add('hidden'));
  document.getElementById('view-' + name).classList.remove('hidden');
  document.querySelectorAll('.nav-btn').forEach(btn => {
    const active = btn.dataset.view === name;
    btn.classList.toggle('text-primary-600', active);
    btn.classList.toggle('text-slate-400', !active);
  });
  if (name === 'home') renderHome();
  if (name === 'parties') renderParties();
  if (name === 'sales') renderSales();
  if (name === 'purchases') renderPurchases();
}
function renderHome() {
  const start = startOfMonth();
  const monthSales = DB.sales.filter(s => s.date >= start).reduce((sum, s) => sum + s.amount, 0);
  const monthPurchases = DB.purchases.filter(p => p.date >= start).reduce((sum, p) => sum + p.amount, 0);
  document.getElementById('home-sales').textContent = money(monthSales);
  document.getElementById('home-purchases').textContent = money(monthPurchases);
  const recent = [...DB.sales.map(s => ({...s, kind: 'sale'})), ...DB.purchases.map(p => ({...p, kind: 'purchase'}))].sort((a,b) => b.date - a.date).slice(0, 8);
  const list = document.getElementById('home-recent');
  if (recent.length === 0) {
    list.innerHTML = '<div class="bg-white dark:bg-gray-900 rounded-2xl p-6 text-center text-slate-400 card-shadow">No transactions yet.<br>Tap + Sale or + Purchase</div>';
  } else {
    list.innerHTML = recent.map(t => {
      const party = DB.parties.find(p => p.id === t.partyId);
      const isSale = t.kind === 'sale';
      return '<div class="bg-white dark:bg-gray-900 rounded-xl p-3.5 flex items-center gap-3 card-shadow"><div class="w-10 h-10 rounded-full ' + (isSale ? 'bg-emerald-100 text-income' : 'bg-red-100 text-expense') + ' flex items-center justify-center font-bold">' + (isSale ? 'S' : 'P') + '</div><div class="flex-1 min-w-0"><p class="font-medium truncate">' + (party ? party.name : 'Unknown') + '</p><p class="text-xs text-slate-400">' + formatDate(t.date) + ' • ' + (t.note || (isSale ? 'Sale' : 'Purchase')) + '</p></div><p class="font-semibold ' + (isSale ? 'text-income' : 'text-expense') + '">' + (isSale ? '+' : '-') + money(t.amount) + '</p></div>';
    }).join('');
  }
}
function filterParties(type) {
  currentPartyFilter = type;
  ['all','customer','supplier'].forEach(t => {
    const btn = document.getElementById('pf-' + t);
    if (btn) btn.className = t === type ? 'px-4 py-1.5 rounded-full text-sm font-medium bg-primary-600 text-white' : 'px-4 py-1.5 rounded-full text-sm font-medium bg-slate-200 dark:bg-gray-800';
  });
  renderParties();
}
function renderParties() {
  let list = DB.parties;
  if (currentPartyFilter !== 'all') list = list.filter(p => p.type === currentPartyFilter);
  list = [...list].sort((a,b) => a.name.localeCompare(b.name));
  const el = document.getElementById('parties-list');
  if (list.length === 0) { el.innerHTML = '<div class="text-center py-12 text-slate-400">No parties yet.<br>Tap + to add Customer or Supplier</div>'; return; }
  el.innerHTML = list.map(p => {
    const salesTotal = DB.sales.filter(s => s.partyId === p.id).reduce((s,x) => s + x.amount, 0);
    const purchTotal = DB.purchases.filter(s => s.partyId === p.id).reduce((s,x) => s + x.amount, 0);
    const balance = salesTotal - purchTotal;
    return '<div onclick="openPartyDetail(' + p.id + ')" class="bg-white dark:bg-gray-900 rounded-xl p-4 flex items-center gap-3 card-shadow cursor-pointer"><div class="w-11 h-11 rounded-full bg-primary-100 dark:bg-primary-900/40 flex items-center justify-center font-bold text-primary-600">' + p.name.charAt(0).toUpperCase() + '</div><div class="flex-1 min-w-0"><p class="font-semibold truncate">' + p.name + '</p><p class="text-xs text-slate-400">' + (p.type === 'customer' ? 'Customer' : 'Supplier') + (p.phone ? ' • ' + p.phone : '') + '</p></div><div class="text-right"><p class="text-sm font-medium ' + (balance >= 0 ? 'text-income' : 'text-expense') + '">' + money(Math.abs(balance)) + '</p><p class="text-[10px] text-slate-400">' + (balance >= 0 ? 'Receivable' : 'Payable') + '</p></div></div>';
  }).join('');
}
function openPartyDetail(id) {
  selectedPartyId = id;
  const p = DB.parties.find(x => x.id === id);
  if (!p) return;
  document.getElementById('pd-name').textContent = p.name;
  document.getElementById('pd-type').textContent = (p.type === 'customer' ? 'Customer' : 'Supplier') + (p.phone ? ' • ' + p.phone : '');
  const salesTotal = DB.sales.filter(s => s.partyId === id).reduce((s,x) => s + x.amount, 0);
  const purchTotal = DB.purchases.filter(s => s.partyId === id).reduce((s,x) => s + x.amount, 0);
  document.getElementById('pd-sale').textContent = money(salesTotal);
  document.getElementById('pd-purchase').textContent = money(purchTotal);
  const txns = [...DB.sales.filter(s => s.partyId === id).map(s => ({...s, kind: 'sale'})), ...DB.purchases.filter(s => s.partyId === id).map(s => ({...s, kind: 'purchase'}))].sort((a,b) => b.date - a.date);
  const list = document.getElementById('pd-txns');
  if (txns.length === 0) list.innerHTML = '<p class="text-sm text-slate-400 text-center py-4">No transactions</p>';
  else list.innerHTML = txns.map(t => '<div class="flex justify-between items-center py-2 border-b border-slate-100 dark:border-gray-800"><div><p class="text-sm font-medium">' + (t.kind === 'sale' ? 'Sale' : 'Purchase') + '</p><p class="text-xs text-slate-400">' + formatDate(t.date) + (t.note ? ' • ' + t.note : '') + '</p></div><p class="font-semibold ' + (t.kind === 'sale' ? 'text-income' : 'text-expense') + '">' + money(t.amount) + '</p></div>').join('');
  document.getElementById('modal-party-detail').classList.remove('hidden');
}
function renderSales() {
  const list = [...DB.sales].sort((a,b) => b.date - a.date);
  const el = document.getElementById('sales-list');
  if (list.length === 0) { el.innerHTML = '<div class="text-center py-12 text-slate-400">No sales yet</div>'; return; }
  el.innerHTML = list.map(s => {
    const party = DB.parties.find(p => p.id === s.partyId);
    return '<div class="bg-white dark:bg-gray-900 rounded-xl p-4 card-shadow"><div class="flex justify-between items-start"><div><p class="font-semibold">' + (party ? party.name : 'Unknown') + '</p><p class="text-xs text-slate-400">' + formatDate(s.date) + (s.note ? ' • ' + s.note : '') + '</p></div><p class="font-bold text-income text-lg">' + money(s.amount) + '</p></div><div class="flex gap-2 mt-3"><button onclick="generateSalePDF(' + s.id + ')" class="flex-1 py-2 text-sm bg-emerald-50 dark:bg-emerald-900/30 text-income rounded-lg font-medium">Bill PDF</button></div></div>';
  }).join('');
}
function renderPurchases() {
  const list = [...DB.purchases].sort((a,b) => b.date - a.date);
  const el = document.getElementById('purchases-list');
  if (list.length === 0) { el.innerHTML = '<div class="text-center py-12 text-slate-400">No purchases yet</div>'; return; }
  el.innerHTML = list.map(p => {
    const party = DB.parties.find(x => x.id === p.partyId);
    return '<div class="bg-white dark:bg-gray-900 rounded-xl p-4 card-shadow"><div class="flex justify-between items-start"><div><p class="font-semibold">' + (party ? party.name : 'Unknown') + '</p><p class="text-xs text-slate-400">' + formatDate(p.date) + (p.note ? ' • ' + p.note : '') + '</p></div><p class="font-bold text-expense text-lg">' + money(p.amount) + '</p></div><div class="flex gap-2 mt-3"><button onclick="generatePurchasePDF(' + p.id + ')" class="flex-1 py-2 text-sm bg-red-50 dark:bg-red-900/30 text-expense rounded-lg font-medium">Bill PDF</button></div></div>';
  }).join('');
}
function closeModal(name) { document.getElementById('modal-' + name).classList.add('hidden'); }
function openAddParty() {
  document.getElementById('party-name').value = '';
  document.getElementById('party-phone').value = '';
  document.getElementById('party-type').value = 'customer';
  document.getElementById('modal-party').classList.remove('hidden');
}
function saveParty() {
  const name = document.getElementById('party-name').value.trim();
  if (!name) { alert('Please enter name'); return; }
  DB.parties.push({ id: uid('party'), name, type: document.getElementById('party-type').value, phone: document.getElementById('party-phone').value.trim(), createdAt: Date.now() });
  saveData(DB); closeModal('party'); renderParties();
}
function openAddSale() {
  const customers = DB.parties.filter(p => p.type === 'customer');
  if (customers.length === 0) { alert('Please add a Customer first (Parties tab)'); return; }
  document.getElementById('sale-party').innerHTML = customers.map(c => '<option value="' + c.id + '">' + c.name + '</option>').join('');
  document.getElementById('sale-amount').value = ''; document.getElementById('sale-note').value = '';
  document.getElementById('sale-date').value = new Date().toISOString().slice(0,10);
  document.getElementById('modal-sale').classList.remove('hidden');
}
function openAddPurchase() {
  const suppliers = DB.parties.filter(p => p.type === 'supplier');
  if (suppliers.length === 0) { alert('Please add a Supplier first (Parties tab)'); return; }
  document.getElementById('purchase-party').innerHTML = suppliers.map(c => '<option value="' + c.id + '">' + c.name + '</option>').join('');
  document.getElementById('purchase-amount').value = ''; document.getElementById('purchase-note').value = '';
  document.getElementById('purchase-date').value = new Date().toISOString().slice(0,10);
  document.getElementById('modal-purchase').classList.remove('hidden');
}
function saveSale() {
  const amount = parseFloat(document.getElementById('sale-amount').value);
  if (!amount || amount <= 0) { alert('Enter valid amount'); return; }
  const sale = { id: uid('sale'), partyId: parseInt(document.getElementById('sale-party').value), amount, note: document.getElementById('sale-note').value.trim(), date: new Date(document.getElementById('sale-date').value || Date.now()).getTime(), billNo: 'S-' + String(DB.nextId.sale - 1).padStart(4, '0'), createdAt: Date.now() };
  DB.sales.push(sale); saveData(DB); closeModal('sale'); generateSalePDF(sale.id); showView('sales');
}
function savePurchase() {
  const amount = parseFloat(document.getElementById('purchase-amount').value);
  if (!amount || amount <= 0) { alert('Enter valid amount'); return; }
  const purchase = { id: uid('purchase'), partyId: parseInt(document.getElementById('purchase-party').value), amount, note: document.getElementById('purchase-note').value.trim(), date: new Date(document.getElementById('purchase-date').value || Date.now()).getTime(), billNo: 'P-' + String(DB.nextId.purchase - 1).padStart(4, '0'), createdAt: Date.now() };
  DB.purchases.push(purchase); saveData(DB); closeModal('purchase'); generatePurchasePDF(purchase.id); showView('purchases');
}
function generateSalePDF(id) {
  const sale = DB.sales.find(s => s.id === id); if (!sale) return;
  const party = DB.parties.find(p => p.id === sale.partyId);
  const { jsPDF } = window.jspdf; const doc = new jsPDF();
  doc.setFontSize(20); doc.setFont(undefined, 'bold'); doc.text(DB.settings.businessName || 'My Business', 105, 20, { align: 'center' });
  doc.setFontSize(14); doc.text('SALE BILL', 105, 30, { align: 'center' });
  doc.setFontSize(11); doc.setFont(undefined, 'normal');
  doc.text('Bill No: ' + sale.billNo, 20, 45); doc.text('Date: ' + formatDate(sale.date), 140, 45);
  doc.text('Customer: ' + (party ? party.name : 'Unknown'), 20, 55);
  if (party && party.phone) doc.text('Phone: ' + party.phone, 20, 62);
  doc.line(20, 70, 190, 70);
  doc.setFont(undefined, 'bold'); doc.text('Description', 20, 80); doc.text('Amount', 160, 80);
  doc.setFont(undefined, 'normal'); doc.text(sale.note || 'Sale', 20, 90); doc.text(money(sale.amount), 160, 90);
  doc.line(20, 100, 190, 100); doc.setFont(undefined, 'bold'); doc.setFontSize(13); doc.text('Total: ' + money(sale.amount), 140, 112);
  doc.setFontSize(9); doc.setFont(undefined, 'normal'); doc.text('Thank you for your business!', 105, 140, { align: 'center' });
  doc.text('Generated by NexusBooks', 105, 148, { align: 'center' }); doc.save(sale.billNo + '.pdf');
}
function generatePurchasePDF(id) {
  const purchase = DB.purchases.find(p => p.id === id); if (!purchase) return;
  const party = DB.parties.find(p => p.id === purchase.partyId);
  const { jsPDF } = window.jspdf; const doc = new jsPDF();
  doc.setFontSize(20); doc.setFont(undefined, 'bold'); doc.text(DB.settings.businessName || 'My Business', 105, 20, { align: 'center' });
  doc.setFontSize(14); doc.text('PURCHASE BILL', 105, 30, { align: 'center' });
  doc.setFontSize(11); doc.setFont(undefined, 'normal');
  doc.text('Bill No: ' + purchase.billNo, 20, 45); doc.text('Date: ' + formatDate(purchase.date), 140, 45);
  doc.text('Supplier: ' + (party ? party.name : 'Unknown'), 20, 55);
  if (party && party.phone) doc.text('Phone: ' + party.phone, 20, 62);
  doc.line(20, 70, 190, 70);
  doc.setFont(undefined, 'bold'); doc.text('Description', 20, 80); doc.text('Amount', 160, 80);
  doc.setFont(undefined, 'normal'); doc.text(purchase.note || 'Purchase', 20, 90); doc.text(money(purchase.amount), 160, 90);
  doc.line(20, 100, 190, 100); doc.setFont(undefined, 'bold'); doc.setFontSize(13); doc.text('Total: ' + money(purchase.amount), 140, 112);
  doc.setFontSize(9); doc.setFont(undefined, 'normal'); doc.text('Generated by NexusBooks', 105, 140, { align: 'center' }); doc.save(purchase.billNo + '.pdf');
}
function generateStatementPDF() {
  if (!selectedPartyId) return;
  const party = DB.parties.find(p => p.id === selectedPartyId); if (!party) return;
  const sales = DB.sales.filter(s => s.partyId === selectedPartyId);
  const purchases = DB.purchases.filter(p => p.partyId === selectedPartyId);
  const all = [...sales.map(s => ({...s, kind: 'Sale'})), ...purchases.map(p => ({...p, kind: 'Purchase'}))].sort((a,b) => a.date - b.date);
  const { jsPDF } = window.jspdf; const doc = new jsPDF();
  doc.setFontSize(18); doc.setFont(undefined, 'bold'); doc.text(DB.settings.businessName || 'My Business', 105, 18, { align: 'center' });
  doc.setFontSize(13); doc.text('PARTY STATEMENT', 105, 27, { align: 'center' });
  doc.setFontSize(11); doc.setFont(undefined, 'normal');
  doc.text('Party: ' + party.name, 20, 40); doc.text('Type: ' + (party.type === 'customer' ? 'Customer' : 'Supplier'), 20, 47);
  if (party.phone) doc.text('Phone: ' + party.phone, 20, 54); doc.text('Generated: ' + formatDate(Date.now()), 140, 40);
  doc.line(20, 60, 190, 60);
  doc.setFont(undefined, 'bold'); doc.text('Date', 20, 70); doc.text('Type', 50, 70); doc.text('Note', 80, 70); doc.text('Amount', 160, 70);
  doc.setFont(undefined, 'normal'); let y = 80;
  all.forEach(t => { if (y > 270) { doc.addPage(); y = 20; } doc.text(formatDate(t.date), 20, y); doc.text(t.kind, 50, y); doc.text((t.note || '-').substring(0, 25), 80, y); doc.text(money(t.amount), 160, y); y += 9; });
  y += 5; doc.line(20, y, 190, y); y += 10;
  doc.setFont(undefined, 'bold'); doc.setFontSize(12);
  const totalSale = sales.reduce((s,x) => s + x.amount, 0); const totalPurch = purchases.reduce((s,x) => s + x.amount, 0);
  doc.text('Total Sales: ' + money(totalSale), 20, y); doc.text('Total Purchases: ' + money(totalPurch), 20, y + 9); doc.text('Net Balance: ' + money(totalSale - totalPurch), 20, y + 18);
  doc.setFontSize(9); doc.setFont(undefined, 'normal'); doc.text('Generated by NexusBooks', 105, 285, { align: 'center' });
  doc.save('Statement-' + party.name.replace(/\s+/g, '_') + '.pdf');
}
function exportData() {
  const blob = new Blob([JSON.stringify(DB, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob); const a = document.createElement('a');
  a.href = url; a.download = 'nexusbooks-backup-' + new Date().toISOString().slice(0,10) + '.json'; a.click(); URL.revokeObjectURL(url);
}
function importData(event) {
  const file = event.target.files[0]; if (!file) return;
  const reader = new FileReader();
  reader.onload = e => {
    try {
      const data = JSON.parse(e.target.result);
      if (data.parties) { if (confirm('Replace all current data?')) { DB = data; saveData(DB); applyTheme(); showView('home'); alert('Imported!'); } }
      else alert('Invalid file');
    } catch(err) { alert('Failed to read file'); }
  };
  reader.readAsText(file); event.target.value = '';
}
function clearAllData() {
  if (confirm('Delete ALL data?')) { if (confirm('Are you sure?')) { localStorage.removeItem(STORAGE_KEY); DB = loadData(); applyTheme(); showView('home'); } }
}
document.addEventListener('DOMContentLoaded', () => { applyTheme(); showView('home'); });
