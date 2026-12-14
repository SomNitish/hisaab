/* Hisaab — start-up, navigation, settings actions, onboarding and PIN lock */
(function () {
  'use strict';
  const C = window.Core, U = window.UI, Sh = window.Sheets;
  const S = () => C.S;
  const v = U.view;
  const esc = U.esc;
  const CURRENCIES = ['INR', 'USD', 'EUR', 'GBP', 'AED', 'SGD', 'AUD', 'CAD', 'JPY', 'NPR', 'LKR', 'BDT', 'THB', 'MYR', 'CHF', 'ZAR', 'SAR', 'NZD'];

  function download(name, text, type) {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([text], { type }));
    a.download = name;
    document.body.appendChild(a); a.click();
    setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 400);
  }
  async function sha(text) {
    const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode('hisaab:' + text));
    return Array.from(new Uint8Array(buf)).map((b) => b.toString(16).padStart(2, '0')).join('');
  }
  function pickFile(accept, cb) {
    const f = document.getElementById('fileIn') || Object.assign(document.createElement('input'), { type: 'file', id: 'fileIn', className: 'hidden' });
    if (!f.parentNode) document.body.appendChild(f);
    f.accept = accept; f.value = '';
    f.onchange = () => { const file = f.files[0]; if (file) file.text().then(cb); };
    f.click();
  }

  /* ---------- clicks (one listener for the whole app) ---------- */
  document.addEventListener('click', (e) => {
    if (e.target.closest('.ov') && !e.target.closest('[data-tx],[data-bill],[data-goal]')) return; // sheets bind their own
    const el = (s) => e.target.closest(s);
    let x;
    if ((x = el('.nav a'))) { e.preventDefault(); U.haptic(5); U.go(x.dataset.tab); return; }
    if ((x = el('[data-go]'))) { U.go(x.dataset.go); return; }
    if ((x = el('[data-pay]'))) { e.stopPropagation(); Sh.payBill(x.dataset.pay); return; }
    if ((x = el('[data-addgoal]'))) { e.stopPropagation(); Sh.goalMoney(x.dataset.addgoal, 1); return; }
    if ((x = el('[data-tx]'))) { Sh.addTx({ id: x.dataset.tx }); return; }
    if ((x = el('[data-bill]'))) { Sh.billSheet(x.dataset.bill); return; }
    if ((x = el('[data-goal]'))) { Sh.goalSheet(x.dataset.goal); return; }
    if ((x = el('[data-budcat]'))) { Sh.catBudgetSheet(x.dataset.budcat); return; }
    if ((x = el('[data-addbud]'))) { Sh.catBudgetSheet(x.dataset.addbud); return; }
    if ((x = el('[data-accid]'))) { v.filter = 'acc:' + x.dataset.accid; U.go('activity'); return; }
    if ((x = el('[data-cat]')) && !el('.ov')) { v.filter = 'cat:' + x.dataset.cat; U.go('activity'); return; }
    if ((x = el('[data-catf]'))) { v.offset = v.insOffset; v.filter = 'cat:' + x.dataset.catf; U.go('activity'); return; }
    if ((x = el('[data-f]'))) { v.filter = x.dataset.f; v.selDay = null; U.render(); return; }
    if ((x = el('[data-plan]'))) { v.plan = x.dataset.plan; U.render(); return; }
    if ((x = el('[data-day]'))) { v.selDay = v.selDay === x.dataset.day ? null : x.dataset.day; U.render(); return; }
    if (!(x = el('[data-act]'))) return;
    act(x.dataset.act, x);
  });

  function act(a) {
    const s = S().settings;
    switch (a) {
      case 'prevM': v.offset--; v.selDay = null; U.render(); break;
      case 'nextM': if (v.offset < 0) v.offset++; v.selDay = null; U.render(); break;
      case 'prevI': v.insOffset--; U.render(); break;
      case 'nextI': if (v.insOffset < 0) v.insOffset++; U.render(); break;
      case 'search': v.tab = 'activity'; U.render(); setTimeout(() => { const q = document.getElementById('q'); if (q) q.focus(); }, 30); break;
      case 'settings': U.go('settings'); break;
      case 'toggleCal': v.actMode = v.actMode === 'cal' ? 'list' : 'cal'; v.selDay = null; U.render(); break;
      case 'clearDay': v.selDay = null; U.render(); break;
      case 'setBudget': Sh.setBudgetSheet(); break;
      case 'suggest': Sh.suggestSheet(); break;
      case 'addCatBudget': Sh.catBudgetSheet(null); break;
      case 'addBill': Sh.billSheet(null); break;
      case 'addGoal': Sh.goalSheet(null); break;
      case 'accounts': Sh.accountsSheet(); break;
      case 'addAccount': Sh.accountSheet(null); break;
      case 'categories': Sh.categoriesSheet(); break;
      case 'export': {
        const c = C.cycleOf(C.today(), v.offset);
        const sh = U.sheet('Export transactions', `<p class="sm muted" style="margin-top:0">A CSV file opens in Excel or Google Sheets.</p>
          <button class="btn pri block" id="exM">This view · ${esc(c.label)}</button><button class="btn ghost block" style="margin-top:10px" id="exA">Everything (${S().txs.length})</button>`);
        sh.querySelector('#exM').onclick = () => { download(`hisaab-${c.start}.csv`, C.toCSV(C.txIn(c)), 'text/csv'); U.closeSheet(); };
        sh.querySelector('#exA').onclick = () => { download(`hisaab-all-${C.today()}.csv`, C.toCSV(S().txs), 'text/csv'); U.closeSheet(); };
        break;
      }
      case 'editName': {
        const sh = U.sheet('Your name', `<input class="in" id="nm" value="${esc(s.name)}" placeholder="What should we call you?"><button class="btn pri block" style="margin-top:12px" id="nmS">Save</button>`);
        sh.querySelector('#nmS').onclick = () => { s.name = sh.querySelector('#nm').value.trim(); C.save(); U.closeSheet(); U.render(); };
        break;
      }
      case 'currency': {
        const sh = U.sheet('Currency', CURRENCIES.map((c) => `<div class="setrow" data-cur="${c}" style="padding:12px 4px"><div class="grow b">${c}</div>${c === s.currency ? '✓' : ''}</div>`).join(''));
        sh.querySelectorAll('[data-cur]').forEach((r) => (r.onclick = () => { s.currency = r.dataset.cur; C.save(); location.reload(); }));
        break;
      }
      case 'startDay': {
        const sh = U.sheet('Month starts on', `<p class="sm muted" style="margin-top:0">If you're paid on the 25th, start your month on the 25th so budgets match your pay cycle.</p>
          <div style="display:grid;grid-template-columns:repeat(7,1fr);gap:6px">${Array.from({ length: 28 }, (_, i) => i + 1).map((d) => `<button class="btn small ${d === s.startDay ? 'pri' : ''}" data-sd="${d}">${d}</button>`).join('')}</div>`);
        sh.querySelectorAll('[data-sd]').forEach((b) => (b.onclick = () => { s.startDay = Number(b.dataset.sd); C.save(); U.closeSheet(); v.offset = 0; U.render(); U.toast(`Month now starts on day ${s.startDay}`); }));
        break;
      }
      case 'theme': {
        const sh = U.sheet('Theme', [['dark', '🌙 Dark'], ['light', '☀️ Light'], ['auto', '📱 Match phone']].map(([k, l]) => `<div class="setrow" data-th="${k}" style="padding:13px 4px"><div class="grow b">${l}</div>${k === s.theme ? '✓' : ''}</div>`).join(''));
        sh.querySelectorAll('[data-th]').forEach((r) => (r.onclick = () => { s.theme = r.dataset.th; C.save(); U.applyTheme(); U.closeSheet(); U.render(); }));
        break;
      }
      case 'haptics': s.haptics = !s.haptics; C.save(); U.render(); break;
      case 'pin':
        if (s.pinHash) U.confirmBox('Turn off the app lock?', 'Turn off', () => { s.pinHash = null; C.save(); U.render(); U.toast('App lock off'); });
        else pinSetup();
        break;
      case 'backup': download(`hisaab-backup-${C.today()}.json`, JSON.stringify(S()), 'application/json'); U.toast('Backup downloaded'); break;
      case 'restore':
        pickFile('.json,application/json', (txt) => U.confirmBox('Replace everything on this phone with this backup?', 'Restore', () => {
          try { C.replace(JSON.parse(txt)); U.applyTheme(); U.render(); U.toast('Backup restored'); } catch (e) { U.toast('That is not a Hisaab backup file'); }
        }));
        break;
      case 'importCsv': {
        const accs = S().accounts.filter((x) => !x.archived);
        const sh = U.sheet('Import CSV', `<p class="sm muted" style="margin-top:0">Works with a Hisaab export or a bank statement saved as CSV (columns like Date, Description/Narration, Debit, Credit or Amount). Categories are guessed from the description.</p>
          <div class="f"><label>Put transactions in</label><select class="in" id="imA">${accs.map((x) => `<option value="${x.id}">${esc(x.icon + ' ' + x.name)}</option>`).join('')}</select></div>
          <button class="btn pri block" id="imGo">Choose CSV file</button>`);
        sh.querySelector('#imGo').onclick = () => {
          const accId = sh.querySelector('#imA').value;
          pickFile('.csv,text/csv', (txt) => { try { const n = C.importCSV(txt, accId); C.save(); U.closeSheet(); U.render(); U.toast(`Imported ${n} transaction${n === 1 ? '' : 's'}`); } catch (e) { U.toast(e.message); } });
        };
        break;
      }
      case 'demo':
        U.confirmBox('Load demo data? This replaces your current data on this phone.', 'Load demo', () => { C.demo(); v.offset = 0; U.go('home'); U.toast('Demo data loaded — explore!'); }, true);
        break;
      case 'wipe':
        U.confirmBox('Erase all transactions, budgets, bills and goals on this phone? This cannot be undone.', 'Erase everything', () => { C.reset(); location.reload(); }, true);
        break;
    }
  }

  /* ---------- PIN ---------- */
  function keypadHTML() { return `<div class="keys">${['1', '2', '3', '4', '5', '6', '7', '8', '9', '', '0', '⌫'].map((k) => k ? `<button data-pk="${k}">${k}</button>` : '<span></span>').join('')}</div>`; }
  function pinSetup() {
    let first = null, cur = '';
    const sh = U.sheet('Set a 4-digit PIN', `<div class="col" style="align-items:center;gap:18px;padding:6px 0 10px"><div class="sm muted" id="pinMsg">Enter a new PIN</div><div class="dots" style="display:flex;gap:14px" id="pinDots">${'<i style="width:14px;height:14px;border-radius:50%;border:2px solid var(--muted)"></i>'.repeat(4)}</div><div style="width:min(320px,100%)">${keypadHTML().replace('class="keys"', 'class="keys" style="grid-template-columns:repeat(3,1fr);padding:0"')}</div></div>`);
    const dots = () => sh.querySelectorAll('#pinDots i').forEach((d, i) => (d.style.background = i < cur.length ? 'var(--text)' : 'none'));
    sh.querySelectorAll('[data-pk]').forEach((b) => (b.onclick = async () => {
      const k = b.dataset.pk;
      if (k === '⌫') cur = cur.slice(0, -1); else if (cur.length < 4) cur += k;
      dots();
      if (cur.length === 4) {
        if (!first) { first = cur; cur = ''; setTimeout(() => { sh.querySelector('#pinMsg').textContent = 'Enter it again to confirm'; dots(); }, 150); }
        else if (first === cur) { S().settings.pinHash = await sha(cur); C.save(); U.closeSheet(); U.render(); U.toast('🔒 App lock is on'); }
        else { first = null; cur = ''; sh.querySelector('#pinMsg').textContent = "PINs didn't match — try again"; setTimeout(dots, 150); }
      }
    }));
  }
  let locked = false;
  function showLock() {
    if (!S().settings.pinHash || locked) return;
    locked = true;
    let cur = '';
    const el = document.createElement('div');
    el.className = 'lock';
    el.innerHTML = `<div class="onb" style="min-height:auto;padding:0;align-items:center;text-align:center"><div class="logo" style="margin:0 auto 14px">₹</div></div><div class="b" style="font-size:18px">Enter PIN</div><div class="dots">${'<i></i>'.repeat(4)}</div>${keypadHTML()}<button class="link" id="forgot">Forgot PIN?</button>`;
    document.body.appendChild(el);
    const dots = () => el.querySelectorAll('.dots i').forEach((d, i) => d.classList.toggle('f', i < cur.length));
    const press = async (k) => {
      if (k === '⌫') cur = cur.slice(0, -1); else if (cur.length < 4) cur += k;
      dots();
      if (cur.length === 4) {
        if ((await sha(cur)) === S().settings.pinHash) { el.remove(); locked = false; }
        else { const d = el.querySelector('.dots'); d.classList.remove('shake'); void d.offsetWidth; d.classList.add('shake'); cur = ''; setTimeout(dots, 300); if (navigator.vibrate) navigator.vibrate(60); }
      }
    };
    el.querySelectorAll('[data-pk]').forEach((b) => (b.onclick = () => press(b.dataset.pk)));
    const kh = (e) => { if (!document.body.contains(el)) return document.removeEventListener('keydown', kh); if (/^\d$/.test(e.key)) press(e.key); else if (e.key === 'Backspace') press('⌫'); };
    document.addEventListener('keydown', kh);
    el.querySelector('#forgot').onclick = () => alert('The PIN can only be removed by erasing this app\'s data: in your browser, clear site data for this website. If you have a backup file, you can restore it afterwards.');
  }
  let hiddenAt = 0;
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) hiddenAt = Date.now();
    else if (hiddenAt && Date.now() - hiddenAt > 60000) showLock();
  });

  /* ---------- onboarding ---------- */
  function onboarding() {
    const app = document.getElementById('app');
    document.querySelector('.nav').classList.add('hidden');
    app.innerHTML = `<div class="onb page"><div class="logo">₹</div><h1>Know where every rupee goes.</h1>
      <p class="muted" style="margin:0 0 10px">A private budget app that lives on your phone. No sign-up, no bank login, no ads.</p>
      <div class="feat"><div class="e">⚡</div><div><b>Add in 3 taps</b><div class="sm muted">Big keypad, smart categories, paste a bank SMS</div></div></div>
      <div class="feat"><div class="e">🎯</div><div><b>Budgets that guide you</b><div class="sm muted">Safe-to-spend per day, rollovers, alerts before you overspend</div></div></div>
      <div class="feat"><div class="e">🔁</div><div><b>Bills, subscriptions & goals</b><div class="sm muted">Reminders before due dates, savings goals with progress</div></div></div>
      <div class="feat"><div class="e">🔒</div><div><b>Your data stays here</b><div class="sm muted">Saved only on this phone. Optional PIN lock and backups</div></div></div>
      <div class="f" style="margin-top:18px"><label>Your name (optional)</label><input class="in" id="obName" placeholder="Your name"></div>
      <div class="row"><div class="f grow"><label>Currency</label><select class="in" id="obCur">${CURRENCIES.map((c) => `<option>${c}</option>`).join('')}</select></div>
        <div class="f grow"><label>Month starts on</label><select class="in" id="obSd">${Array.from({ length: 28 }, (_, i) => `<option value="${i + 1}">${i === 0 ? '1st (calendar)' : 'Day ' + (i + 1)}</option>`).join('')}</select></div></div>
      <div class="f"><label>Money in your bank / UPI right now (optional)</label><input class="in num" id="obBal" inputmode="decimal" placeholder="0"></div>
      <button class="btn pri block" id="obGo" style="margin-top:6px">Get started</button>
      <button class="btn ghost block" id="obDemo" style="margin-top:10px">Explore with demo data first</button></div>`;
    const finish = () => { S().settings.onboarded = true; C.save(); document.querySelector('.nav').classList.remove('hidden'); U.go('home'); };
    document.getElementById('obGo').onclick = () => {
      const s = S().settings;
      s.name = document.getElementById('obName').value.trim();
      s.currency = document.getElementById('obCur').value;
      s.startDay = Number(document.getElementById('obSd').value);
      const bal = C.evalExpr(document.getElementById('obBal').value || '0');
      const bank = S().accounts.find((a) => a.id === 'bank');
      if (bank && bal > 0) bank.opening = bal;
      finish();
      setTimeout(() => U.toast('Tap ＋ to add your first expense'), 400);
    };
    document.getElementById('obDemo').onclick = () => { C.demo(); finish(); U.toast('Demo data loaded. Erase it anytime in Settings.'); };
  }

  /* ---------- boot ---------- */
  function boot() {
    C.load();
    U.applyTheme();
    matchMedia('(prefers-color-scheme: light)').addEventListener('change', () => S().settings.theme === 'auto' && U.applyTheme());
    const nav = document.querySelector('.nav');
    nav.innerHTML = `<a href="#" data-tab="home">${U.ICON.home}Home</a><a href="#" data-tab="activity">${U.ICON.activity}Activity</a>
      <button class="add" id="addBtn" aria-label="Add transaction">＋</button>
      <a href="#" data-tab="plan">${U.ICON.plan}Plan</a><a href="#" data-tab="insights">${U.ICON.insights}Insights</a>`;
    document.getElementById('addBtn').onclick = () => { U.haptic(10); Sh.addTx({}); };
    // long-press ＋ to paste a bank SMS
    let lp;
    const ab = document.getElementById('addBtn');
    ab.addEventListener('touchstart', () => { lp = setTimeout(() => { lp = 'done'; U.haptic(20); Sh.addTx({}); Sh.smsSheet(); }, 550); }, { passive: true });
    ab.addEventListener('touchend', (e) => { if (lp === 'done') e.preventDefault(); clearTimeout(lp); lp = null; });
    if (!S().settings.onboarded) onboarding(); else U.render();
    showLock();
    // keyboard shortcut on laptops: N = new transaction
    document.addEventListener('keydown', (e) => { if (e.key.toLowerCase() === 'n' && !document.querySelector('.ov') && !/INPUT|TEXTAREA|SELECT/.test(document.activeElement.tagName) && !locked) { e.preventDefault(); Sh.addTx({}); } });
    // ?add=1 from the home-screen shortcut
    if (/[?&]add=1/.test(location.search) && S().settings.onboarded) setTimeout(() => Sh.addTx({}), 300);
    // new day while open → refresh bills and "today"
    let day = C.today();
    setInterval(() => { if (C.today() !== day) { day = C.today(); if (C.runBills()) C.save(); if (!document.querySelector('.ov')) U.render(); } }, 60000);
    if ('serviceWorker' in navigator && (location.protocol === 'https:' || location.hostname === 'localhost')) navigator.serviceWorker.register('sw.js').catch(() => {});
  }
  document.addEventListener('DOMContentLoaded', boot);
})();
