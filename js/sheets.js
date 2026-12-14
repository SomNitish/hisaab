/* Hisaab — add/edit sheets and forms */
(function () {
  'use strict';
  const C = window.Core;
  const U = () => window.UI;
  const S = () => C.S;
  const esc = (s) => U().esc(s);
  const F = (n, o) => C.fmt(n, o);
  const EMOJI = ['🍔', '☕', '🛒', '🚕', '⛽', '🏠', '💡', '📺', '🎵', '📶', '💊', '🏋️', '✈️', '🏖️', '🎬', '🎮', '📚', '🎁', '👕', '💇', '🐶', '👶', '🏦', '💳', '💵', '📱', '💻', '🚗', '🛵', '🛟', '🎓', '💍', '🏥', '🧾', '📦', '💼', '🧑‍💻', '📈', '💰', '↩️'];
  const COLORS = ['#ff8a4c', '#3ecf8e', '#5b8cff', '#e467c8', '#f5c542', '#a78bfa', '#ff5d73', '#2dd4bf', '#38bdf8', '#c084fc', '#fb7185', '#94a3b8', '#84cc16', '#14b8a6'];

  /* ================= Add / edit transaction ================= */
  let T = null;
  function catOrder(type) {
    const since = C.addDays(C.today(), -60);
    const n = {};
    S().txs.forEach((t) => { if (t.type === type && t.date >= since) n[t.categoryId] = (n[t.categoryId] || 0) + 1; });
    return C.catsOf(type).slice().sort((a, b) => (n[b.id] || 0) - (n[a.id] || 0));
  }
  function lastAccount(type) {
    const live = S().accounts.filter((x) => !x.archived);
    const t = S().txs.slice().reverse().find((x) => x.type === type);
    const a = t && live.find((x) => x.id === t.accountId);
    if (a) return a.id;
    // first time: income and transfers usually start from the bank, spending from whatever you used last
    const bank = live.find((x) => x.type === 'bank');
    if (type !== 'expense' && bank) return bank.id;
    const any = S().txs.slice().reverse().find((x) => live.some((l) => l.id === x.accountId));
    return (any ? any.accountId : (bank || live[0] || {}).id);
  }
  function bankAccount() { const b = S().accounts.find((x) => x.type === 'bank' && !x.archived); return b ? b.id : null; }

  function addTx(opts) {
    opts = opts || {};
    const ex = opts.id ? S().txs.find((t) => t.id === opts.id) : null;
    const type = ex ? ex.type : opts.type || 'expense';
    T = ex ? {
      id: ex.id, type, expr: String(ex.amount), categoryId: ex.categoryId, accountId: ex.accountId, toAccountId: ex.toAccountId || null,
      date: ex.date, note: ex.note + ((ex.tags || []).length ? ' ' + ex.tags.map((x) => '#' + x).join(' ') : ''), catTouched: true
    } : {
      id: null, type, expr: opts.amount ? String(opts.amount) : '', categoryId: opts.categoryId || null, accountId: opts.accountId || lastAccount(type),
      toAccountId: null, date: opts.date || C.today(), note: opts.note || '', catTouched: !!opts.categoryId
    };
    if (!T.categoryId && T.type !== 'transfer') T.categoryId = (catOrder(T.type)[0] || {}).id;
    if (T.type === 'transfer' && !T.toAccountId) T.toAccountId = (S().accounts.find((a) => a.id !== T.accountId && !a.archived) || {}).id;
    const sh = U().sheet('', '<div id="txs"></div>', { raw: true });
    sh.style.paddingTop = '8px';
    drawTx();
    document.addEventListener('keydown', keyHandler);
    const obs = new MutationObserver(() => { if (!document.contains(sh)) { document.removeEventListener('keydown', keyHandler); obs.disconnect(); } });
    obs.observe(document.body, { childList: true });
  }

  function amountValue() { return C.evalExpr(T.expr); }

  function drawTx() {
    const root = document.getElementById('txs');
    if (!root) return;
    const accs = S().accounts.filter((a) => !a.archived || a.id === T.accountId || a.id === T.toAccountId);
    const cats = catOrder(T.type === 'transfer' ? 'expense' : T.type);
    const v = amountValue();
    const hasOp = /[+\-×÷]/.test(T.expr.replace(/^-/, ''));
    const sugg = T.note.length >= 1 && T.type !== 'transfer' ? C.noteSuggestions(T.note, T.type) : [];
    const dateLbl = U().relDate(T.date);
    root.innerHTML = `
      <div class="row" style="padding:0 16px 8px"><button class="ibtn" data-x aria-label="Close">✕</button><div class="grow" style="text-align:center;font-weight:700">${T.id ? 'Edit' : 'Add'} transaction</div>
        ${T.id ? '<button class="ibtn" id="tDel" aria-label="Delete">🗑️</button>' : '<button class="ibtn" id="tSms" aria-label="Paste bank SMS">📋</button>'}</div>
      <div class="typeseg">${[['expense', 'Expense'], ['income', 'Income'], ['transfer', 'Transfer']].map(([k, l]) => `<button data-t="${k}" class="${T.type === k ? 'on' : ''}">${l}</button>`).join('')}</div>
      <div class="amtview"><div class="v num"><span class="cur">${esc(C.symbol())}</span>${hasOp ? (isNaN(v) ? '—' : fmtPlain(v)) : esc(T.expr ? fmtTyping(T.expr) : '0')}</div><div class="expr">${hasOp ? esc(T.expr) : '&nbsp;'}</div></div>
      ${T.type !== 'transfer' ? `<div class="cats" id="catRow">${cats.map((c) => `<button data-cat="${c.id}" class="${c.id === T.categoryId ? 'on' : ''}"><span class="e" style="background:${U().tint(c.color, .2)}">${c.icon}</span><span class="ell" style="display:block">${esc(c.name.split(' ')[0])}</span></button>`).join('')}
        <button data-newcat><span class="e" style="background:var(--s2)">＋</span>New</button></div>` : ''}
      <div class="metarow">
        <label class="mchip" style="position:relative">📅 <span id="tDateL">${esc(dateLbl)}</span><input type="date" id="tDate" value="${T.date}" max="${C.addDays(C.today(), 366)}" style="position:absolute;inset:0;opacity:0;width:100%;cursor:pointer" aria-label="Date"></label>
        ${T.date === C.today() ? `<button id="tYest" type="button">Yesterday</button>` : ''}
        <label class="mchip">${T.type === 'transfer' ? 'From' : ''} <select id="tAcc" style="border:0;background:none;font-weight:600;color:inherit;padding:0">${accs.map((a) => `<option value="${a.id}" ${a.id === T.accountId ? 'selected' : ''}>${esc(a.icon + ' ' + a.name)}</option>`).join('')}</select></label>
        ${T.type === 'transfer' ? `<label class="mchip">To <select id="tTo" style="border:0;background:none;font-weight:600;color:inherit;padding:0">${accs.filter((a) => a.id !== T.accountId).map((a) => `<option value="${a.id}" ${a.id === T.toAccountId ? 'selected' : ''}>${esc(a.icon + ' ' + a.name)}</option>`).join('')}</select></label>` : ''}
      </div>
      <div class="note-in"><input id="tNote" placeholder="${T.type === 'transfer' ? 'Note (e.g. ATM, card bill)' : 'Where / what? (add #tags)'}" value="${esc(T.note)}" maxlength="80" autocomplete="off" enterkeyhint="done"></div>
      ${sugg.length ? `<div class="sugg">${sugg.map((s) => `<button data-sugg="${esc(s)}">${esc(s)}</button>`).join('')}</div>` : ''}
      <div class="keys">${['7', '8', '9', '⌫', '4', '5', '6', '+', '1', '2', '3', 'OK', '.', '0', '−'].map((k) => k === 'OK'
        ? `<button class="ok" data-k="ok" aria-label="Save">✓</button>` : `<button data-k="${k}" class="${'⌫+−'.includes(k) ? 'op' : ''}">${k}</button>`).join('')}</div>`;
    bindTx(root);
    const on = root.querySelector('.cats button.on');
    if (on && on.scrollIntoView) on.scrollIntoView({ inline: 'center', block: 'nearest' });
  }
  function fmtPlain(v) { return Number(v).toLocaleString(S().settings.currency === 'INR' ? 'en-IN' : undefined, { maximumFractionDigits: 2 }); }
  function fmtTyping(expr) {
    const [i, d] = expr.split('.');
    const n = Number(i || 0).toLocaleString(S().settings.currency === 'INR' ? 'en-IN' : undefined);
    return n + (d !== undefined ? '.' + d : '');
  }
  function updateAmount() {
    const el = document.querySelector('#txs .amtview');
    if (!el) return;
    const v = amountValue();
    const hasOp = /[+\-×÷]/.test(T.expr.replace(/^-/, ''));
    el.innerHTML = `<div class="v num"><span class="cur">${esc(C.symbol())}</span>${hasOp ? (isNaN(v) ? '—' : fmtPlain(v)) : esc(T.expr ? fmtTyping(T.expr) : '0')}</div><div class="expr">${hasOp ? esc(T.expr) : '&nbsp;'}</div>`;
  }
  function press(k) {
    U().haptic(6);
    if (k === 'ok') return saveTx();
    if (k === '⌫') T.expr = T.expr.slice(0, -1);
    else if (k === '+' || k === '−') { if (!T.expr || /[+\-]$/.test(T.expr)) return; T.expr += k === '−' ? '-' : '+'; }
    else if (k === '.') { const last = T.expr.split(/[+\-]/).pop(); if (last.includes('.')) return; T.expr += last ? '.' : '0.'; }
    else {
      const last = T.expr.split(/[+\-]/).pop();
      if (last.includes('.') && last.split('.')[1].length >= 2) return;
      if (last.replace('.', '').length >= 9) return;
      if (last === '0') T.expr = T.expr.slice(0, -1);
      T.expr += k;
    }
    updateAmount();
  }
  function keyHandler(e) {
    if (!document.getElementById('txs')) return;
    if (e.target && e.target.id === 'tNote') { if (e.key === 'Enter') { e.preventDefault(); e.target.blur(); } return; }
    if (e.target && (e.target.tagName === 'SELECT' || e.target.type === 'date')) return;
    if (/^[0-9]$/.test(e.key)) press(e.key);
    else if (e.key === '.') press('.');
    else if (e.key === '+') press('+');
    else if (e.key === '-') press('−');
    else if (e.key === 'Backspace') press('⌫');
    else if (e.key === 'Enter') press('ok');
    else return;
    e.preventDefault();
  }
  function bindTx(root) {
    root.querySelectorAll('[data-k]').forEach((b) => (b.onclick = () => press(b.dataset.k)));
    root.querySelectorAll('[data-t]').forEach((b) => (b.onclick = () => {
      if (b.dataset.t === T.type) return;
      T.type = b.dataset.t;
      if (T.type === 'transfer') T.toAccountId = (S().accounts.find((a) => a.id !== T.accountId && !a.archived) || {}).id;
      else { T.categoryId = (T.catTouched && C.cat(T.categoryId).type === T.type) ? T.categoryId : (C.guessCategory(T.note, T.type) || (catOrder(T.type)[0] || {}).id); }
      drawTx();
    }));
    root.querySelectorAll('[data-cat]').forEach((b) => (b.onclick = () => {
      T.categoryId = b.dataset.cat; T.catTouched = true; U().haptic(5);
      root.querySelectorAll('[data-cat]').forEach((x) => x.classList.toggle('on', x === b));
    }));
    const nc = root.querySelector('[data-newcat]');
    if (nc) nc.onclick = () => { const keep = Object.assign({}, T); catSheet(null, T.type, (id) => { addTx({}); Object.assign(T, keep, { categoryId: id, catTouched: true }); drawTx(); }); };
    const di = root.querySelector('#tDate');
    di.onclick = () => { try { di.showPicker(); } catch (e) {} };
    di.onchange = (e) => { T.date = e.target.value || C.today(); drawTx(); };
    const ty = root.querySelector('#tYest');
    if (ty) ty.onclick = () => { T.date = C.addDays(C.today(), -1); drawTx(); };
    root.querySelector('#tAcc').onchange = (e) => { T.accountId = e.target.value; if (T.type === 'transfer') { if (T.toAccountId === T.accountId) T.toAccountId = (S().accounts.find((a) => a.id !== T.accountId && !a.archived) || {}).id; drawTx(); } };
    const to = root.querySelector('#tTo');
    if (to) to.onchange = (e) => (T.toAccountId = e.target.value);
    const note = root.querySelector('#tNote');
    note.oninput = () => {
      T.note = note.value;
      if (!T.catTouched && T.type !== 'transfer') {
        const g = C.guessCategory(T.note.replace(/#\S+/g, ''), T.type);
        if (g && g !== T.categoryId) { T.categoryId = g; root.querySelectorAll('[data-cat]').forEach((x) => x.classList.toggle('on', x.dataset.cat === g)); const on = root.querySelector('.cats button.on'); if (on) on.scrollIntoView({ inline: 'center', block: 'nearest', behavior: 'smooth' }); }
      }
      const box = root.querySelector('.sugg');
      const sugg = T.note.length >= 1 && T.type !== 'transfer' ? C.noteSuggestions(T.note, T.type) : [];
      const html = sugg.map((s) => `<button data-sugg="${esc(s)}">${esc(s)}</button>`).join('');
      if (box) { box.innerHTML = html; if (!sugg.length) box.remove(); }
      else if (sugg.length) { note.parentElement.insertAdjacentHTML('afterend', `<div class="sugg">${html}</div>`); }
      root.querySelectorAll('[data-sugg]').forEach((b) => (b.onclick = () => pickSugg(b.dataset.sugg)));
    };
    root.querySelectorAll('[data-sugg]').forEach((b) => (b.onclick = () => pickSugg(b.dataset.sugg)));
    const del = root.querySelector('#tDel');
    if (del) del.onclick = () => {
      const i = S().txs.findIndex((t) => t.id === T.id);
      const old = S().txs[i];
      S().txs.splice(i, 1); C.save(); U().closeSheet(); U().render();
      U().toast('Transaction deleted', 'Undo', () => { S().txs.splice(i, 0, old); C.save(); U().render(); });
    };
    const sms = root.querySelector('#tSms');
    if (sms) sms.onclick = smsSheet;
  }
  function pickSugg(s) {
    T.note = s;
    const g = C.guessCategory(s, T.type);
    if (g && !T.catTouched) T.categoryId = g;
    // reuse the amount you usually pay there, if the box is empty
    if (!T.expr) { const last = S().txs.slice().reverse().find((t) => t.note === s && t.type === T.type); if (last) { T.expr = String(last.amount); if (!T.catTouched) T.categoryId = last.categoryId; } }
    drawTx();
  }

  function saveTx() {
    const amount = amountValue();
    if (!(amount > 0)) { shake('.amtview'); return U().toast('Enter an amount'); }
    if (T.type === 'transfer' && (!T.toAccountId || T.toAccountId === T.accountId)) return U().toast('Pick two different accounts');
    if (!T.accountId) return U().toast('Add an account first');
    const tags = (T.note.match(/#[\p{L}\p{N}_-]+/gu) || []).map((x) => x.slice(1).toLowerCase());
    const note = T.note.replace(/#[\p{L}\p{N}_-]+/gu, '').replace(/\s{2,}/g, ' ').trim();
    const rec = {
      type: T.type, amount, accountId: T.accountId, date: T.date || C.today(), note, tags,
      categoryId: T.type === 'transfer' ? null : T.categoryId, toAccountId: T.type === 'transfer' ? T.toAccountId : undefined
    };
    if (rec.toAccountId === undefined) delete rec.toAccountId;
    let tx;
    if (T.id) { tx = S().txs.find((t) => t.id === T.id); delete tx.toAccountId; Object.assign(tx, rec); }
    else { tx = Object.assign({ id: C.uid(), created: Date.now() }, rec); S().txs.push(tx); }
    if (note && rec.categoryId) C.remember(note, rec.categoryId);
    C.save();
    U().haptic(15);
    U().closeSheet();
    U().render();
    let msg = T.id ? 'Saved' : `${T.type === 'income' ? 'Added' : 'Spent'} ${F(amount)}${rec.categoryId ? ' · ' + C.cat(rec.categoryId).name : ''}`;
    if (rec.type === 'expense') {
      const c = C.cycleOf(rec.date);
      const b = C.catBudget(rec.categoryId, c);
      if (b && b.pct >= 1) msg = `⚠️ ${C.cat(rec.categoryId).name} is ${F(-b.left)} over budget`;
      else if (b && b.pct >= 0.85) msg = `Heads up: ${Math.round(b.pct * 100)}% of ${C.cat(rec.categoryId).name} budget used`;
    }
    if (T.id) U().toast(msg);
    else { const id = tx.id; U().toast(msg, 'Undo', () => { S().txs = S().txs.filter((t) => t.id !== id); C.save(); U().render(); }); }
  }
  function shake(sel) { const el = document.querySelector(sel); if (el) { el.classList.remove('shake'); void el.offsetWidth; el.classList.add('shake'); } }

  function smsSheet() {
    const keep = Object.assign({}, T);
    const sh = U().sheet('Paste bank SMS', `<p class="sm muted" style="margin-top:0">Copy a bank, card or UPI message and paste it here. We read the amount, merchant and date. Nothing leaves your phone.</p>
      <textarea class="in" id="smsT" rows="5" placeholder="e.g. Rs.450.00 debited from A/c XX1234 to VPA swiggy@icici on 14-12-26"></textarea>
      <div class="row" style="margin-top:12px"><button class="btn ghost grow" id="smsPaste">Paste</button><button class="btn pri grow" id="smsGo">Read message</button></div>`);
    const ta = sh.querySelector('#smsT');
    sh.querySelector('#smsPaste').onclick = async () => { try { ta.value = await navigator.clipboard.readText(); } catch (e) { U().toast('Long-press the box and choose Paste'); ta.focus(); } };
    sh.querySelector('#smsGo').onclick = () => {
      const r = C.parseSMS(ta.value);
      if (!r) return U().toast("Couldn't find an amount in that message");
      addTx({ type: r.type, amount: r.amount, note: r.note, categoryId: r.categoryId, date: r.date || keep.date, accountId: /card/i.test(ta.value) ? (S().accounts.find((x) => x.type === 'card' && !x.archived) || {}).id || keep.accountId : bankAccount() || keep.accountId });
      U().toast(`Read ${F(r.amount)}${r.note ? ' at ' + r.note : ''} — check and tap ✓`);
    };
    setTimeout(() => ta.focus(), 50);
  }

  /* ================= Budgets ================= */
  function setBudgetSheet() {
    const b = S().budgets;
    const c = C.cycleOf(C.today());
    const catSum = Object.keys(b.cats).reduce((s, id) => s + (b.cats[id].amount || 0), 0);
    const inc = C.totals(C.cycleOf(C.today(), -1)).income || C.totals(c).income;
    const sh = U().sheet('Monthly budget', `
      <div class="f"><label>Total you want to spend each month</label><input class="in num" id="bTot" inputmode="decimal" placeholder="${catSum ? 'Sum of category limits: ' + F(catSum) : 'e.g. 40000'}" value="${b.total || ''}" style="font-size:22px;font-weight:700"></div>
      ${inc ? `<div class="sugg" style="padding:0 0 12px">${[0.5, 0.6, 0.7, 0.8].map((p) => `<button data-p="${Math.round(inc * p / 500) * 500}">${Math.round(p * 100)}% of income · ${F(Math.round(inc * p / 500) * 500, { short: true })}</button>`).join('')}</div>` : ''}
      <p class="xs muted" style="margin-top:0">Leave empty to use the total of your category limits. Spending in categories without a limit still counts towards the total.</p>
      <button class="btn pri block" id="bSave">Save</button>
      <button class="btn ghost block" style="margin-top:10px" id="bCats">Set category limits</button>`);
    sh.querySelectorAll('[data-p]').forEach((x) => (x.onclick = () => (sh.querySelector('#bTot').value = x.dataset.p)));
    sh.querySelector('#bSave').onclick = () => {
      const v = C.evalExpr(sh.querySelector('#bTot').value);
      b.total = v > 0 ? v : 0; C.save(); U().closeSheet(); U().render(); U().toast(b.total ? `Budget set: ${F(b.total)}/month` : 'Using category limits');
    };
    sh.querySelector('#bCats').onclick = () => { U().closeSheet(); U().view.tab = 'plan'; U().view.plan = 'budgets'; U().render(); suggestSheet(); };
  }
  function catBudgetSheet(catId) {
    const cur = catId ? S().budgets.cats[catId] : null;
    const c = C.cycleOf(C.today());
    const spentPrev = [-1, -2, -3].map((i) => C.spentInCat(C.cycleOf(c.start, i), catId || '')).filter((x) => x > 0);
    const avg = spentPrev.length ? spentPrev.reduce((a, b) => a + b, 0) / spentPrev.length : 0;
    const opts = C.catsOf('expense');
    const sh = U().sheet(cur ? 'Edit limit' : 'Category limit', `
      <div class="f"><label>Category</label><select class="in" id="cbCat" ${catId ? 'disabled' : ''}>${opts.map((x) => `<option value="${x.id}" ${x.id === catId ? 'selected' : ''}>${x.icon} ${esc(x.name)}</option>`).join('')}</select></div>
      <div class="f"><label>Monthly limit</label><input class="in num" id="cbAmt" inputmode="decimal" value="${cur ? cur.amount : ''}" placeholder="${avg ? 'You usually spend ' + F(avg) : 'Amount'}" style="font-size:20px;font-weight:700"></div>
      <div class="row" style="padding:4px 2px 16px"><div class="grow"><div class="b">Roll over leftovers</div><div class="xs muted">Unspent money carries to next month (and overspending is taken from it). Great for things like shopping or travel.</div></div><button class="toggle ${cur && cur.rollover ? 'on' : ''}" id="cbRoll"></button></div>
      <button class="btn pri block" id="cbSave">Save</button>
      ${cur ? '<button class="btn danger block" style="margin-top:10px" id="cbDel">Remove limit</button>' : ''}`);
    const roll = sh.querySelector('#cbRoll');
    roll.onclick = () => roll.classList.toggle('on');
    sh.querySelector('#cbSave').onclick = () => {
      const id = catId || sh.querySelector('#cbCat').value;
      const v = C.evalExpr(sh.querySelector('#cbAmt').value);
      if (!(v > 0)) return U().toast('Enter a limit');
      const old = S().budgets.cats[id];
      S().budgets.cats[id] = { amount: v, rollover: roll.classList.contains('on'), since: old && old.since ? old.since : c.key };
      if (old && !old.rollover && roll.classList.contains('on')) S().budgets.cats[id].since = c.key;
      C.save(); U().closeSheet(); U().render();
    };
    const del = sh.querySelector('#cbDel');
    if (del) del.onclick = () => { delete S().budgets.cats[catId]; C.save(); U().closeSheet(); U().render(); };
  }
  function suggestSheet() {
    const sug = C.suggestBudgets();
    const ids = C.catsOf('expense').map((c) => c.id);
    const rows = ids.map((id) => ({ id, cat: C.cat(id), v: (S().budgets.cats[id] && S().budgets.cats[id].amount) || sug[id] || 0, on: !!(S().budgets.cats[id] || sug[id]) }));
    const sh = U().sheet('Category limits', `<p class="sm muted" style="margin-top:0">✨ Filled in from your average spending over the last 3 months. Adjust and save.</p>
      ${rows.map((r) => `<div class="row" style="padding:7px 0;border-bottom:1px solid var(--line)"><button class="toggle ${r.on ? 'on' : ''}" data-on="${r.id}" style="transform:scale(.8)"></button><span style="font-size:20px">${r.cat.icon}</span><span class="grow ell">${esc(r.cat.name)}</span><input class="in num" data-v="${r.id}" inputmode="decimal" value="${r.v || ''}" placeholder="0" style="width:110px;padding:9px 10px;text-align:right"></div>`).join('')}
      <div class="row b" style="padding:14px 2px"><span class="grow">Total</span><span class="num" id="sgTot"></span></div>
      <button class="btn pri block" id="sgSave">Save limits</button>`);
    const tot = () => { let s = 0; sh.querySelectorAll('[data-v]').forEach((i) => { if (sh.querySelector(`[data-on="${i.dataset.v}"]`).classList.contains('on')) s += C.evalExpr(i.value) || 0; }); sh.querySelector('#sgTot').textContent = F(s); };
    sh.querySelectorAll('[data-on]').forEach((b) => (b.onclick = () => { b.classList.toggle('on'); tot(); }));
    sh.querySelectorAll('[data-v]').forEach((i) => (i.oninput = () => { sh.querySelector(`[data-on="${i.dataset.v}"]`).classList.add('on'); tot(); }));
    tot();
    sh.querySelector('#sgSave').onclick = () => {
      const key = C.cycleOf(C.today()).key;
      sh.querySelectorAll('[data-v]').forEach((i) => {
        const id = i.dataset.v, on = sh.querySelector(`[data-on="${id}"]`).classList.contains('on'), v = C.evalExpr(i.value);
        if (on && v > 0) S().budgets.cats[id] = Object.assign({ rollover: false, since: key }, S().budgets.cats[id] || {}, { amount: v });
        else delete S().budgets.cats[id];
      });
      C.save(); U().closeSheet(); U().render(); U().toast('Budgets saved');
    };
  }

  /* ================= Bills ================= */
  function billSheet(id) {
    const b = id ? S().bills.find((x) => x.id === id) : null;
    const st = b ? Object.assign({}, b) : { name: '', amount: '', categoryId: 'subscriptions', accountId: lastAccount('expense'), freq: 'monthly', next: C.addDays(C.today(), 1), auto: false, kind: 'expense', icon: '📺', paused: false };
    const accs = S().accounts.filter((a) => !a.archived);
    const history = b ? S().txs.filter((t) => t.billId === b.id).sort((x, y) => (x.date < y.date ? 1 : -1)).slice(0, 6) : [];
    const sh = U().sheet(b ? b.name : 'New bill', `
      <div class="row" style="margin-bottom:14px"><button class="ibtn" id="blIcon" style="width:56px;height:56px;font-size:28px;border-radius:18px">${st.icon}</button>
        <input class="in grow" id="blName" placeholder="Name (e.g. Netflix, Rent, Phone)" value="${esc(st.name)}"></div>
      <div id="emojiBox" class="hidden" style="display:flex;flex-wrap:wrap;gap:6px;margin-bottom:14px">${EMOJI.map((e) => `<button class="ibtn" data-em="${e}" style="width:40px;height:40px">${e}</button>`).join('')}</div>
      <div class="row"><div class="f grow"><label>Amount</label><input class="in num" id="blAmt" inputmode="decimal" value="${st.amount}"></div>
        <div class="f grow"><label>Repeats</label><select class="in" id="blFreq">${[['weekly', 'Weekly'], ['monthly', 'Monthly'], ['quarterly', 'Every 3 months'], ['yearly', 'Yearly']].map(([k, l]) => `<option value="${k}" ${st.freq === k ? 'selected' : ''}>${l}</option>`).join('')}</select></div></div>
      <div class="row"><div class="f grow"><label>Next due</label><input class="in" type="date" id="blNext" value="${st.next || C.today()}"></div>
        <div class="f grow"><label>Pay from</label><select class="in" id="blAcc">${accs.map((a) => `<option value="${a.id}" ${a.id === st.accountId ? 'selected' : ''}>${esc(a.icon + ' ' + a.name)}</option>`).join('')}</select></div></div>
      <div class="f"><label>Category</label><select class="in" id="blCat">${C.catsOf('expense').map((c) => `<option value="${c.id}" ${c.id === st.categoryId ? 'selected' : ''}>${c.icon} ${esc(c.name)}</option>`).join('')}</select></div>
      <div class="row" style="padding:2px 2px 14px"><div class="grow"><div class="b">Add automatically</div><div class="xs muted">Records it on the due date without asking (good for auto-debits)</div></div><button class="toggle ${st.auto ? 'on' : ''}" id="blAuto"></button></div>
      ${b ? `<div class="row" style="padding:2px 2px 14px"><div class="grow"><div class="b">Paused</div><div class="xs muted">Cancelled or on hold</div></div><button class="toggle ${st.paused ? 'on' : ''}" id="blPause"></button></div>` : ''}
      <button class="btn pri block" id="blSave">${b ? 'Save' : 'Add bill'}</button>
      ${b && !b.paused ? `<button class="btn ghost block" style="margin-top:10px" id="blPay">✓ Mark ${U().relDate(b.next) === 'Today' ? "today's" : 'next'} payment as paid</button>` : ''}
      ${history.length ? `<div class="section-t" style="padding:18px 2px 6px"><span>Payment history</span></div>${history.map((t) => `<div class="row sm" style="padding:6px 2px"><span class="grow">${U().relDate(t.date)}</span><span class="num b">${F(t.amount)}</span></div>`).join('')}` : ''}
      ${b ? '<button class="btn danger block" style="margin-top:14px" id="blDel">Delete bill</button>' : ''}`);
    const q = (s) => sh.querySelector(s);
    q('#blIcon').onclick = () => q('#emojiBox').classList.toggle('hidden');
    sh.querySelectorAll('[data-em]').forEach((e) => (e.onclick = () => { st.icon = e.dataset.em; q('#blIcon').textContent = st.icon; q('#emojiBox').classList.add('hidden'); }));
    q('#blAuto').onclick = (e) => e.target.classList.toggle('on');
    if (q('#blPause')) q('#blPause').onclick = (e) => e.target.classList.toggle('on');
    q('#blName').oninput = (e) => { const g = C.guessCategory(e.target.value, 'expense'); if (g && !b) q('#blCat').value = g; };
    q('#blSave').onclick = () => {
      const name = q('#blName').value.trim(), amount = C.evalExpr(q('#blAmt').value);
      if (!name) return U().toast('Give it a name');
      if (!(amount > 0)) return U().toast('Enter the amount');
      const next = q('#blNext').value || C.today();
      const rec = { name, amount, freq: q('#blFreq').value, next, anchor: C.parse(next).getDate(), accountId: q('#blAcc').value, categoryId: q('#blCat').value, auto: q('#blAuto').classList.contains('on'), paused: q('#blPause') ? q('#blPause').classList.contains('on') : false, icon: st.icon, kind: 'expense' };
      if (b) Object.assign(b, rec); else S().bills.push(Object.assign({ id: C.uid() }, rec));
      const n = C.runBills();
      C.save(); U().closeSheet(); U().render();
      U().toast(n ? `Saved · ${n} past payment${n > 1 ? 's' : ''} recorded` : 'Saved');
    };
    if (q('#blPay')) q('#blPay').onclick = () => payBill(b.id);
    if (q('#blDel')) q('#blDel').onclick = () => U().confirmBox(`Delete "${b.name}"? Past payments stay in your history.`, 'Delete', () => { S().bills = S().bills.filter((x) => x.id !== b.id); C.save(); U().render(); }, true);
  }
  function payBill(id) {
    const tx = C.payBill(id, C.today());
    C.save(); U().closeSheet(); U().render();
    U().toast(`Paid ${F(tx.amount)} · ${tx.note}`, 'Undo', () => {
      S().txs = S().txs.filter((t) => t.id !== tx.id);
      const b = S().bills.find((x) => x.id === id);
      if (b) { let d = b.next, prev = null, g = 0; /* step back one period */ const f = b.freq; const p = C.parse(d); if (f === 'weekly') p.setDate(p.getDate() - 7); else { p.setDate(1); p.setMonth(p.getMonth() - (f === 'monthly' ? 1 : f === 'quarterly' ? 3 : 12)); const last = new Date(p.getFullYear(), p.getMonth() + 1, 0).getDate(); p.setDate(Math.min(b.anchor || 1, last)); } b.next = C.iso(p); }
      C.save(); U().render();
    });
  }

  /* ================= Goals ================= */
  function goalSheet(id) {
    const g = id ? S().goals.find((x) => x.id === id) : null;
    const st = g ? Object.assign({}, g) : { name: '', icon: '🏖️', color: COLORS[8], target: '', deadline: '' };
    const info = g ? C.goalInfo(g) : null;
    const sh = U().sheet(g ? g.name : 'New goal', `
      ${g ? `<div class="row" style="margin-bottom:16px">${U().ring(info.pct, g.color, g.icon, 80)}<div class="grow"><div class="num" style="font-size:26px;font-weight:800">${F(info.saved)}</div><div class="muted sm">of ${F(g.target)} · ${Math.round(info.pct * 100)}%</div></div></div>
        <div class="row" style="margin-bottom:18px"><button class="btn pri grow" id="gAdd">＋ Add money</button><button class="btn ghost grow" id="gOut">− Take out</button></div>` : ''}
      <div class="row" style="margin-bottom:14px"><button class="ibtn" id="gIcon" style="width:56px;height:56px;font-size:28px;border-radius:18px">${st.icon}</button><input class="in grow" id="gName" placeholder="Goal name (e.g. Goa trip)" value="${esc(st.name)}"></div>
      <div id="emojiBox" class="hidden" style="display:flex;flex-wrap:wrap;gap:6px;margin-bottom:14px">${EMOJI.map((e) => `<button class="ibtn" data-em="${e}" style="width:40px;height:40px">${e}</button>`).join('')}</div>
      <div class="row"><div class="f grow"><label>Target amount</label><input class="in num" id="gTarget" inputmode="decimal" value="${st.target}"></div><div class="f grow"><label>By (optional)</label><input class="in" type="date" id="gDate" value="${st.deadline || ''}"></div></div>
      <div class="f"><label>Colour</label><div class="row" style="flex-wrap:wrap;gap:8px">${COLORS.map((c) => `<button data-col="${c}" style="width:30px;height:30px;border-radius:50%;border:3px solid ${c === st.color ? 'var(--text)' : 'transparent'};background:${c}" aria-label="colour"></button>`).join('')}</div></div>
      <button class="btn ${g ? 'ghost' : 'pri'} block" id="gSave">${g ? 'Save changes' : 'Create goal'}</button>
      ${g && (g.history || []).length ? `<div class="section-t" style="padding:18px 2px 6px"><span>History</span></div>${g.history.slice().reverse().slice(0, 10).map((h) => `<div class="row sm" style="padding:6px 2px"><span class="grow">${U().relDate(h.date)}</span><span class="num b ${h.amount < 0 ? 'bad' : 'good'}">${h.amount < 0 ? '−' : '+'}${F(Math.abs(h.amount))}</span></div>`).join('')}` : ''}
      ${g ? '<button class="btn danger block" style="margin-top:14px" id="gDel">Delete goal</button>' : ''}`);
    const q = (s) => sh.querySelector(s);
    q('#gIcon').onclick = () => q('#emojiBox').classList.toggle('hidden');
    sh.querySelectorAll('[data-em]').forEach((e) => (e.onclick = () => { st.icon = e.dataset.em; q('#gIcon').textContent = st.icon; q('#emojiBox').classList.add('hidden'); }));
    sh.querySelectorAll('[data-col]').forEach((b) => (b.onclick = () => { st.color = b.dataset.col; sh.querySelectorAll('[data-col]').forEach((x) => (x.style.borderColor = x === b ? 'var(--text)' : 'transparent')); }));
    q('#gSave').onclick = () => {
      const name = q('#gName').value.trim(), target = C.evalExpr(q('#gTarget').value);
      if (!name) return U().toast('Name your goal');
      if (!(target > 0)) return U().toast('Enter a target amount');
      const rec = { name, target, deadline: q('#gDate').value, icon: st.icon, color: st.color };
      if (g) Object.assign(g, rec); else S().goals.push(Object.assign({ id: C.uid(), history: [] }, rec));
      C.save(); U().closeSheet(); U().render();
    };
    if (q('#gAdd')) q('#gAdd').onclick = () => goalMoney(g.id, 1);
    if (q('#gOut')) q('#gOut').onclick = () => goalMoney(g.id, -1);
    if (q('#gDel')) q('#gDel').onclick = () => U().confirmBox(`Delete "${g.name}"?`, 'Delete', () => { S().goals = S().goals.filter((x) => x.id !== g.id); C.save(); U().render(); }, true);
  }
  function goalMoney(id, sign) {
    const g = S().goals.find((x) => x.id === id);
    const info = C.goalInfo(g);
    const sh = U().sheet(sign > 0 ? `Add to ${g.name}` : `Take out of ${g.name}`, `
      <div class="f"><label>Amount</label><input class="in num" id="gmAmt" inputmode="decimal" placeholder="${sign > 0 && info.perMonth ? 'Suggested ' + F(info.perMonth) : '0'}" style="font-size:24px;font-weight:800"></div>
      ${sign > 0 ? `<div class="sugg" style="padding:0 0 12px">${[500, 1000, 2000, 5000].map((v) => `<button data-v="${v}">+${F(v)}</button>`).join('')}${info.perMonth ? `<button data-v="${info.perMonth}">Monthly target</button>` : ''}</div>` : ''}
      <button class="btn pri block" id="gmGo">${sign > 0 ? 'Add' : 'Take out'}</button>`);
    const inp = sh.querySelector('#gmAmt');
    sh.querySelectorAll('[data-v]').forEach((b) => (b.onclick = () => (inp.value = b.dataset.v)));
    setTimeout(() => inp.focus(), 50);
    sh.querySelector('#gmGo').onclick = () => {
      const v = C.evalExpr(inp.value);
      if (!(v > 0)) return U().toast('Enter an amount');
      (g.history = g.history || []).push({ date: C.today(), amount: sign * v });
      C.save(); U().closeSheet(); U().render();
      const after = C.goalInfo(g);
      U().toast(after.done && sign > 0 ? `🎉 You reached ${g.name}!` : `${sign > 0 ? 'Added' : 'Took out'} ${F(v)}`);
      if (after.done && sign > 0) confetti();
    };
  }
  function confetti() {
    const box = document.createElement('div');
    box.style.cssText = 'position:fixed;inset:0;pointer-events:none;z-index:95;overflow:hidden';
    for (let i = 0; i < 70; i++) {
      const p = document.createElement('i');
      const x = Math.random() * 100, d = 1.6 + Math.random() * 1.6, c = COLORS[i % COLORS.length];
      p.style.cssText = `position:absolute;left:${x}%;top:-12px;width:8px;height:12px;background:${c};border-radius:2px;transform:rotate(${Math.random() * 360}deg);transition:transform ${d}s linear, top ${d}s cubic-bezier(.3,.7,.6,1), opacity ${d}s;`;
      box.appendChild(p);
      requestAnimationFrame(() => requestAnimationFrame(() => { p.style.top = '105%'; p.style.transform = `rotate(${720 + Math.random() * 720}deg) translateX(${(Math.random() - .5) * 120}px)`; p.style.opacity = '.7'; }));
    }
    document.body.appendChild(box);
    setTimeout(() => box.remove(), 3500);
  }

  /* ================= Accounts ================= */
  function accountsSheet() {
    const accs = S().accounts;
    const sh = U().sheet('Accounts', `<div class="card" style="margin:0 0 12px"><div class="sm muted">Total balance</div><div class="num" style="font-size:28px;font-weight:800">${F(C.netWorth())}</div></div>
      ${accs.map((a) => { const bal = C.accountBalance(a.id); return `<div class="tx" data-editacc="${a.id}" style="padding:11px 4px">${U().icBox(a.icon, a.color)}<div class="grow"><div class="t">${esc(a.name)}${a.archived ? ' <span class="chip-s">hidden</span>' : ''}</div><div class="sub">${{ cash: 'Cash', bank: 'Bank / UPI', card: 'Credit card', wallet: 'Wallet', invest: 'Investments' }[a.type] || ''}</div></div><div class="amt num ${bal < 0 ? 'bad' : ''}">${F(bal)}${a.type === 'card' && bal < 0 ? '<div class="sub">due</div>' : ''}</div></div>`; }).join('')}
      <button class="btn pri block" style="margin-top:12px" id="aAdd">＋ Add account</button>
      <button class="btn ghost block" style="margin-top:10px" id="aTr">⇄ Transfer between accounts</button>`);
    sh.querySelectorAll('[data-editacc]').forEach((r) => (r.onclick = () => accountSheet(r.dataset.editacc)));
    sh.querySelector('#aAdd').onclick = () => accountSheet();
    sh.querySelector('#aTr').onclick = () => addTx({ type: 'transfer' });
  }
  function accountSheet(id) {
    const a = id ? S().accounts.find((x) => x.id === id) : null;
    const st = a ? Object.assign({}, a) : { name: '', type: 'bank', icon: '🏦', color: COLORS[2], opening: '' };
    const used = a ? S().txs.some((t) => t.accountId === id || t.toAccountId === id) : false;
    const sh = U().sheet(a ? 'Edit account' : 'New account', `
      <div class="row" style="margin-bottom:14px"><button class="ibtn" id="acIcon" style="width:56px;height:56px;font-size:28px;border-radius:18px">${st.icon}</button><input class="in grow" id="acName" placeholder="e.g. HDFC Savings, Paytm, Cash" value="${esc(st.name)}"></div>
      <div id="emojiBox" class="hidden" style="display:flex;flex-wrap:wrap;gap:6px;margin-bottom:14px">${EMOJI.map((e) => `<button class="ibtn" data-em="${e}" style="width:40px;height:40px">${e}</button>`).join('')}</div>
      <div class="f"><label>Type</label><div class="seg inset">${[['cash', 'Cash'], ['bank', 'Bank'], ['card', 'Card'], ['wallet', 'Wallet']].map(([k, l]) => `<button data-ty="${k}" class="${st.type === k ? 'on' : ''}">${l}</button>`).join('')}</div></div>
      <div class="f"><label id="acOpenL">${st.type === 'card' ? 'Amount owed right now (enter as negative, e.g. -5000)' : 'Current balance'}</label><input class="in num" id="acOpen" inputmode="decimal" value="${a ? C.accountBalance(a.id) : ''}" placeholder="0"></div>
      <button class="btn pri block" id="acSave">${a ? 'Save' : 'Add account'}</button>
      ${a ? `<button class="btn ghost block" style="margin-top:10px" id="acArch">${a.archived ? 'Show account again' : 'Hide account'}</button>` : ''}
      ${a && !used ? '<button class="btn danger block" style="margin-top:10px" id="acDel">Delete account</button>' : ''}`);
    const q = (s) => sh.querySelector(s);
    q('#acIcon').onclick = () => q('#emojiBox').classList.toggle('hidden');
    sh.querySelectorAll('[data-em]').forEach((e) => (e.onclick = () => { st.icon = e.dataset.em; q('#acIcon').textContent = st.icon; q('#emojiBox').classList.add('hidden'); }));
    sh.querySelectorAll('[data-ty]').forEach((b) => (b.onclick = () => {
      st.type = b.dataset.ty;
      sh.querySelectorAll('[data-ty]').forEach((x) => x.classList.toggle('on', x === b));
      q('#acOpenL').textContent = st.type === 'card' ? 'Amount owed right now (enter as negative, e.g. -5000)' : 'Current balance';
      if (!a) { st.icon = { cash: '💵', bank: '🏦', card: '💳', wallet: '📱' }[st.type]; q('#acIcon').textContent = st.icon; }
    }));
    q('#acSave').onclick = () => {
      const name = q('#acName').value.trim();
      if (!name) return U().toast('Name the account');
      const bal = C.evalExpr(q('#acOpen').value || '0') || 0;
      const color = { cash: '#3ecf8e', bank: '#5b8cff', card: '#ff5d73', wallet: '#c084fc' }[st.type];
      if (a) {
        // keep history: adjust the opening balance so the current balance matches what you typed
        const diff = bal - C.accountBalance(a.id);
        Object.assign(a, { name, type: st.type, icon: st.icon, color, opening: C.r2((Number(a.opening) || 0) + diff) });
      } else S().accounts.push({ id: C.uid(), name, type: st.type, icon: st.icon, color, opening: bal });
      C.save(); U().closeSheet(); U().render(); accountsSheet();
    };
    if (q('#acArch')) q('#acArch').onclick = () => { a.archived = !a.archived; C.save(); U().render(); accountsSheet(); };
    if (q('#acDel')) q('#acDel').onclick = () => { S().accounts = S().accounts.filter((x) => x.id !== id); C.save(); U().render(); accountsSheet(); };
  }

  /* ================= Categories ================= */
  function categoriesSheet(type) {
    type = type || 'expense';
    const list = S().categories.filter((c) => c.type === type);
    const sh = U().sheet('Categories', `<div class="seg inset">${[['expense', 'Expense'], ['income', 'Income']].map(([k, l]) => `<button data-ct="${k}" class="${type === k ? 'on' : ''}">${l}</button>`).join('')}</div>
      ${list.map((c) => `<div class="tx" data-editcat="${c.id}" style="padding:9px 4px;${c.hidden ? 'opacity:.45' : ''}">${U().icBox(c.icon, c.color)}<div class="grow"><div class="t">${esc(c.name)}</div>${c.hidden ? '<div class="sub">Hidden</div>' : ''}</div><span class="muted">›</span></div>`).join('')}
      <button class="btn pri block" style="margin-top:12px" id="ctAdd">＋ New category</button>`);
    sh.querySelectorAll('[data-ct]').forEach((b) => (b.onclick = () => categoriesSheet(b.dataset.ct)));
    sh.querySelectorAll('[data-editcat]').forEach((r) => (r.onclick = () => catSheet(r.dataset.editcat, type, () => categoriesSheet(type))));
    sh.querySelector('#ctAdd').onclick = () => catSheet(null, type, () => categoriesSheet(type));
  }
  function catSheet(id, type, done) {
    const c = id ? S().categories.find((x) => x.id === id) : null;
    const st = c ? Object.assign({}, c) : { name: '', icon: '📦', color: COLORS[(S().categories.length) % COLORS.length], type };
    const used = c ? S().txs.some((t) => t.categoryId === id) : false;
    const sh = U().sheet(c ? 'Edit category' : 'New category', `
      <div class="row" style="margin-bottom:14px"><button class="ibtn" id="caIcon" style="width:56px;height:56px;font-size:28px;border-radius:18px;background:${U().tint(st.color, .2)}">${st.icon}</button><input class="in grow" id="caName" placeholder="Category name" value="${esc(st.name)}"></div>
      <div style="display:flex;flex-wrap:wrap;gap:6px;margin-bottom:14px">${EMOJI.map((e) => `<button class="ibtn" data-em="${e}" style="width:40px;height:40px">${e}</button>`).join('')}</div>
      <div class="row" style="flex-wrap:wrap;gap:8px;margin-bottom:16px">${COLORS.map((x) => `<button data-col="${x}" style="width:30px;height:30px;border-radius:50%;border:3px solid ${x === st.color ? 'var(--text)' : 'transparent'};background:${x}" aria-label="colour"></button>`).join('')}</div>
      <button class="btn pri block" id="caSave">Save</button>
      ${c ? `<button class="btn ghost block" style="margin-top:10px" id="caHide">${c.hidden ? 'Show category' : 'Hide category'}</button>` : ''}
      ${c && !used ? '<button class="btn danger block" style="margin-top:10px" id="caDel">Delete</button>' : ''}`);
    const q = (s) => sh.querySelector(s);
    sh.querySelectorAll('[data-em]').forEach((e) => (e.onclick = () => { st.icon = e.dataset.em; q('#caIcon').textContent = st.icon; }));
    sh.querySelectorAll('[data-col]').forEach((b) => (b.onclick = () => { st.color = b.dataset.col; q('#caIcon').style.background = U().tint(st.color, .2); sh.querySelectorAll('[data-col]').forEach((x) => (x.style.borderColor = x === b ? 'var(--text)' : 'transparent')); }));
    q('#caSave').onclick = () => {
      const name = q('#caName').value.trim();
      if (!name) return U().toast('Name it');
      let nid = id;
      if (c) Object.assign(c, { name, icon: st.icon, color: st.color });
      else { nid = C.uid(); S().categories.push({ id: nid, name, icon: st.icon, color: st.color, type, hidden: false }); }
      C.save(); U().closeSheet(); U().render(); done && done(nid);
    };
    if (q('#caHide')) q('#caHide').onclick = () => { c.hidden = !c.hidden; C.save(); U().closeSheet(); U().render(); done && done(id); };
    if (q('#caDel')) q('#caDel').onclick = () => { S().categories = S().categories.filter((x) => x.id !== id); delete S().budgets.cats[id]; C.save(); U().closeSheet(); U().render(); done && done(null); };
  }

  window.Sheets = { addTx, smsSheet, setBudgetSheet, catBudgetSheet, suggestSheet, billSheet, payBill, goalSheet, goalMoney, accountsSheet, accountSheet, categoriesSheet, catSheet };
})();
