'use strict';
const STORAGE_KEY = 'nexusbooks_sp_v2';
const OLD_STORAGE_KEY = 'nexusbooks_sp_v1';
const DEFAULT_DB = () => ({
  parties: [], transactions: [],
  settings: { theme: 'system', currency: 'INR', businessName: 'NexusBooks' },
  nextId: { party: 1, txn: 1 }
});
function loadData() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) return normalizeDB(JSON.parse(raw));
    // One-time compatibility migration from the earlier NexusBooks data shape.
    const oldRaw = localStorage.getItem(OLD_STORAGE_KEY);
    if (oldRaw) {
      const old = JSON.parse(oldRaw), migrated = DEFAULT_DB();
      migrated.parties = Array.isArray(old.parties) ? old.parties.map(p => ({...p, openingBalance: Number(p.openingBalance)||0})) : [];
      const legacy = [
        ...(old.sales || []).map(x => ({...x, type:'in', receiptNo:x.billNo || 'IN-'+x.id})),
        ...(old.purchases || []).map(x => ({...x, type:'out', receiptNo:x.billNo || 'OUT-'+x.id}))
      ];
      migrated.transactions = legacy.map(x => ({id:Number(x.id)||migrated.transactions.length+1, partyId:Number(x.partyId), type:x.type, amount:Number(x.amount)||0, note:x.note||'', date:Number(x.date)||Date.now(), receiptNo:x.receiptNo, createdAt:x.createdAt||Date.now()}));
      migrated.settings = {...migrated.settings, ...(old.settings||{})};
      migrated.nextId = {party: Math.max(0,...migrated.parties.map(p=>Number(p.id)||0))+1, txn: Math.max(0,...migrated.transactions.map(t=>Number(t.id)||0))+1};
      localStorage.setItem(STORAGE_KEY, JSON.stringify(migrated));
      return migrated;
    }
  } catch (e) { console.error('Could not load saved data', e); }
  return DEFAULT_DB();
}
function normalizeDB(data) {
  const d = DEFAULT_DB();
  if (!data || typeof data !== 'object') return d;
  d.parties = Array.isArray(data.parties) ? data.parties.map(p=>({...p, id:Number(p.id), openingBalance:Number(p.openingBalance)||0, type:p.type==='supplier'?'supplier':'customer'})) : [];
  if (Array.isArray(data.transactions)) d.transactions = data.transactions.map(t=>({...t, id:Number(t.id), partyId:Number(t.partyId), amount:Number(t.amount)||0, type:t.type==='out'?'out':'in', date:Number(t.date)||Date.now()}));
  else {
    d.transactions = [
      ...(data.sales||[]).map(t=>({...t,type:'in'})),
      ...(data.purchases||[]).map(t=>({...t,type:'out'}))
    ].map(t=>({...t,id:Number(t.id),partyId:Number(t.partyId),amount:Number(t.amount)||0,date:Number(t.date)||Date.now()}));
  }
  d.settings = {...d.settings, ...(data.settings||{})};
  d.nextId = {party: Math.max(Number(data.nextId?.party)||1, Math.max(0,...d.parties.map(p=>p.id||0))+1), txn: Math.max(Number(data.nextId?.txn)||1, Math.max(0,...d.transactions.map(t=>t.id||0))+1)};
  return d;
}
let DB = loadData(), currentPartyFilter = 'all', selectedPartyId = null, currentTxnType = 'in';
function saveData() { localStorage.setItem(STORAGE_KEY, JSON.stringify(DB)); }
function money(n) { return new Intl.NumberFormat('en-IN',{style:'currency',currency:DB.settings.currency||'INR',maximumFractionDigits:2}).format(Number(n)||0); }
function dateInputValue(ts) { const d=new Date(ts); return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`; }
function formatDate(ts) { return new Date(ts).toLocaleDateString('en-IN',{day:'2-digit',month:'short',year:'numeric'}); }
function esc(s) { return String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c])); }
function toast(msg) { const el=document.getElementById('toast'); el.textContent=msg; el.classList.remove('hidden'); clearTimeout(toast.timer); toast.timer=setTimeout(()=>el.classList.add('hidden'),2600); }
function applyTheme() { const mode=DB.settings.theme||'system'; const dark=mode==='dark'||(mode==='system'&&window.matchMedia('(prefers-color-scheme: dark)').matches); document.documentElement.classList.toggle('dark',dark); }
function toggleTheme() { DB.settings.theme=document.documentElement.classList.contains('dark')?'light':'dark'; saveData(); applyTheme(); }
function showView(name) {
  document.querySelectorAll('.view').forEach(v=>v.classList.add('hidden'));
  document.getElementById('view-'+name).classList.remove('hidden');
  document.querySelectorAll('.nav-btn').forEach(b=>{const a=b.dataset.view===name;b.classList.toggle('text-primary-600',a);b.classList.toggle('text-slate-400',!a);});
  if(name==='home') renderHome(); if(name==='parties') renderParties(); if(name==='txns') renderTxns();
}
function startOfMonth() { const d=new Date(); d.setDate(1); d.setHours(0,0,0,0); return d.getTime(); }
function partyBalance(p) {
  const ts=DB.transactions.filter(t=>t.partyId===p.id);
  const incoming=ts.filter(t=>t.type==='in').reduce((s,t)=>s+t.amount,0);
  const outgoing=ts.filter(t=>t.type==='out').reduce((s,t)=>s+t.amount,0);
  // Positive customer balance = customer owes the business.
  // Positive supplier balance = business owes the supplier.
  return p.type==='supplier' ? (Number(p.openingBalance)||0)+incoming-outgoing : (Number(p.openingBalance)||0)-incoming+outgoing;
}
function partyTotals(id) { const a=DB.transactions.filter(t=>t.partyId===id); return {in:a.filter(t=>t.type==='in').reduce((s,t)=>s+t.amount,0),out:a.filter(t=>t.type==='out').reduce((s,t)=>s+t.amount,0)}; }
function txnCard(t, compact=false) {
  const p=DB.parties.find(x=>x.id===t.partyId), incoming=t.type==='in';
  return `<div class="bg-white dark:bg-gray-900 rounded-xl p-3.5 card-shadow">
    <div class="flex items-start gap-3">
      <div class="w-10 h-10 shrink-0 rounded-full ${incoming?'bg-emerald-100 text-income':'bg-red-100 text-expense'} flex items-center justify-center font-bold">${incoming?'IN':'OUT'}</div>
      <div class="flex-1 min-w-0"><p class="font-semibold truncate">${esc(p?.name||'Unknown party')}</p><p class="text-xs text-slate-400">${formatDate(t.date)} · ${esc(t.receiptNo||'')}</p>${t.note?`<p class="text-xs text-slate-500 mt-1 break-words">${esc(t.note)}</p>`:''}</div>
      <p class="font-bold whitespace-nowrap ${incoming?'text-income':'text-expense'}">${incoming?'+':'−'}${money(t.amount)}</p>
    </div>
    ${compact?'':`<div class="flex gap-2 mt-3 pt-2 border-t border-slate-100 dark:border-gray-800">
      <button onclick="editTxn(${t.id})" class="flex-1 py-2 text-sm rounded-lg bg-slate-100 dark:bg-gray-800 font-medium">✏️ Edit</button>
      <button onclick="shareTxnImage(${t.id})" class="flex-1 py-2 text-sm rounded-lg bg-primary-50 dark:bg-indigo-950 text-primary-600 font-medium">↗ Share receipt</button>
      <button onclick="deleteTxn(${t.id})" class="py-2 px-3 text-sm rounded-lg bg-red-50 dark:bg-red-950 text-expense">🗑</button>
    </div>`}
  </div>`;
}
function renderHome() {
  const start=startOfMonth(), month=DB.transactions.filter(t=>t.date>=start);
  document.getElementById('home-in').textContent=money(month.filter(t=>t.type==='in').reduce((s,t)=>s+t.amount,0));
  document.getElementById('home-out').textContent=money(month.filter(t=>t.type==='out').reduce((s,t)=>s+t.amount,0));
  const recent=[...DB.transactions].sort((a,b)=>b.date-a.date||b.id-a.id).slice(0,8);
  document.getElementById('home-recent').innerHTML=recent.length?recent.map(t=>txnCard(t,true)).join(''):'<div class="bg-white dark:bg-gray-900 rounded-2xl p-6 text-center text-slate-400 card-shadow">No transactions yet.<br>Tap Payment In or Payment Out to begin.</div>';
}
function filterParties(type) {
  currentPartyFilter=type;
  ['all','customer','supplier'].forEach(x=>{const b=document.getElementById('pf-'+x);b.classList.toggle('active',x===type);});
  renderParties();
}
function renderParties() {
  const q=(document.getElementById('party-search')?.value||'').trim().toLowerCase();
  let list=DB.parties.filter(p=>(currentPartyFilter==='all'||p.type===currentPartyFilter)&&(`${p.name} ${p.phone||''}`.toLowerCase().includes(q)));
  list.sort((a,b)=>a.name.localeCompare(b.name));
  const el=document.getElementById('parties-list');
  el.innerHTML=list.length?list.map(p=>{const bal=partyBalance(p);return `<button onclick="openPartyDetail(${p.id})" class="w-full text-left bg-white dark:bg-gray-900 rounded-xl p-4 flex items-center gap-3 card-shadow">
    <div class="w-11 h-11 shrink-0 rounded-full bg-indigo-100 dark:bg-indigo-950 flex items-center justify-center font-bold text-primary-600">${esc(p.name.charAt(0).toUpperCase())}</div>
    <div class="flex-1 min-w-0"><p class="font-semibold truncate">${esc(p.name)}</p><p class="text-xs text-slate-400">${p.type==='customer'?'Customer':'Supplier'}${p.phone?' · '+esc(p.phone):''}</p></div>
    <div class="text-right"><p class="text-sm font-semibold ${bal>=0?'text-income':'text-expense'}">${money(Math.abs(bal))}</p><p class="text-[10px] text-slate-400">${bal===0?'Settled':bal>0?(p.type==='customer'?'Receivable':'Payable'):(p.type==='customer'?'Advance':'Advance paid')}</p></div>
  </button>`;}).join(''):'<div class="text-center py-12 text-slate-400">No matching parties.<br>Tap + to add a party.</div>';
}
function openAddParty() {
  document.getElementById('party-name').value='';document.getElementById('party-phone').value='';document.getElementById('party-type').value='customer';document.getElementById('party-opening').value='0';
  document.getElementById('modal-party').classList.remove('hidden');
}
function saveParty() {
  const name=document.getElementById('party-name').value.trim(), phone=document.getElementById('party-phone').value.trim(), type=document.getElementById('party-type').value, opening=Number(document.getElementById('party-opening').value)||0;
  if(!name){alert('Please enter party name.');return;} if(opening<0){alert('Opening balance cannot be negative.');return;}
  if(DB.parties.some(p=>p.name.toLowerCase()===name.toLowerCase()&&p.type===type)){if(!confirm('A party with this name and type already exists. Add another anyway?'))return;}
  const id=DB.nextId.party++;
  DB.parties.push({id,name,phone,type,openingBalance:opening,createdAt:Date.now()});saveData();closeModal('party');renderParties();toast('Party saved.');
}
function openPartyDetail(id) {
  selectedPartyId=id;const p=DB.parties.find(x=>x.id===id);if(!p)return;
  const totals=partyTotals(id),bal=partyBalance(p);
  document.getElementById('pd-name').textContent=p.name;
  document.getElementById('pd-type').textContent=(p.type==='customer'?'Customer':'Supplier')+(p.phone?' · '+p.phone:'');
  document.getElementById('pd-in').textContent=money(totals.in);document.getElementById('pd-out').textContent=money(totals.out);
  document.getElementById('pd-balance-label').textContent=bal>=0?(p.type==='customer'?'Receivable balance':'Payable balance'):(p.type==='customer'?'Customer advance':'Advance paid');
  document.getElementById('pd-balance').textContent=money(Math.abs(bal));
  const tx=DB.transactions.filter(t=>t.partyId===id).sort((a,b)=>b.date-a.date);
  document.getElementById('pd-txns').innerHTML=tx.length?tx.map(t=>txnCard(t)).join(''):'<p class="text-sm text-slate-400 text-center py-4">No transactions yet.</p>';
  document.getElementById('modal-party-detail').classList.remove('hidden');
}
function refreshPartyDetail(){if(selectedPartyId!==null&& !document.getElementById('modal-party-detail').classList.contains('hidden'))openPartyDetail(selectedPartyId);}
function openAddTxn(type='in') {
  if(!DB.parties.length){alert('Please add a customer or supplier first.');showView('parties');return;}
  document.getElementById('txn-id').value='';document.getElementById('txn-amount').value='';document.getElementById('txn-note').value='';
  document.getElementById('txn-date').value=dateInputValue(Date.now());document.getElementById('txn-modal-title').textContent='Add Transaction';
  document.getElementById('txn-save-btn').textContent='Save Transaction';
  document.getElementById('txn-party').innerHTML=DB.parties.slice().sort((a,b)=>a.name.localeCompare(b.name)).map(p=>`<option value="${p.id}">${esc(p.name)} (${p.type})</option>`).join('');
  setTxnType(type);document.getElementById('modal-txn').classList.remove('hidden');
}
function setTxnType(type) {
  currentTxnType=type;
  const a=document.getElementById('btn-type-in'),b=document.getElementById('btn-type-out');
  a.className='flex-1 py-3 rounded-xl font-medium '+(type==='in'?'bg-emerald-100 text-income':'bg-slate-100 dark:bg-gray-800 text-slate-500');
  b.className='flex-1 py-3 rounded-xl font-medium '+(type==='out'?'bg-red-100 text-expense':'bg-slate-100 dark:bg-gray-800 text-slate-500');
  document.getElementById('txn-modal-title').textContent=type==='in'?'Payment In':'Payment Out';
}
function editTxn(id) {
  const t=DB.transactions.find(x=>x.id===id);if(!t)return;
  document.getElementById('txn-id').value=String(id);
  document.getElementById('txn-party').innerHTML=DB.parties.slice().sort((a,b)=>a.name.localeCompare(b.name)).map(p=>`<option value="${p.id}">${esc(p.name)} (${p.type})</option>`).join('');
  document.getElementById('txn-party').value=String(t.partyId);document.getElementById('txn-amount').value=t.amount;document.getElementById('txn-note').value=t.note||'';
  document.getElementById('txn-date').value=dateInputValue(t.date);document.getElementById('txn-modal-title').textContent='Edit Transaction';document.getElementById('txn-save-btn').textContent='Update Transaction';
  setTxnType(t.type);document.getElementById('modal-party-detail').classList.add('hidden');document.getElementById('modal-txn').classList.remove('hidden');
}
function saveTxn() {
  const id=Number(document.getElementById('txn-id').value)||null,partyId=Number(document.getElementById('txn-party').value),amount=Number(document.getElementById('txn-amount').value),note=document.getElementById('txn-note').value.trim(),dateStr=document.getElementById('txn-date').value;
  if(!DB.parties.some(p=>p.id===partyId)){alert('Please select a valid party.');return;}
  if(!Number.isFinite(amount)||amount<=0){alert('Please enter an amount greater than zero.');return;}
  const date=dateStr?new Date(dateStr+'T12:00:00').getTime():Date.now();
  if(!Number.isFinite(date)){alert('Please enter a valid date.');return;}
  if(id){const t=DB.transactions.find(x=>x.id===id);if(!t)return;t.partyId=partyId;t.amount=amount;t.note=note;t.date=date;t.type=currentTxnType;}
  else {const newId=DB.nextId.txn++;DB.transactions.push({id:newId,partyId,amount,note,date,type:currentTxnType,receiptNo:(currentTxnType==='in'?'IN-':'OUT-')+String(newId).padStart(5,'0'),createdAt:Date.now()});}
  saveData();closeModal('txn');renderHome();renderTxns();renderParties();refreshPartyDetail();toast(id?'Transaction updated.':'Transaction saved.');
}
function deleteTxn(id) {
  const t=DB.transactions.find(x=>x.id===id);if(!t)return;
  if(!confirm(`Delete ${t.receiptNo||'this transaction'}? This cannot be undone.`))return;
  DB.transactions=DB.transactions.filter(x=>x.id!==id);saveData();renderHome();renderTxns();renderParties();refreshPartyDetail();toast('Transaction deleted.');
}
function renderTxns() {
  const q=(document.getElementById('txn-search')?.value||'').trim().toLowerCase(),filter=document.getElementById('txn-filter')?.value||'all';
  const list=DB.transactions.filter(t=>{
    if(filter!=='all'&&t.type!==filter)return false;const p=DB.parties.find(x=>x.id===t.partyId);
    const hay=[p?.name,p?.phone,t.note,t.amount,t.receiptNo,formatDate(t.date),dateInputValue(t.date),t.type].join(' ').toLowerCase();
    return hay.includes(q);
  }).sort((a,b)=>b.date-a.date||b.id-a.id);
  document.getElementById('txns-list').innerHTML=list.length?list.map(t=>txnCard(t)).join(''):'<div class="text-center py-12 text-slate-400">No matching transactions.</div>';
}
function closeModal(name){document.getElementById('modal-'+name).classList.add('hidden');}
function receiptCanvas(t, statement=false) {
  const p=DB.parties.find(x=>x.id===t.partyId);const scale=2,w=720,pad=52;
  const c=document.createElement('canvas');c.width=w*scale;c.height=(statement?900:760)*scale;
  const x=c.getContext('2d');x.scale(scale,scale);
  x.fillStyle='#ffffff';x.fillRect(0,0,w,c.height/scale);
  const round=(xx,yy,ww,hh,r,fill)=>{x.fillStyle=fill;x.beginPath();x.roundRect(xx,yy,ww,hh,r);x.fill();};
  round(0,0,w,150,0,'#4f46e5');
  x.fillStyle='#fff';x.textAlign='center';x.font='bold 34px Arial';x.fillText(DB.settings.businessName||'NexusBooks',w/2,62);
  x.font='600 22px Arial';x.fillText(statement?'PARTY STATEMENT':'PAYMENT RECEIPT',w/2,105);
  x.textAlign='left';x.fillStyle='#64748b';x.font='20px Arial';
  let y=205;
  const row=(label,value)=>{x.fillStyle='#64748b';x.font='18px Arial';x.fillText(label,pad,y);x.fillStyle='#0f172a';x.font='bold 19px Arial';x.textAlign='right';x.fillText(String(value),w-pad,y);x.textAlign='left';y+=54;};
  if(!statement){
    row('Receipt number',t.receiptNo||'-');row('Date',formatDate(t.date));row('Party',p?.name||'Unknown');row('Phone',p?.phone||'-');row('Payment type',t.type==='in'?'Payment In':'Payment Out');
    round(pad,y+4,w-2*pad,128,18,t.type==='in'?'#ecfdf5':'#fef2f2');
    x.fillStyle=t.type==='in'?'#047857':'#b91c1c';x.textAlign='center';x.font='bold 42px Arial';x.fillText(money(t.amount),w/2,y+66);
    x.font='bold 19px Arial';x.fillText(t.type==='in'?'AMOUNT RECEIVED':'AMOUNT PAID',w/2,y+101);x.textAlign='left';
    y+=178;x.fillStyle='#64748b';x.font='18px Arial';x.fillText('Note',pad,y);x.fillStyle='#0f172a';x.font='19px Arial';wrapText(x,t.note||'-',pad,y+32,w-2*pad,28);
    y+=100;
  } else {
    row('Party',p?.name||'Unknown');row('Party type',p?.type==='supplier'?'Supplier':'Customer');row('Opening balance',money(p?.openingBalance||0));
    const tx=DB.transactions.filter(z=>z.partyId===t.partyId).sort((a,b)=>a.date-b.date);
    const totalIn=tx.filter(z=>z.type==='in').reduce((s,z)=>s+z.amount,0),totalOut=tx.filter(z=>z.type==='out').reduce((s,z)=>s+z.amount,0);
    row('Total Payment In',money(totalIn));row('Total Payment Out',money(totalOut));row(p?.type==='supplier'?'Payable balance':'Receivable balance',money(Math.abs(partyBalance(p))));
    y+=15;x.fillStyle='#0f172a';x.font='bold 17px Arial';x.fillText('Recent transactions',pad,y);y+=35;
    tx.slice(-8).forEach(z=>{x.fillStyle='#475569';x.font='16px Arial';x.fillText(formatDate(z.date)+'  '+(z.type==='in'?'Payment In':'Payment Out'),pad,y);x.textAlign='right';x.fillStyle=z.type==='in'?'#059669':'#dc2626';x.fillText(money(z.amount),w-pad,y);x.textAlign='left';y+=34;});
  }
  x.fillStyle='#94a3b8';x.textAlign='center';x.font='16px Arial';x.fillText('Generated by NexusBooks',w/2,c.height/scale-34);x.textAlign='left';
  return c;
}
function wrapText(ctx,text,x,y,maxWidth,lineHeight){const words=String(text).split(/\s+/);let line='';for(const word of words){const test=line?line+' '+word:word;if(ctx.measureText(test).width>maxWidth&&line){ctx.fillText(line,x,y);line=word;y+=lineHeight;}else line=test;}if(line)ctx.fillText(line,x,y);}
async function shareCanvas(canvas,fileName) {
  const blob=await new Promise(resolve=>canvas.toBlob(resolve,'image/png'));
  if(!blob){alert('Could not create receipt image. Please try again.');return;}
  const file=new File([blob],fileName,{type:'image/png'});
  if(navigator.canShare&&navigator.canShare({files:[file]})&&navigator.share){
    try{await navigator.share({files:[file],title:'NexusBooks receipt',text:'Payment receipt'});return;}
    catch(e){if(e.name==='AbortError')return;console.warn('Native share failed',e);}
  }
  const url=URL.createObjectURL(blob),a=document.createElement('a');a.href=url;a.download=fileName;a.click();setTimeout(()=>URL.revokeObjectURL(url),1500);
  toast('Image saved. Attach it in WhatsApp or Gmail.');
}
async function shareTxnImage(id) {
  const t=DB.transactions.find(x=>x.id===id);if(!t)return;
  try{await shareCanvas(receiptCanvas(t),`${t.receiptNo||'NexusBooks-receipt'}.png`);}catch(e){console.error(e);alert('Unable to prepare receipt image.');}
}
async function shareStatementImage() {
  const p=DB.parties.find(x=>x.id===selectedPartyId);if(!p)return;
  try{await shareCanvas(receiptCanvas({party
