/* Hisaab — data, storage and money maths. Everything stays on this device (localStorage). */
(function () {
  'use strict';
  const KEY = 'hisaab.v1';

  /* ---------- small utils ---------- */
  const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
  const pad = (n) => String(n).padStart(2, '0');
  const iso = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  const parse = (s) => { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d); };
  const today = () => iso(new Date());
  const addDays = (s, n) => { const d = parse(s); d.setDate(d.getDate() + n); return iso(d); };
  const daysBetween = (a, b) => Math.round((parse(b) - parse(a)) / 86400000);
  const r2 = (n) => Math.round((Number(n) || 0) * 100) / 100;

  /* ---------- defaults ---------- */
  const DEFAULT_CATS = [
    ['food', 'Food & Dining', '🍔', '#ff8a4c', 'expense'],
    ['groceries', 'Groceries', '🛒', '#3ecf8e', 'expense'],
    ['transport', 'Transport', '🚕', '#5b8cff', 'expense'],
    ['shopping', 'Shopping', '🛍️', '#e467c8', 'expense'],
    ['bills', 'Bills & Utilities', '💡', '#f5c542', 'expense'],
    ['rent', 'Rent & Home', '🏠', '#a78bfa', 'expense'],
    ['subscriptions', 'Subscriptions', '📺', '#ff5d73', 'expense'],
    ['health', 'Health', '💊', '#2dd4bf', 'expense'],
    ['fuel', 'Fuel', '⛽', '#fb923c', 'expense'],
    ['travel', 'Travel', '✈️', '#38bdf8', 'expense'],
    ['entertainment', 'Fun', '🎬', '#c084fc', 'expense'],
    ['education', 'Education', '📚', '#60a5fa', 'expense'],
    ['personal', 'Personal Care', '💇', '#f472b6', 'expense'],
    ['gifts', 'Gifts & Family', '🎁', '#fb7185', 'expense'],
    ['emi', 'EMI & Loans', '🏦', '#94a3b8', 'expense'],
    ['other', 'Other', '📦', '#9ca3af', 'expense'],
    ['salary', 'Salary', '💼', '#22c55e', 'income'],
    ['freelance', 'Side income', '🧑‍💻', '#14b8a6', 'income'],
    ['refund', 'Refunds', '↩️', '#84cc16', 'income'],
    ['interest', 'Interest', '📈', '#10b981', 'income'],
    ['otherinc', 'Other income', '💰', '#a3e635', 'income']
  ].map(([id, name, icon, color, type]) => ({ id, name, icon, color, type, hidden: false }));

  const DEFAULT_ACCOUNTS = [
    { id: 'cash', name: 'Cash', type: 'cash', icon: '💵', color: '#3ecf8e', opening: 0 },
    { id: 'bank', name: 'Bank / UPI', type: 'bank', icon: '🏦', color: '#5b8cff', opening: 0 }
  ];

  const blank = () => ({
    v: 1,
    settings: { currency: 'INR', startDay: 1, theme: 'dark', pinHash: null, name: '', onboarded: false, haptics: true },
    accounts: DEFAULT_ACCOUNTS.map((a) => Object.assign({}, a)),
    categories: DEFAULT_CATS.map((c) => Object.assign({}, c)),
    txs: [],
    budgets: { total: 0, cats: {} },
    bills: [],
    goals: [],
    memory: {} // note → categoryId, learned from what you enter
  });

  let S = blank();

  function load() {
    try {
      const raw = localStorage.getItem(KEY);
      if (raw) {
        const d = JSON.parse(raw);
        S = Object.assign(blank(), d);
        S.settings = Object.assign(blank().settings, d.settings || {});
        S.budgets = Object.assign({ total: 0, cats: {} }, d.budgets || {});
      }
    } catch (e) { console.warn(e); }
    const made = runBills();
    if (made) save();
    return S;
  }
  function save() {
    try { localStorage.setItem(KEY, JSON.stringify(S)); return true; }
    catch (e) { window.UI && UI.toast('Storage is full — export a backup and delete old receipts'); return false; }
  }
  function reset() { S = blank(); save(); }
  function replace(data) {
    if (!data || !Array.isArray(data.txs) || !Array.isArray(data.accounts)) throw new Error('Not a Hisaab backup');
    S = Object.assign(blank(), data);
    S.settings = Object.assign(blank().settings, data.settings || {});
    save();
  }

  /* ---------- money formatting ---------- */
  const fmtCache = {};
  function fmt(n, opts) {
    opts = opts || {};
    const cur = S.settings.currency || 'INR';
    const whole = !opts.dec && !opts.short && Math.abs(n) >= 100; // ₹2,260 not ₹2,259.57 — exact amounts stay in the edit screen
    const key = cur + (opts.short ? 's' : '') + (opts.dec ? 'd' : '') + (whole ? 'w' : '');
    if (!fmtCache[key]) {
      try {
        fmtCache[key] = new Intl.NumberFormat(cur === 'INR' ? 'en-IN' : undefined, {
          style: 'currency', currency: cur,
          minimumFractionDigits: opts.dec ? 2 : 0, maximumFractionDigits: opts.dec ? 2 : whole ? 0 : (opts.short ? 1 : 2),
          notation: opts.short ? 'compact' : 'standard'
        });
      } catch (e) { fmtCache[key] = { format: (v) => cur + ' ' + v.toFixed(2) }; }
    }
    let s = fmtCache[key].format(Math.abs(n) < 0.005 ? 0 : n);
    if (!opts.dec && !opts.short) s = s.replace(/\.00$/, '');
    return s;
  }
  function symbol() {
    try { return (0).toLocaleString('en', { style: 'currency', currency: S.settings.currency, maximumFractionDigits: 0 }).replace(/\d/g, '').trim(); }
    catch (e) { return S.settings.currency; }
  }

  /* ---------- lookups ---------- */
  const cat = (id) => S.categories.find((c) => c.id === id) || { id: 'other', name: 'Other', icon: '📦', color: '#9ca3af', type: 'expense' };
  const acc = (id) => S.accounts.find((a) => a.id === id) || { id, name: 'Deleted account', icon: '❔', color: '#888', type: 'bank' };
  const catsOf = (type) => S.categories.filter((c) => c.type === type && !c.hidden);

  /* ---------- month cycle (respects "month starts on day N", e.g. salary day) ---------- */
  function cycleOf(dateStr, offset) {
    const sd = Math.min(28, Math.max(1, S.settings.startDay || 1));
    const d = parse(dateStr || today());
    let y = d.getFullYear(), m = d.getMonth();
    if (d.getDate() < sd) m -= 1;
    m += offset || 0;
    const start = new Date(y, m, sd);
    const end = new Date(y, m + 1, sd - 1);
    const s = iso(start), e = iso(end);
    const label = sd === 1
      ? start.toLocaleString('en', { month: 'long', year: 'numeric' })
      : `${start.getDate()} ${start.toLocaleString('en', { month: 'short' })} – ${end.getDate()} ${end.toLocaleString('en', { month: 'short' })}`;
    const shortLabel = start.toLocaleString('en', { month: 'short' }) + (sd === 1 ? '' : ` ${sd}`);
    return { start: s, end: e, label, shortLabel, key: s.slice(0, 7), days: daysBetween(s, e) + 1 };
  }
  const inRange = (t, c) => t.date >= c.start && t.date <= c.end;

  /* ---------- aggregates ---------- */
  function txIn(c) { return S.txs.filter((t) => inRange(t, c)); }
  function totals(c) {
    let income = 0, expense = 0;
    txIn(c).forEach((t) => { if (t.type === 'income') income += t.amount; else if (t.type === 'expense') expense += t.amount; });
    return { income: r2(income), expense: r2(expense), net: r2(income - expense) };
  }
  function byCategory(c, type) {
    const m = {};
    txIn(c).forEach((t) => { if (t.type === (type || 'expense')) m[t.categoryId] = (m[t.categoryId] || 0) + t.amount; });
    return Object.keys(m).map((id) => ({ id, cat: cat(id), amount: r2(m[id]) })).sort((a, b) => b.amount - a.amount);
  }
  function spentInCat(c, catId) {
    return r2(txIn(c).reduce((s, t) => s + (t.type === 'expense' && t.categoryId === catId ? t.amount : 0), 0));
  }
  /* cumulative daily spend across a cycle, for the "this month vs last month" chart */
  function cumulative(c) {
    const out = new Array(c.days).fill(0);
    txIn(c).forEach((t) => { if (t.type === 'expense') out[daysBetween(c.start, t.date)] += t.amount; });
    for (let i = 1; i < out.length; i++) out[i] += out[i - 1];
    return out.map(r2);
  }
  function dailyTotals(c) {
    const m = {};
    txIn(c).forEach((t) => { if (t.type === 'expense') m[t.date] = (m[t.date] || 0) + t.amount; });
    return m;
  }

  function accountBalance(id) {
    const a = acc(id);
    let b = Number(a.opening) || 0;
    S.txs.forEach((t) => {
      if (t.type === 'expense' && t.accountId === id) b -= t.amount;
      else if (t.type === 'income' && t.accountId === id) b += t.amount;
      else if (t.type === 'transfer') { if (t.accountId === id) b -= t.amount; if (t.toAccountId === id) b += t.amount; }
    });
    return r2(b);
  }
  function netWorth() { return r2(S.accounts.filter((a) => !a.archived).reduce((s, a) => s + accountBalance(a.id), 0)); }

  /* ---------- budgets (with optional rollover, like Copilot / YNAB) ---------- */
  function catBudget(catId, c) {
    const b = S.budgets.cats[catId];
    if (!b || !(b.amount > 0)) return null;
    let carry = 0;
    if (b.rollover) {
      // add up leftover (or overspend) from every cycle since the budget was set, up to the previous one
      const since = b.since || c.key;
      for (let i = -1; i > -36; i--) {
        const pc = cycleOf(c.start, i);
        if (pc.key < since) break;
        carry += b.amount - spentInCat(pc, catId);
      }
    }
    const limit = r2(b.amount + carry);
    const spent = spentInCat(c, catId);
    return { base: b.amount, carry: r2(carry), limit, spent, left: r2(limit - spent), pct: limit > 0 ? spent / limit : 1, rollover: !!b.rollover };
  }
  function budgetSummary(c) {
    const catIds = Object.keys(S.budgets.cats).filter((id) => S.budgets.cats[id] && S.budgets.cats[id].amount > 0);
    const per = catIds.map((id) => Object.assign({ id, cat: cat(id) }, catBudget(id, c))).sort((a, b) => b.pct - a.pct);
    const catSum = r2(per.reduce((s, x) => s + x.limit, 0));
    const total = S.budgets.total > 0 ? S.budgets.total : catSum;
    const spent = totals(c).expense;
    return { per, total: r2(total), spent, left: r2(total - spent), pct: total > 0 ? spent / total : 0, has: total > 0 };
  }
  /* "safe to spend today": what's left, minus unpaid bills due this cycle, spread over remaining days */
  function safeToSpend(c) {
    const b = budgetSummary(c);
    if (!b.has) return null;
    const t = today();
    const daysLeft = t > c.end ? 0 : t < c.start ? c.days : daysBetween(t, c.end) + 1;
    const upcomingBills = r2(upcoming(c.end).filter((x) => x.date >= t && x.bill.kind !== 'income').reduce((s, x) => s + x.bill.amount, 0));
    const spendable = r2(b.left - upcomingBills);
    return { daysLeft, perDay: daysLeft ? Math.floor(Math.max(0, spendable) / daysLeft) : 0, spendable, upcomingBills, left: b.left };
  }
  /* suggest budgets from average spend of the last 3 full cycles */
  function suggestBudgets() {
    const c = cycleOf(today());
    const sums = {};
    let n = 0;
    for (let i = -1; i >= -3; i--) {
      const pc = cycleOf(c.start, i);
      const bc = byCategory(pc, 'expense');
      if (bc.length) n++;
      bc.forEach((x) => (sums[x.id] = (sums[x.id] || 0) + x.amount));
    }
    if (!n) byCategory(c, 'expense').forEach((x) => (sums[x.id] = x.amount)), (n = 1);
    const out = {};
    Object.keys(sums).forEach((id) => { const v = sums[id] / n; out[id] = v >= 1000 ? Math.ceil(v / 500) * 500 : Math.ceil(v / 100) * 100; });
    return out;
  }

  /* ---------- bills & subscriptions ---------- */
  function nextDate(d, freq, anchor) {
    const x = parse(d);
    if (freq === 'weekly') x.setDate(x.getDate() + 7);
    else if (freq === 'monthly' || freq === 'quarterly' || freq === 'yearly') {
      const add = freq === 'monthly' ? 1 : freq === 'quarterly' ? 3 : 12;
      x.setDate(1); x.setMonth(x.getMonth() + add);
      const last = new Date(x.getFullYear(), x.getMonth() + 1, 0).getDate();
      x.setDate(Math.min(anchor || parse(d).getDate(), last));
    } else return null;
    return iso(x);
  }
  function billTx(b, date) {
    return { id: uid(), type: b.kind === 'income' ? 'income' : 'expense', amount: b.amount, categoryId: b.categoryId, accountId: b.accountId, date, note: b.name, tags: [], created: Date.now(), billId: b.id };
  }
  /* auto-add bills marked "auto"; returns how many were added */
  function runBills() {
    let n = 0;
    const t = today();
    S.bills.forEach((b) => {
      if (!b.auto || b.paused) return;
      let guard = 0;
      while (b.next && b.next <= t && guard++ < 60) {
        S.txs.push(billTx(b, b.next));
        b.next = nextDate(b.next, b.freq, b.anchor);
        n++;
      }
    });
    return n;
  }
  function payBill(id, date) {
    const b = S.bills.find((x) => x.id === id);
    if (!b) return null;
    const tx = billTx(b, date || today());
    S.txs.push(tx);
    b.next = nextDate(b.next, b.freq, b.anchor);
    return tx;
  }
  /* occurrences of active bills up to a date */
  function upcoming(until) {
    const out = [];
    S.bills.forEach((b) => {
      if (b.paused || !b.next) return;
      let d = b.next, g = 0;
      while (d && d <= until && g++ < 60) { out.push({ bill: b, date: d }); d = nextDate(d, b.freq, b.anchor); }
    });
    return out.sort((a, b) => (a.date < b.date ? -1 : 1));
  }
  function monthlyCost(b) {
    return b.freq === 'weekly' ? b.amount * 52 / 12 : b.freq === 'quarterly' ? b.amount / 3 : b.freq === 'yearly' ? b.amount / 12 : b.amount;
  }

  /* ---------- goals ---------- */
  function goalInfo(g) {
    const saved = r2((g.history || []).reduce((s, h) => s + h.amount, 0));
    const pct = g.target > 0 ? Math.min(1, saved / g.target) : 0;
    let perMonth = null;
    if (g.deadline && saved < g.target) {
      const months = Math.max(1, Math.ceil(daysBetween(today(), g.deadline) / 30.44));
      perMonth = r2((g.target - saved) / months);
    }
    return { saved, pct, left: r2(Math.max(0, g.target - saved)), perMonth, done: saved >= g.target };
  }

  /* ---------- smart helpers ---------- */
  const KEYWORDS = [
    [/swiggy|zomato|restaurant|cafe|coffee|chai|tea|lunch|dinner|breakfast|pizza|burger|biryani|dominos|kfc|mcdonald|starbucks|food|eat|snack|dhaba|bakery/i, 'food'],
    [/blinkit|zepto|instamart|bigbasket|dmart|grocery|groceries|kirana|vegetable|sabzi|milk|fruits|jiomart|more retail/i, 'groceries'],
    [/uber|ola|rapido|metro|auto|cab|taxi|bus|train|irctc|parking|toll|fastag|namma|redbus/i, 'transport'],
    [/petrol|diesel|fuel|hpcl|bpcl|indian oil|iocl|shell|cng/i, 'fuel'],
    [/amazon|flipkart|myntra|ajio|meesho|nykaa|shopping|mall|clothes|shoes|decathlon|croma|reliance digital/i, 'shopping'],
    [/electricity|bijli|bescom|tata power|adani|water|gas|cylinder|lpg|broadband|wifi|internet|jio|airtel|vi |vodafone|bsnl|recharge|dth|bill/i, 'bills'],
    [/rent|maintenance|society|maid|cook|plumber|electrician|furniture|ikea/i, 'rent'],
    [/netflix|spotify|prime|hotstar|youtube|apple|google one|icloud|chatgpt|claude|subscription|zee5|sonyliv|jiocinema|disney/i, 'subscriptions'],
    [/pharmacy|medicine|chemist|apollo|1mg|pharmeasy|netmeds|doctor|hospital|clinic|lab|gym|cult/i, 'health'],
    [/flight|indigo|air india|vistara|hotel|oyo|makemytrip|goibibo|airbnb|trip|travel|booking\.com|cleartrip/i, 'travel'],
    [/movie|pvr|inox|bookmyshow|concert|game|steam|playstation|party|club|bar|beer|pub/i, 'entertainment'],
    [/course|udemy|coursera|book|kindle|school|college|fees|tuition|exam/i, 'education'],
    [/salon|haircut|spa|grooming|urban company|cosmetic/i, 'personal'],
    [/gift|donation|temple|wedding|birthday|family|parents|mom|dad/i, 'gifts'],
    [/emi|loan|credit card bill|cc bill|repayment|bajaj finserv/i, 'emi'],
    [/salary|payroll|stipend/i, 'salary'],
    [/refund|cashback|reversal/i, 'refund'],
    [/interest|dividend/i, 'interest']
  ];
  function guessCategory(text, type) {
    const k = String(text || '').trim().toLowerCase();
    if (!k) return null;
    if (S.memory[k] && cat(S.memory[k]).type === type) return S.memory[k];
    for (const [re, id] of KEYWORDS) if (re.test(k) && cat(id).type === type && S.categories.some((c) => c.id === id && !c.hidden)) return id;
    return null;
  }
  function remember(note, catId) {
    const k = String(note || '').trim().toLowerCase();
    if (k && k.length < 60) S.memory[k] = catId;
  }
  /* notes you've used before, most frequent first (for autocomplete) */
  function noteSuggestions(prefix, type) {
    const p = prefix.trim().toLowerCase();
    const m = {};
    S.txs.forEach((t) => { if (t.note && t.type === type && t.note.toLowerCase().startsWith(p) && t.note.toLowerCase() !== p) m[t.note] = (m[t.note] || 0) + 1; });
    return Object.keys(m).sort((a, b) => m[b] - m[a]).slice(0, 4);
  }

  /* Read an Indian bank / UPI SMS or notification and pull out amount, type and merchant */
  function parseSMS(text) {
    const s = String(text || '').replace(/\s+/g, ' ');
    const am = s.match(/(?:rs\.?|inr|₹)\s*([\d,]+(?:\.\d{1,2})?)/i) || s.match(/([\d,]+(?:\.\d{1,2})?)\s*(?:rs|inr|₹)/i);
    if (!am) return null;
    const amount = Number(am[1].replace(/,/g, ''));
    if (!(amount > 0)) return null;
    const credit = /\b(credited|received|deposited|refund|cashback|credit of)\b/i.test(s) && !/\b(debited|spent|paid|sent|withdrawn|purchase)\b/i.test(s.slice(0, s.search(/credited|received|deposited|refund|cashback|credit of/i) + 1));
    let merchant = '';
    const mm = s.match(/(?:\bto\b|\bat\b|\btowards\b|\bfor\b|VPA|paid to|spent on|info:?)\s*:?\s*([A-Za-z0-9@&._' -]{2,40}?)(?=\s+(?:on|ref|via|using|upi|avl|avail|bal|txn|from|dated|\d)|[.,;]|$)/i);
    if (mm) merchant = mm[1].trim().replace(/\s{2,}/g, ' ').replace(/^(vpa|upi|a\/c)\s+/i, '');
    if (!merchant && credit) { const fm = s.match(/\bfrom\s+(?:vpa\s+)?([A-Za-z0-9@&._' -]{2,40}?)(?=\s+(?:on|ref|via|upi|avl|bal|txn|\d)|[.,;]|$)/i); if (fm) merchant = fm[1].trim(); }
    if (/@/.test(merchant)) merchant = merchant.split('@')[0].replace(/[._-]+/g, ' ');
    merchant = merchant.replace(/\b(a\/c|ac|acct|account|xx+\d*)\b.*$/i, '').trim();
    let date = null;
    const im = s.match(/\b(20\d\d)-(\d{2})-(\d{2})\b/);
    const dm = im ? [null, im[3], im[2], im[1]] : s.match(/\b(\d{1,2})[-/ ](\d{1,2}|[A-Za-z]{3})[-/ ](\d{2,4})\b/);
    if (dm) {
      const mon = isNaN(dm[2]) ? 'janfebmaraprmayjunjulaugsepoctnovdec'.indexOf(dm[2].toLowerCase()) / 3 : Number(dm[2]) - 1;
      let yr = Number(dm[3]); if (yr < 100) yr += 2000;
      const d = new Date(yr, mon, Number(dm[1]));
      if (!isNaN(d) && mon >= 0 && iso(d) <= today()) date = iso(d);
    }
    const type = credit ? 'income' : 'expense';
    return { amount, type, note: merchant ? merchant.replace(/\b\w/g, (c) => c.toUpperCase()).slice(0, 40) : '', date, categoryId: guessCategory(merchant || s, type) };
  }

  /* safe arithmetic for the keypad: "120+80-15" */
  function evalExpr(str) {
    const s = String(str || '').replace(/,/g, '');
    if (!/^[\d.+\-×÷*/ ]*$/.test(s)) return NaN;
    const clean = s.replace(/×/g, '*').replace(/÷/g, '/').replace(/[+\-*/.]+$/, '');
    if (!clean) return 0;
    try { const v = Function('"use strict";return (' + clean + ')')(); return isFinite(v) ? r2(v) : NaN; } catch (e) { return NaN; }
  }

  /* ---------- CSV ---------- */
  function csvEsc(v) { v = String(v == null ? '' : v); return /[",\n]/.test(v) ? '"' + v.replace(/"/g, '""') + '"' : v; }
  function toCSV(list) {
    const rows = [['Date', 'Type', 'Amount', 'Category', 'Account', 'To account', 'Note', 'Tags']];
    list.slice().sort((a, b) => (a.date < b.date ? -1 : 1)).forEach((t) => rows.push([t.date, t.type, t.amount, t.type === 'transfer' ? '' : cat(t.categoryId).name, acc(t.accountId).name, t.toAccountId ? acc(t.toAccountId).name : '', t.note || '', (t.tags || []).join(' ')]));
    return rows.map((r) => r.map(csvEsc).join(',')).join('\n');
  }
  function parseCSV(text) {
    const rows = [];
    let row = [], f = '', q = false;
    for (let i = 0; i < text.length; i++) {
      const ch = text[i];
      if (q) { if (ch === '"') { if (text[i + 1] === '"') { f += '"'; i++; } else q = false; } else f += ch; }
      else if (ch === '"') q = true;
      else if (ch === ',') { row.push(f); f = ''; }
      else if (ch === '\n' || ch === '\r') { if (ch === '\r' && text[i + 1] === '\n') i++; row.push(f); rows.push(row); row = []; f = ''; }
      else f += ch;
    }
    if (f || row.length) { row.push(f); rows.push(row); }
    return rows.filter((r) => r.some((x) => x.trim()));
  }
  /* import rows of a CSV exported by Hisaab or a simple bank statement (date, description, debit, credit / amount) */
  function importCSV(text, accountId) {
    const rows = parseCSV(text);
    if (rows.length < 2) throw new Error('No rows found');
    const h = rows[0].map((x) => x.trim().toLowerCase());
    const col = (...names) => h.findIndex((x) => names.some((n) => x.includes(n)));
    const ci = { date: col('date'), type: col('type'), amount: col('amount'), debit: col('debit', 'withdrawal', 'dr'), credit: col('credit', 'deposit', 'cr'), note: col('note', 'description', 'narration', 'details', 'particulars', 'remarks'), cat: col('category') };
    if (ci.date < 0) throw new Error('Could not find a Date column');
    const added = [];
    rows.slice(1).forEach((r) => {
      const ds = (r[ci.date] || '').trim();
      let d = null;
      let m = ds.match(/^(\d{4})-(\d{1,2})-(\d{1,2})/);
      if (m) d = `${m[1]}-${pad(m[2])}-${pad(m[3])}`;
      else if ((m = ds.match(/^(\d{1,2})[/\-. ](\d{1,2}|[A-Za-z]{3})[/\-. ](\d{2,4})/))) {
        const mon = isNaN(m[2]) ? 'janfebmaraprmayjunjulaugsepoctnovdec'.indexOf(m[2].toLowerCase()) / 3 + 1 : Number(m[2]);
        let y = Number(m[3]); if (y < 100) y += 2000;
        d = `${y}-${pad(mon)}-${pad(m[1])}`;
      }
      if (!d) return;
      const num = (v) => Number(String(v || '').replace(/[^\d.-]/g, '')) || 0;
      let amount, type;
      if (ci.debit >= 0 || ci.credit >= 0) {
        const dr = num(r[ci.debit]), cr = num(r[ci.credit]);
        if (dr > 0) { amount = dr; type = 'expense'; } else if (cr > 0) { amount = cr; type = 'income'; } else return;
      } else if (ci.amount >= 0) {
        const v = num(r[ci.amount]);
        if (!v) return;
        const t = ci.type >= 0 ? (r[ci.type] || '').toLowerCase() : '';
        type = t.includes('income') || t.includes('credit') ? 'income' : t.includes('transfer') ? 'skip' : v < 0 || t.includes('expense') || t.includes('debit') ? 'expense' : 'expense';
        if (type === 'skip') return;
        amount = Math.abs(v);
      } else return;
      const note = ci.note >= 0 ? (r[ci.note] || '').trim().slice(0, 60) : '';
      let categoryId = null;
      if (ci.cat >= 0) { const cn = (r[ci.cat] || '').trim().toLowerCase(); const c = S.categories.find((x) => x.name.toLowerCase() === cn && x.type === type); if (c) categoryId = c.id; }
      categoryId = categoryId || guessCategory(note, type) || (type === 'income' ? 'otherinc' : 'other');
      added.push({ id: uid(), type, amount: r2(amount), categoryId, accountId, date: d, note, tags: [], created: Date.now() });
    });
    S.txs.push(...added);
    return added.length;
  }

  /* ---------- demo data (so you can try the app) ---------- */
  function demo() {
    const t = today();
    const rnd = (a, b) => Math.round(a + Math.random() * (b - a));
    S.accounts = [
      { id: 'cash', name: 'Cash', type: 'cash', icon: '💵', color: '#3ecf8e', opening: 2500 },
      { id: 'bank', name: 'Savings A/c', type: 'bank', icon: '🏦', color: '#5b8cff', opening: 48000 },
      { id: 'card', name: 'Credit Card', type: 'card', icon: '💳', color: '#ff5d73', opening: 0 }
    ];
    S.txs = [];
    const push = (date, type, amount, categoryId, accountId, note) => S.txs.push({ id: uid(), type, amount, categoryId, accountId, date, note, tags: [], created: Date.now() });
    for (let m = -3; m <= 0; m++) {
      const c = cycleOf(t, m);
      const last = m === 0 ? t : c.end;
      push(c.start, 'income', 85000, 'salary', 'bank', 'Salary');
      push(addDays(c.start, 1), 'expense', 18000, 'rent', 'bank', 'Rent');
      for (let d = c.start; d <= last; d = addDays(d, 1)) {
        if (Math.random() < 0.55) push(d, 'expense', rnd(80, 450), 'food', Math.random() < 0.3 ? 'cash' : 'card', ['Swiggy', 'Zomato', 'Chai & snacks', 'Lunch', 'Cafe'][rnd(0, 4)]);
        if (Math.random() < 0.35) push(d, 'expense', rnd(60, 320), 'transport', 'bank', ['Uber', 'Metro', 'Rapido', 'Auto'][rnd(0, 3)]);
        if (Math.random() < 0.16) push(d, 'expense', rnd(250, 1400), 'groceries', 'bank', ['Blinkit', 'Zepto', 'DMart'][rnd(0, 2)]);
        if (Math.random() < 0.07) push(d, 'expense', rnd(600, 3500), 'shopping', 'card', ['Amazon', 'Myntra', 'Flipkart'][rnd(0, 2)]);
        if (Math.random() < 0.05) push(d, 'expense', rnd(300, 1500), 'entertainment', 'card', ['PVR', 'BookMyShow', 'Bowling'][rnd(0, 2)]);
      }
      if (addDays(c.start, 4) <= last) push(addDays(c.start, 4), 'expense', rnd(1400, 2200), 'bills', 'bank', 'Electricity');
      if (addDays(c.start, 9) <= last) push(addDays(c.start, 9), 'expense', 2500, 'fuel', 'card', 'Petrol');
      if (addDays(c.start, 14) <= last) push(addDays(c.start, 14), 'expense', 649, 'subscriptions', 'card', 'Netflix');
      if (addDays(c.start, 3) <= last) { push(addDays(c.start, 3), 'transfer', 3000, null, 'bank', 'ATM withdrawal'); S.txs[S.txs.length - 1].toAccountId = 'cash'; }
      if (addDays(c.start, 6) <= last) { push(addDays(c.start, 6), 'transfer', 10000, null, 'bank', 'Card bill'); S.txs[S.txs.length - 1].toAccountId = 'card'; }
    }
    const c0 = cycleOf(t);
    S.budgets = { total: 50000, cats: {} };
    [['food', 6000, true], ['groceries', 6000, false], ['transport', 4000, false], ['shopping', 5000, true], ['entertainment', 2500, false], ['bills', 2500, false], ['fuel', 3000, false]]
      .forEach(([id, amount, rollover]) => (S.budgets.cats[id] = { amount, rollover, since: cycleOf(t, -3).key }));
    const nd = (day) => { const c = cycleOf(t); let d = addDays(c.start, day); if (d < t) d = nextDate(d, 'monthly'); return d; };
    S.bills = [
      { id: uid(), name: 'Netflix', amount: 649, categoryId: 'subscriptions', accountId: 'card', freq: 'monthly', next: nd(14), anchor: parse(nd(14)).getDate(), auto: false, kind: 'expense', icon: '📺' },
      { id: uid(), name: 'Spotify', amount: 119, categoryId: 'subscriptions', accountId: 'card', freq: 'monthly', next: addDays(t, 2), anchor: parse(addDays(t, 2)).getDate(), auto: false, kind: 'expense', icon: '🎵' },
      { id: uid(), name: 'Jio recharge', amount: 349, categoryId: 'bills', accountId: 'bank', freq: 'monthly', next: addDays(t, 5), anchor: parse(addDays(t, 5)).getDate(), auto: false, kind: 'expense', icon: '📶' },
      { id: uid(), name: 'Rent', amount: 18000, categoryId: 'rent', accountId: 'bank', freq: 'monthly', next: nd(1), anchor: parse(nd(1)).getDate(), auto: false, kind: 'expense', icon: '🏠' },
      { id: uid(), name: 'Gym', amount: 4500, categoryId: 'health', accountId: 'card', freq: 'quarterly', next: addDays(t, 11), anchor: parse(addDays(t, 11)).getDate(), auto: false, kind: 'expense', icon: '🏋️' }
    ];
    S.goals = [
      { id: uid(), name: 'Emergency fund', icon: '🛟', color: '#3ecf8e', target: 150000, deadline: addDays(t, 300), history: [{ date: addDays(t, -60), amount: 40000 }, { date: addDays(t, -20), amount: 22000 }] },
      { id: uid(), name: 'Goa trip', icon: '🏖️', color: '#38bdf8', target: 30000, deadline: addDays(t, 75), history: [{ date: addDays(t, -10), amount: 9000 }] },
      { id: uid(), name: 'New phone', icon: '📱', color: '#c084fc', target: 70000, deadline: '', history: [{ date: addDays(t, -40), amount: 15000 }] }
    ];
    S.settings.onboarded = true;
    save();
  }

  window.Core = {
    get S() { return S; }, load, save, reset, replace, uid, today, iso, parse, addDays, daysBetween, r2,
    fmt, symbol, cat, acc, catsOf, cycleOf, txIn, totals, byCategory, spentInCat, cumulative, dailyTotals,
    accountBalance, netWorth, catBudget, budgetSummary, safeToSpend, suggestBudgets,
    nextDate, runBills, payBill, upcoming, monthlyCost, goalInfo,
    guessCategory, remember, noteSuggestions, parseSMS, evalExpr, toCSV, importCSV, demo
  };
})();
