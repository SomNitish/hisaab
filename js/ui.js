/* Hisaab — screens */
(function () {
  'use strict';
  const C = window.Core;
  const S = () => C.S;
  const $ = (s, r) => (r || document).querySelector(s);
  const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const F = (n, o) => C.fmt(n, o);

  const view = { tab: 'home', offset: 0, filter: 'all', q: '', plan: 'budgets', actMode: 'list', selDay: null, insOffset: 0 };

  /* ---------- tiny helpers ---------- */
  function haptic(ms) { if (S().settings.haptics && navigator.vibrate) try { navigator.vibrate(ms || 8); } catch (e) {} }
  let tTimer;
  function toast(msg, action, fn) {
    document.querySelectorAll('.toast').forEach((t) => t.remove());
    const t = document.createElement('div');
    t.className = 'toast';
    t.innerHTML = `<span>${esc(msg)}</span>${action ? `<button>${esc(action)}</button>` : ''}`;
    document.body.appendChild(t);
    if (action) t.querySelector('button').onclick = () => { t.remove(); fn(); };
    clearTimeout(tTimer);
    tTimer = setTimeout(() => t.remove(), action ? 5000 : 2400);
  }
  function sheet(title, html, opts) {
    opts = opts || {};
    closeSheet(true);
    const ov = document.createElement('div');
    ov.className = 'ov';
    ov.innerHTML = `<div class="sheet" role="dialog" aria-label="${esc(title)}"><div class="grab"></div>
      ${title ? `<div class="sh"><h3>${esc(title)}</h3>${opts.right || ''}<button class="ibtn" data-x aria-label="Close">✕</button></div>` : ''}
      <div class="${opts.raw ? '' : 'bd'}">${html}</div></div>`;
    document.body.appendChild(ov);
    document.body.style.overflow = 'hidden';
    ov.addEventListener('click', (e) => { if (e.target === ov || e.target.closest('[data-x]')) closeSheet(); });
    // swipe down to close
    const sh = ov.querySelector('.sheet');
    let y0 = null;
    sh.addEventListener('touchstart', (e) => { if (sh.scrollTop <= 0) y0 = e.touches[0].clientY; }, { passive: true });
    sh.addEventListener('touchmove', (e) => { if (y0 != null) { const dy = e.touches[0].clientY - y0; if (dy > 0) sh.style.transform = `translateY(${dy}px)`; } }, { passive: true });
    sh.addEventListener('touchend', (e) => { if (y0 != null) { const dy = e.changedTouches[0].clientY - y0; sh.style.transform = ''; if (dy > 120) closeSheet(); } y0 = null; });
    return sh;
  }
  function closeSheet(instant) {
    const ov = $('.ov');
    if (!ov) return;
    ov.remove();
    document.body.style.overflow = '';
  }
  function confirmBox(msg, ok, fn, danger) {
    const sh = sheet('', `<div style="padding:8px 4px 4px"><div style="font-size:17px;font-weight:650;margin-bottom:18px">${esc(msg)}</div>
      <div class="row"><button class="btn ghost grow" data-x>Cancel</button><button class="btn ${danger ? 'danger' : 'pri'} grow" id="cOk">${esc(ok)}</button></div></div>`);
    sh.querySelector('#cOk').onclick = () => { closeSheet(); fn(); };
  }
  function relDate(d) {
    const t = C.today();
    if (d === t) return 'Today';
    if (d === C.addDays(t, -1)) return 'Yesterday';
    if (d === C.addDays(t, 1)) return 'Tomorrow';
    const x = C.parse(d);
    const sameYear = x.getFullYear() === new Date().getFullYear();
    return x.toLocaleDateString('en-IN', { weekday: 'short', day: 'numeric', month: 'short', year: sameYear ? undefined : 'numeric' });
  }
  function dueText(d) {
    const n = C.daysBetween(C.today(), d);
    if (n < 0) return { t: `${-n} day${n === -1 ? '' : 's'} overdue`, c: 'over' };
    if (n === 0) return { t: 'Due today', c: 'due' };
    if (n === 1) return { t: 'Due tomorrow', c: 'due' };
    if (n <= 3) return { t: `In ${n} days`, c: 'due' };
    return { t: C.parse(d).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' }), c: '' };
  }
  const tint = (hex, a) => `color-mix(in srgb, ${hex} ${Math.round((a || 0.18) * 100)}%, transparent)`;
  const icBox = (icon, color) => `<div class="ic" style="background:${tint(color, 0.18)}">${icon}</div>`;
  function barColor(p) { return p >= 1 ? 'var(--bad)' : p >= 0.85 ? 'var(--warn)' : 'var(--good)'; }
  function greet() { const h = new Date().getHours(); return h < 5 ? 'Up late' : h < 12 ? 'Good morning' : h < 17 ? 'Good afternoon' : 'Good evening'; }

  const ICON = {
    home: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M3 10.5 12 3l9 7.5V20a1 1 0 0 1-1 1h-5v-6H9v6H4a1 1 0 0 1-1-1z"/></svg>',
    activity: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round"><path d="M8 6h13M8 12h13M8 18h13"/><circle cx="3.5" cy="6" r="1"/><circle cx="3.5" cy="12" r="1"/><circle cx="3.5" cy="18" r="1"/></svg>',
    plan: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round"><circle cx="12" cy="12" r="9"/><path d="M12 3v9l6.5 6.5"/></svg>',
    insights: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round"><path d="M4 20V10M10 20V4M16 20v-7M22 20H2"/></svg>'
  };

  /* ---------- charts (hand-made SVG, no libraries) ---------- */
  function trendChart(c) {
    const cur = C.cumulative(c);
    const prevC = C.cycleOf(c.start, -1);
    const prev = C.cumulative(prevC);
    const t = C.today();
    const upto = t > c.end ? cur.length : t < c.start ? 0 : C.daysBetween(c.start, t) + 1;
    const b = C.budgetSummary(c);
    const W = 340, H = 150, P = 6;
    const max = Math.max(1, ...cur.slice(0, upto), ...prev, b.has ? b.total : 0) * 1.08;
    const x = (i, n) => P + (i / Math.max(1, n - 1)) * (W - 2 * P);
    const y = (v) => H - 8 - (v / max) * (H - 22);
    const path = (arr, n, len) => arr.slice(0, len).map((v, i) => `${i ? 'L' : 'M'}${x(i, n).toFixed(1)},${y(v).toFixed(1)}`).join(' ');
    const n = c.days;
    let svg = `<svg class="chart" viewBox="0 0 ${W} ${H}" role="img" aria-label="Spending this month compared with last month">
      <defs><linearGradient id="ga" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#8b7bff" stop-opacity=".45"/><stop offset="1" stop-color="#8b7bff" stop-opacity="0"/></linearGradient>
      <linearGradient id="gl" x1="0" x2="1"><stop offset="0" stop-color="#7b5cff"/><stop offset="1" stop-color="#38bdf8"/></linearGradient></defs>`;
    if (b.has) svg += `<line x1="${P}" x2="${W - P}" y1="${y(b.total)}" y2="${y(b.total)}" stroke="currentColor" stroke-opacity=".25" stroke-dasharray="4 5"/><text x="${W - P}" y="${y(b.total) - 5}" text-anchor="end" font-size="10" fill="currentColor" opacity=".55">Budget ${esc(F(b.total, { short: true }))}</text>`;
    if (prev.length) svg += `<path d="${path(prev, prev.length, prev.length)}" fill="none" stroke="currentColor" stroke-opacity=".3" stroke-width="2" stroke-dasharray="3 4"/>`;
    if (upto > 0) {
      const line = path(cur, n, upto);
      svg += `<path d="${line} L${x(upto - 1, n).toFixed(1)},${H - 8} L${x(0, n).toFixed(1)},${H - 8} Z" fill="url(#ga)"/>`;
      svg += `<path d="${line}" fill="none" stroke="url(#gl)" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"/>`;
      svg += `<circle cx="${x(upto - 1, n)}" cy="${y(cur[upto - 1])}" r="5" fill="#fff" stroke="#7b5cff" stroke-width="3"/>`;
    }
    svg += '</svg>';
    const prevAtSame = prev[Math.min(prev.length, upto) - 1] || 0;
    const nowV = cur[upto - 1] || 0;
    const diff = prevAtSame ? (nowV - prevAtSame) / prevAtSame : null;
    const note = diff == null || !upto ? '' : `<span class="${diff > 0 ? 'bad' : 'good'} b">${diff > 0 ? '▲' : '▼'} ${Math.abs(Math.round(diff * 100))}%</span> <span class="muted">vs same day last month</span>`;
    return { svg, note, nowV };
  }

  function donut(data, total, center) {
    const R = 54, r = 38, cx = 64, cy = 64;
    if (!total) return '';
    let a = -Math.PI / 2, out = '';
    data.forEach((d) => {
      const ang = (d.amount / total) * Math.PI * 2;
      if (ang <= 0) return;
      const a2 = a + Math.max(0, ang - 0.03);
      const large = ang > Math.PI ? 1 : 0;
      const p = (rad, A) => `${(cx + rad * Math.cos(A)).toFixed(2)} ${(cy + rad * Math.sin(A)).toFixed(2)}`;
      out += data.length === 1 ? `<circle cx="${cx}" cy="${cy}" r="${(R + r) / 2}" fill="none" stroke="${d.cat.color}" stroke-width="${R - r}"/>`
        : `<path d="M ${p(R, a)} A ${R} ${R} 0 ${large} 1 ${p(R, a2)} L ${p(r, a2)} A ${r} ${r} 0 ${large} 0 ${p(r, a)} Z" fill="${d.cat.color}"/>`;
      a += ang;
    });
    return `<svg width="128" height="128" viewBox="0 0 128 128" role="img" aria-label="Spending by category">${out}
      <text x="64" y="60" text-anchor="middle" font-size="10" fill="currentColor" opacity=".6">${esc(center[0])}</text>
      <text x="64" y="77" text-anchor="middle" font-size="15" font-weight="800" fill="currentColor">${esc(center[1])}</text></svg>`;
  }

  function barsChart(months) {
    const W = 340, H = 160, P = 4;
    const max = Math.max(1, ...months.map((m) => Math.max(m.income, m.expense))) * 1.1;
    const bw = (W - 2 * P) / months.length;
    let s = `<svg class="chart" viewBox="0 0 ${W} ${H}" role="img" aria-label="Income and spending by month">`;
    months.forEach((m, i) => {
      const x0 = P + i * bw + bw * 0.18, w = bw * 0.3;
      const hI = (m.income / max) * (H - 30), hE = (m.expense / max) * (H - 30);
      s += `<rect x="${x0}" y="${H - 20 - hI}" width="${w}" height="${hI}" rx="5" fill="#3ecf8e" opacity="${m.cur ? 1 : .55}"/>`;
      s += `<rect x="${x0 + w + 3}" y="${H - 20 - hE}" width="${w}" height="${hE}" rx="5" fill="#ff5d73" opacity="${m.cur ? 1 : .55}"/>`;
      s += `<text x="${P + i * bw + bw / 2}" y="${H - 5}" text-anchor="middle" font-size="11" fill="currentColor" opacity="${m.cur ? .9 : .5}" font-weight="${m.cur ? 700 : 500}">${esc(m.label)}</text>`;
    });
    return s + '</svg>';
  }

  function ring(pct, color, icon, size) {
    size = size || 62;
    const r = size / 2 - 5, circ = 2 * Math.PI * r;
    return `<div class="ring" style="width:${size}px;height:${size}px"><svg width="${size}" height="${size}"><circle cx="${size / 2}" cy="${size / 2}" r="${r}" fill="none" stroke="var(--s3)" stroke-width="6"/>
      <circle cx="${size / 2}" cy="${size / 2}" r="${r}" fill="none" stroke="${color}" stroke-width="6" stroke-linecap="round" stroke-dasharray="${circ}" stroke-dashoffset="${circ * (1 - Math.min(1, pct))}"/></svg><div class="e">${icon}</div></div>`;
  }

  /* ---------- transaction row ---------- */
  function txRow(t, showDate) {
    if (t.type === 'transfer') {
      return `<div class="tx" data-tx="${t.id}">${icBox('⇄', '#5b8cff')}<div class="grow"><div class="t ell">${esc(t.note || 'Transfer')}</div><div class="sub ell">${esc(C.acc(t.accountId).name)} → ${esc(C.acc(t.toAccountId).name)}${showDate ? ' · ' + relDate(t.date) : ''}</div></div><div class="amt num">${F(t.amount)}</div></div>`;
    }
    const c = C.cat(t.categoryId);
    const inc = t.type === 'income';
    return `<div class="tx" data-tx="${t.id}">${icBox(c.icon, c.color)}<div class="grow"><div class="t ell">${esc(t.note || c.name)}</div><div class="sub ell">${esc(t.note ? c.name : '')}${t.note ? ' · ' : ''}${esc(C.acc(t.accountId).name)}${showDate ? ' · ' + relDate(t.date) : ''}${t.billId ? ' · 🔁' : ''}${(t.tags || []).length ? ' · ' + t.tags.map((x) => '#' + esc(x)).join(' ') : ''}</div></div>
      <div class="amt num ${inc ? 'good' : ''}">${inc ? '+' : '−'}${F(t.amount)}</div></div>`;
  }
  function grouped(list) {
    const by = {};
    list.forEach((t) => (by[t.date] = by[t.date] || []).push(t));
    return Object.keys(by).sort().reverse().map((d) => {
      const items = by[d].sort((a, b) => b.created - a.created);
      const sp = items.reduce((s, t) => s + (t.type === 'expense' ? t.amount : 0), 0);
      return `<div class="day-h"><span>${relDate(d)}</span><span class="num">${sp ? '−' + F(sp) : ''}</span></div>${items.map((t) => txRow(t)).join('')}`;
    }).join('');
  }

  /* ---------- HOME ---------- */
  function homeView() {
    const c = C.cycleOf(C.today(), view.offset);
    const tot = C.totals(c);
    const b = C.budgetSummary(c);
    const safe = view.offset === 0 ? C.safeToSpend(c) : null;
    const tr = trendChart(c);
    const name = S().settings.name;
    let hero;
    if (b.has) {
      const over = b.left < 0;
      const t = C.today();
      const pace = t >= c.start && t <= c.end ? (C.daysBetween(c.start, t) + 1) / c.days : 1;
      hero = `<div class="hero"><div class="k">${over ? 'Over budget by' : 'Left to spend'} · ${esc(c.label)}</div>
        <div class="v num">${F(Math.abs(b.left))}</div>
        <div class="s">of ${F(b.total)} budget · spent ${F(b.spent)}</div>
        <div class="bar"><i style="width:${Math.min(100, b.pct * 100)}%"></i></div>
        <div class="foot"><span>${Math.round(b.pct * 100)}% used</span><span>${Math.round(pace * 100)}% of month gone</span></div>
        ${safe ? `<div class="pill">✨ Safe to spend: <b class="num">${F(safe.perDay)}/day</b> for ${safe.daysLeft} day${safe.daysLeft === 1 ? '' : 's'}</div>` : ''}</div>`;
    } else {
      hero = `<div class="hero"><div class="k">Spent · ${esc(c.label)}</div><div class="v num">${F(tot.expense)}</div>
        <div class="s">${tot.income ? `Income ${F(tot.income)} · ${tot.net >= 0 ? 'saved' : 'overspent'} ${F(Math.abs(tot.net))}` : 'Add your income to see what you save'}</div>
        <button class="pill" data-act="setBudget" style="border:1px solid rgba(255,255,255,.25);color:#fff;cursor:pointer">🎯 Set a monthly budget →</button></div>`;
    }
    const recent = C.txIn(c).sort((a, b) => (a.date === b.date ? b.created - a.created : a.date < b.date ? 1 : -1)).slice(0, 6);
    const ups = C.upcoming(C.addDays(C.today(), 14));
    const overdue = S().bills.filter((x) => !x.paused && x.next && x.next < C.today() && !ups.some((u) => u.bill === x));
    const billCards = ups.slice(0, 8).map((u) => { const d = dueText(u.date); return `<div class="billc ${d.c}" data-bill="${u.bill.id}"><div class="ic">${u.bill.icon || C.cat(u.bill.categoryId).icon}</div><div class="n ell">${esc(u.bill.name)}</div><div class="a num">${F(u.bill.amount)}</div><div class="d">${d.t}</div></div>`; }).join('');
    const topCats = C.byCategory(c, 'expense').slice(0, 4);
    const accs = S().accounts.filter((a) => !a.archived);
    return `<div class="page">
      <div class="row hello"><div class="grow"><div class="t">${greet()}${name ? ',' : ''}</div><div class="n">${esc(name || 'Your money')}</div></div>
        <button class="ibtn" data-act="search" aria-label="Search">🔍</button><button class="ibtn" data-act="settings" aria-label="Settings">⚙️</button></div>
      <div class="month"><button data-act="prevM" aria-label="Previous month">‹</button><div class="lbl">${esc(c.label)}</div><button data-act="nextM" aria-label="Next month" ${view.offset >= 0 ? 'disabled style="opacity:.3"' : ''}>›</button></div>
      ${hero}
      <div class="stats">
        <div class="stat"><div class="k"><span class="dot" style="background:var(--good)"></span>Income</div><div class="v num">${F(tot.income, { short: tot.income >= 1e5 })}</div></div>
        <div class="stat"><div class="k"><span class="dot" style="background:var(--bad)"></span>Spent</div><div class="v num">${F(tot.expense, { short: tot.expense >= 1e5 })}</div></div>
        <div class="stat"><div class="k"><span class="dot" style="background:var(--acc)"></span>Saved</div><div class="v num ${tot.net < 0 ? 'bad' : ''}">${tot.income ? Math.round((tot.net / tot.income) * 100) + '%' : '—'}</div></div>
      </div>
      <div class="card"><div class="card-h"><h3>Spending trend</h3><span class="xs muted">— this month · - - last</span></div>${tr.svg}<div class="sm" style="margin-top:8px">${tr.note || '<span class="muted">Your daily spending builds up here.</span>'}</div></div>
      ${ups.length || overdue.length ? `<div class="section-t"><span>Upcoming bills</span><button class="link" data-go="plan:bills">See all</button></div>
        <div class="hscroll">${overdue.map((x) => { const d = dueText(x.next); return `<div class="billc over" data-bill="${x.id}"><div class="ic">${x.icon || C.cat(x.categoryId).icon}</div><div class="n ell">${esc(x.name)}</div><div class="a num">${F(x.amount)}</div><div class="d">${d.t}</div></div>`; }).join('')}${billCards}</div>` : ''}
      ${topCats.length ? `<div class="card"><div class="card-h"><h3>Where it went</h3><button class="link" data-go="insights">Insights</button></div>
        ${topCats.map((x) => { const bb = C.catBudget(x.id, c); const p = bb ? bb.pct : x.amount / (tot.expense || 1);
          return `<div class="bud" data-cat="${x.id}"><div class="top"><div class="ic" style="background:${tint(x.cat.color)}">${x.cat.icon}</div><div class="grow"><div class="b ell">${esc(x.cat.name)}</div><div class="xs muted">${bb ? `${F(Math.max(0, bb.left))} left of ${F(bb.limit)}` : Math.round((x.amount / (tot.expense || 1)) * 100) + '% of spending'}</div></div><div class="b num">${F(x.amount)}</div></div>
          <div class="track"><i style="width:${Math.min(100, p * 100)}%;background:${bb ? barColor(p) : x.cat.color}"></i></div></div>`; }).join('')}</div>` : ''}
      <div class="section-t"><span>Accounts · ${F(C.netWorth())}</span><button class="link" data-act="accounts">Manage</button></div>
      <div class="hscroll">${accs.map((a) => { const bal = C.accountBalance(a.id); return `<div class="accc" data-accid="${a.id}"><div class="row"><span style="font-size:20px">${a.icon}</span><span class="sm muted ell">${esc(a.name)}</span></div><div class="b num" style="font-size:18px;margin-top:6px;${bal < 0 ? 'color:var(--bad)' : ''}">${F(bal)}</div></div>`; }).join('')}
        <div class="accc" data-act="addAccount" style="display:grid;place-items:center;color:var(--muted);min-width:90px">＋<div class="xs">Add</div></div></div>
      <div class="section-t"><span>Recent</span><button class="link" data-go="activity">See all</button></div>
      ${recent.length ? `<div class="card tight">${recent.map((t) => txRow(t, true)).join('')}</div>` : `<div class="empty"><div class="e">🧾</div><p>No transactions in ${esc(c.label)} yet.<br>Tap <b>＋</b> to add your first one.</p></div>`}
    </div>`;
  }

  /* ---------- ACTIVITY ---------- */
  function activityList() {
    const c = C.cycleOf(C.today(), view.offset);
    let list = C.txIn(c);
    if (view.filter === 'expense' || view.filter === 'income' || view.filter === 'transfer') list = list.filter((t) => t.type === view.filter);
    else if (view.filter.startsWith('acc:')) { const id = view.filter.slice(4); list = list.filter((t) => t.accountId === id || t.toAccountId === id); }
    else if (view.filter.startsWith('cat:')) { const id = view.filter.slice(4); list = list.filter((t) => t.categoryId === id); }
    if (view.selDay) list = list.filter((t) => t.date === view.selDay);
    const q = view.q.trim().toLowerCase();
    if (q) list = S().txs.filter((t) => (t.note + ' ' + C.cat(t.categoryId).name + ' ' + C.acc(t.accountId).name + ' ' + t.amount + ' ' + (t.tags || []).join(' ')).toLowerCase().includes(q));
    return list;
  }
  function activityView() {
    const c = C.cycleOf(C.today(), view.offset);
    const list = activityList();
    const sum = list.reduce((s, t) => s + (t.type === 'expense' ? -t.amount : t.type === 'income' ? t.amount : 0), 0);
    const f = view.filter;
    const catF = f.startsWith('cat:') ? C.cat(f.slice(4)) : null;
    return `<div class="page">
      <div class="head"><h1>Activity</h1><button class="ibtn" data-act="toggleCal" aria-label="Calendar view">${view.actMode === 'cal' ? '☰' : '📅'}</button><button class="ibtn" data-act="export" aria-label="Export">⤓</button></div>
      <div class="search"><span>🔍</span><input id="q" placeholder="Search notes, categories, amounts" value="${esc(view.q)}" autocomplete="off"></div>
      ${view.q ? '' : `<div class="month"><button data-act="prevM">‹</button><div class="lbl">${esc(c.label)}</div><button data-act="nextM" ${view.offset >= 0 ? 'disabled style="opacity:.3"' : ''}>›</button></div>
      <div class="chips">${[['all', 'All'], ['expense', 'Spent'], ['income', 'Income'], ['transfer', 'Transfers']].map(([k, l]) => `<button class="chip ${f === k ? 'on' : ''}" data-f="${k}">${l}</button>`).join('')}
        ${catF ? `<button class="chip on" data-f="all">${catF.icon} ${esc(catF.name)} ✕</button>` : ''}
        ${S().accounts.filter((a) => !a.archived).map((a) => `<button class="chip ${f === 'acc:' + a.id ? 'on' : ''}" data-f="acc:${a.id}">${a.icon} ${esc(a.name)}</button>`).join('')}</div>`}
      ${view.actMode === 'cal' && !view.q ? calendar(c) : ''}
      <div class="row" style="padding:0 22px 4px"><span class="sm muted grow">${list.length} transaction${list.length === 1 ? '' : 's'}${view.selDay ? ' on ' + relDate(view.selDay) + ' · <button class="link" data-act="clearDay" style="padding:0">show all</button>' : ''}</span><span class="sm b num ${sum >= 0 ? 'good' : ''}">${sum >= 0 ? '+' : '−'}${F(Math.abs(sum))}</span></div>
      ${list.length ? `<div class="card tight">${grouped(list)}</div>` : `<div class="empty"><div class="e">🔎</div><p>Nothing here.</p></div>`}
    </div>`;
  }
  function calendar(c) {
    const daily = C.dailyTotals(c);
    const vals = Object.values(daily);
    const max = Math.max(1, ...vals);
    const startDow = (C.parse(c.start).getDay() + 6) % 7; // Monday first
    let h = '<div class="card"><div class="cal">' + ['M', 'T', 'W', 'T', 'F', 'S', 'S'].map((d) => `<div class="dow">${d}</div>`).join('');
    for (let i = 0; i < startDow; i++) h += '<div class="d empty"></div>';
    for (let i = 0; i < c.days; i++) {
      const d = C.addDays(c.start, i);
      const v = daily[d] || 0;
      const a = v ? 0.15 + 0.7 * (v / max) : 0;
      h += `<div class="d ${d === C.today() ? 'today' : ''} ${d === view.selDay ? 'sel' : ''}" data-day="${d}" style="${v ? `background:color-mix(in srgb, #ff5d73 ${Math.round(a * 100)}%, var(--s2))` : ''}">${C.parse(d).getDate()}${v ? `<span class="a">${esc(F(v, { short: true }).replace(/^[^\d]+/, ''))}</span>` : ''}</div>`;
    }
    return h + '</div><div class="xs muted" style="margin-top:10px">Darker = more spent. Tap a day to see it.</div></div>';
  }

  /* ---------- PLAN: budgets, bills, goals ---------- */
  function planView() {
    const p = view.plan;
    let body = '';
    if (p === 'budgets') body = budgetsView();
    else if (p === 'bills') body = billsView();
    else body = goalsView();
    return `<div class="page"><div class="head"><h1>Plan</h1></div>
      <div class="seg">${[['budgets', 'Budgets'], ['bills', 'Bills'], ['goals', 'Goals']].map(([k, l]) => `<button class="${p === k ? 'on' : ''}" data-plan="${k}">${l}</button>`).join('')}</div>${body}</div>`;
  }
  function budgetsView() {
    const c = C.cycleOf(C.today(), view.offset);
    const b = C.budgetSummary(c);
    const t = C.today();
    const pace = t >= c.start && t <= c.end ? (C.daysBetween(c.start, t) + 1) / c.days : 1;
    const unbudgeted = C.byCategory(c, 'expense').filter((x) => !S().budgets.cats[x.id] || !(S().budgets.cats[x.id].amount > 0));
    return `<div class="month"><button data-act="prevM">‹</button><div class="lbl">${esc(c.label)}</div><button data-act="nextM" ${view.offset >= 0 ? 'disabled style="opacity:.3"' : ''}>›</button></div>
      ${b.has ? `<div class="card" data-act="setBudget" style="cursor:pointer"><div class="row"><div class="grow"><div class="sm muted">Monthly budget</div><div class="num" style="font-size:28px;font-weight:800;letter-spacing:-.03em">${F(b.spent)} <span class="muted" style="font-size:16px;font-weight:600">/ ${F(b.total)}</span></div></div>${ring(b.pct, b.pct >= 1 ? 'var(--bad)' : b.pct / Math.max(pace, .01) > 1.15 ? 'var(--warn)' : 'var(--good)', Math.round(b.pct * 100) + '%', 64)}</div>
        <div class="track" style="height:10px"><i style="width:${Math.min(100, b.pct * 100)}%;background:${barColor(b.pct)}"></i><span class="pace" style="left:${pace * 100}%"></span></div>
        <div class="row xs muted" style="margin-top:8px"><span class="grow">${b.left >= 0 ? F(b.left) + ' left' : F(-b.left) + ' over'}${b.pct / Math.max(pace, .01) > 1.15 && b.pct < 1 ? ' · <span class="warn">spending faster than usual</span>' : ''}</span><span>│ = today</span></div></div>`
      : `<div class="card"><div class="empty" style="padding:10px"><div class="e">🎯</div><p><b>Give every rupee a job.</b><br>Set a monthly budget and limits for categories. We'll warn you before you overspend.</p>
        <div class="row" style="justify-content:center"><button class="btn pri" data-act="setBudget">Set budget</button><button class="btn ghost" data-act="suggest">✨ Suggest for me</button></div></div></div>`}
      ${b.per.length ? `<div class="section-t"><span>Category limits</span><button class="link" data-act="suggest">✨ Auto-fill</button></div><div class="card">
        ${b.per.map((x) => `<div class="bud" data-budcat="${x.id}" style="cursor:pointer"><div class="top"><div class="ic" style="background:${tint(x.cat.color)}">${x.cat.icon}</div>
          <div class="grow"><div class="row" style="gap:6px"><span class="b ell">${esc(x.cat.name)}</span>${x.rollover ? `<span class="chip-s" title="Rollover">↻ ${x.carry >= 0 ? '+' : ''}${esc(F(x.carry, { short: true }))}</span>` : ''}</div>
          <div class="xs muted">${x.left >= 0 ? `${F(x.left)} left` : `<span class="bad">${F(-x.left)} over</span>`} · ${pace < 1 && x.left > 0 ? F(Math.round(x.left / Math.max(1, Math.round(c.days * (1 - pace))))) + '/day' : ''}</div></div>
          <div class="right num" style="text-align:right"><div class="b">${F(x.spent)}</div><div class="xs muted">of ${F(x.limit)}</div></div></div>
          <div class="track"><i style="width:${Math.min(100, x.pct * 100)}%;background:${barColor(x.pct)}"></i><span class="pace" style="left:${pace * 100}%"></span></div></div>`).join('')}</div>` : ''}
      <div style="padding:0 14px 14px"><button class="btn ghost block" data-act="addCatBudget">＋ Add a category limit</button></div>
      ${unbudgeted.length ? `<div class="section-t"><span>Not budgeted</span></div><div class="card tight">${unbudgeted.map((x) => `<div class="tx" data-addbud="${x.id}">${icBox(x.cat.icon, x.cat.color)}<div class="grow"><div class="t">${esc(x.cat.name)}</div><div class="sub">Tap to set a limit</div></div><div class="amt num">${F(x.amount)}</div></div>`).join('')}</div>` : ''}`;
  }
  function billsView() {
    const bills = S().bills.slice().sort((a, b) => (a.paused - b.paused) || ((a.next || '9') < (b.next || '9') ? -1 : 1));
    const monthly = bills.filter((b) => !b.paused && b.kind !== 'income').reduce((s, b) => s + C.monthlyCost(b), 0);
    const subs = bills.filter((b) => !b.paused && b.categoryId === 'subscriptions').reduce((s, b) => s + C.monthlyCost(b), 0);
    return `<div class="tiles"><div class="tile"><div class="k">Bills per month</div><div class="v num">${F(monthly)}</div><div class="s muted">${F(monthly * 12, { short: true })} a year</div></div>
      <div class="tile"><div class="k">Subscriptions</div><div class="v num">${F(subs)}</div><div class="s muted">${bills.filter((b) => b.categoryId === 'subscriptions' && !b.paused).length} active</div></div></div>
      ${bills.length ? `<div class="card tight">${bills.map((b) => { const d = b.next ? dueText(b.next) : { t: '—', c: '' };
        return `<div class="tx" data-bill="${b.id}">${icBox(b.icon || C.cat(b.categoryId).icon, C.cat(b.categoryId).color)}<div class="grow"><div class="t ell">${esc(b.name)}${b.paused ? ' <span class="chip-s">paused</span>' : ''}</div>
          <div class="sub">${{ weekly: 'Weekly', monthly: 'Monthly', quarterly: 'Every 3 months', yearly: 'Yearly' }[b.freq]}${b.auto ? ' · auto-add' : ''} · <span class="${d.c === 'over' ? 'bad' : d.c === 'due' ? 'warn' : ''}">${b.paused ? 'paused' : d.t}</span></div></div>
          <div class="amt num">${F(b.amount)}${!b.paused && !b.auto && b.next && C.daysBetween(C.today(), b.next) <= 3 ? `<div><button class="btn small pri" data-pay="${b.id}" style="margin-top:4px">Paid</button></div>` : ''}</div></div>`; }).join('')}</div>`
      : `<div class="empty"><div class="e">🔁</div><p><b>Never miss a due date.</b><br>Add rent, EMIs, phone recharges and subscriptions. They show up before they're due and count against your safe-to-spend.</p></div>`}
      <div style="padding:0 14px 14px"><button class="btn pri block" data-act="addBill">＋ Add bill or subscription</button></div>`;
  }
  function goalsView() {
    const gs = S().goals;
    const total = gs.reduce((s, g) => s + C.goalInfo(g).saved, 0);
    return `${gs.length ? `<div class="card"><div class="sm muted">Saved towards goals</div><div class="num" style="font-size:28px;font-weight:800;letter-spacing:-.03em">${F(total)}</div></div>
      <div class="card">${gs.map((g) => { const i = C.goalInfo(g);
        return `<div class="goal" data-goal="${g.id}">${ring(i.pct, g.color, g.icon)}<div class="grow"><div class="b ell">${esc(g.name)}</div><div class="sm"><span class="num b">${F(i.saved)}</span> <span class="muted">of ${F(g.target)}</span></div>
          <div class="xs muted">${i.done ? '🎉 Goal reached!' : i.perMonth ? `Save ${F(i.perMonth)}/month to hit it by ${C.parse(g.deadline).toLocaleDateString('en-IN', { month: 'short', year: 'numeric' })}` : `${F(i.left)} to go`}</div></div>
          <button class="btn small" data-addgoal="${g.id}">＋ Add</button></div>`; }).join('')}</div>`
      : `<div class="empty"><div class="e">🏆</div><p><b>Save for what matters.</b><br>A trip, a new phone, an emergency fund. Track progress and see how much to save each month.</p></div>`}
      <div style="padding:0 14px 14px"><button class="btn pri block" data-act="addGoal">＋ New goal</button></div>`;
  }

  /* ---------- INSIGHTS ---------- */
  function insightsView() {
    const c = C.cycleOf(C.today(), view.insOffset);
    const prevC = C.cycleOf(c.start, -1);
    const tot = C.totals(c), prev = C.totals(prevC);
    const cats = C.byCategory(c, 'expense');
    const months = [];
    for (let i = -5; i <= 0; i++) { const mc = C.cycleOf(c.start, i); const t = C.totals(mc); months.push({ label: mc.shortLabel.split(' ')[0], income: t.income, expense: t.expense, cur: i === 0 }); }
    const list = C.txIn(c).filter((t) => t.type === 'expense');
    const biggest = list.slice().sort((a, b) => b.amount - a.amount)[0];
    const t = C.today();
    const daysSoFar = t > c.end ? c.days : t < c.start ? 0 : C.daysBetween(c.start, t) + 1;
    const avg = daysSoFar ? tot.expense / daysSoFar : 0;
    const dow = [0, 0, 0, 0, 0, 0, 0], dowN = [0, 0, 0, 0, 0, 0, 0];
    for (let i = 0; i < daysSoFar; i++) { const d = C.addDays(c.start, i); const w = (C.parse(d).getDay() + 6) % 7; dowN[w]++; }
    list.forEach((x) => (dow[(C.parse(x.date).getDay() + 6) % 7] += x.amount));
    const dowAvg = dow.map((v, i) => (dowN[i] ? v / dowN[i] : 0));
    const maxDow = Math.max(1, ...dowAvg);
    const peak = dowAvg.indexOf(Math.max(...dowAvg));
    const payees = {};
    list.forEach((x) => { if (x.note) { const k = x.note.trim(); payees[k] = payees[k] || { n: 0, a: 0, cat: x.categoryId }; payees[k].n++; payees[k].a += x.amount; } });
    const topPayees = Object.keys(payees).map((k) => Object.assign({ k }, payees[k])).sort((a, b) => b.a - a.a).slice(0, 5);
    const diff = prev.expense ? (tot.expense - prev.expense) / prev.expense : null;
    const savRate = tot.income ? tot.net / tot.income : null;
    const prevCats = {};
    C.byCategory(prevC, 'expense').forEach((x) => (prevCats[x.id] = x.amount));
    const movers = cats.map((x) => ({ x, d: x.amount - (prevCats[x.id] || 0) })).filter((m) => Math.abs(m.d) > 0).sort((a, b) => Math.abs(b.d) - Math.abs(a.d)).slice(0, 3);
    let story = [];
    if (diff != null) story.push(`You spent <b>${F(tot.expense)}</b>, ${diff > 0 ? `<span class="bad">${Math.round(diff * 100)}% more</span>` : `<span class="good">${Math.round(-diff * 100)}% less</span>`} than ${esc(prevC.shortLabel)}.`);
    if (savRate != null) story.push(`You kept <b>${Math.round(savRate * 100)}%</b> of your income${savRate >= 0.2 ? ' 👏' : ''}.`);
    if (cats[0]) story.push(`<b>${esc(cats[0].cat.name)}</b> was your biggest category (${Math.round((cats[0].amount / (tot.expense || 1)) * 100)}%).`);
    if (daysSoFar >= 7 && dowAvg[peak] > 0) story.push(`You spend most on <b>${['Mondays', 'Tuesdays', 'Wednesdays', 'Thursdays', 'Fridays', 'Saturdays', 'Sundays'][peak]}</b>.`);
    return `<div class="page"><div class="head"><h1>Insights</h1></div>
      <div class="month"><button data-act="prevI">‹</button><div class="lbl">${esc(c.label)}</div><button data-act="nextI" ${view.insOffset >= 0 ? 'disabled style="opacity:.3"' : ''}>›</button></div>
      ${story.length ? `<div class="card" style="background:linear-gradient(135deg, color-mix(in srgb, #7b5cff 16%, var(--s1)), var(--s1))"><div class="card-h"><h3>✨ Month in review</h3></div><div style="line-height:1.7">${story.join(' ')}</div></div>` : ''}
      <div class="tiles">
        <div class="tile"><div class="k">Daily average</div><div class="v num">${F(Math.round(avg))}</div><div class="s muted">over ${daysSoFar} days</div></div>
        <div class="tile"><div class="k">Savings rate</div><div class="v num ${savRate != null && savRate < 0 ? 'bad' : ''}">${savRate == null ? '—' : Math.round(savRate * 100) + '%'}</div><div class="s muted">${F(tot.net)} kept</div></div>
        <div class="tile"><div class="k">Transactions</div><div class="v num">${C.txIn(c).length}</div><div class="s muted">${list.length} expenses</div></div>
        <div class="tile" ${biggest ? `data-tx="${biggest.id}" style="cursor:pointer"` : ''}><div class="k">Biggest expense</div><div class="v num">${biggest ? F(biggest.amount) : '—'}</div><div class="s muted ell">${biggest ? esc(biggest.note || C.cat(biggest.categoryId).name) : ''}</div></div>
      </div>
      ${cats.length ? `<div class="card"><div class="card-h"><h3>By category</h3></div><div class="donut-wrap">${donut(cats.slice(0, 8), tot.expense, ['Spent', F(tot.expense, { short: true })])}
        <div class="legend grow">${cats.slice(0, 6).map((x) => `<div class="li" data-catf="${x.id}" style="cursor:pointer"><span class="dot" style="background:${x.cat.color};width:10px;height:10px"></span><span class="grow ell">${esc(x.cat.name)}</span><b class="num">${Math.round((x.amount / (tot.expense || 1)) * 100)}%</b></div>`).join('')}</div></div>
        <div style="margin-top:14px">${cats.map((x) => `<div class="bud" data-catf="${x.id}" style="cursor:pointer;padding:8px 0"><div class="top"><span style="font-size:18px">${x.cat.icon}</span><span class="grow ell sm b">${esc(x.cat.name)}</span><span class="num sm b">${F(x.amount)}</span>${prevCats[x.id] != null ? `<span class="xs ${x.amount > prevCats[x.id] ? 'bad' : 'good'}" style="width:46px;text-align:right">${x.amount > prevCats[x.id] ? '▲' : '▼'}${Math.abs(Math.round(((x.amount - prevCats[x.id]) / (prevCats[x.id] || 1)) * 100))}%</span>` : '<span class="xs muted" style="width:46px;text-align:right">new</span>'}</div>
          <div class="track" style="height:6px;margin-top:6px"><i style="width:${(x.amount / cats[0].amount) * 100}%;background:${x.cat.color}"></i></div></div>`).join('')}</div></div>` : '<div class="empty"><div class="e">📊</div><p>Add some expenses to see insights.</p></div>'}
      <div class="card"><div class="card-h"><h3>Income vs spending</h3><span class="xs"><span class="dot" style="background:#3ecf8e"></span> in &nbsp;<span class="dot" style="background:#ff5d73"></span> out</span></div>${barsChart(months)}</div>
      ${movers.length ? `<div class="card"><div class="card-h"><h3>Biggest changes vs ${esc(prevC.shortLabel)}</h3></div>${movers.map((m) => `<div class="row" style="padding:7px 0"><span style="font-size:18px">${m.x.cat.icon}</span><span class="grow">${esc(m.x.cat.name)}</span><b class="num ${m.d > 0 ? 'bad' : 'good'}">${m.d > 0 ? '+' : '−'}${F(Math.abs(m.d))}</b></div>`).join('')}</div>` : ''}
      ${daysSoFar >= 7 ? `<div class="card"><div class="card-h"><h3>Average by weekday</h3></div><div class="row" style="align-items:flex-end;height:110px;gap:8px">${dowAvg.map((v, i) => `<div class="col grow" style="align-items:center;gap:6px;height:100%;justify-content:flex-end"><div style="width:100%;max-width:30px;border-radius:8px;background:${i === peak ? 'var(--grad)' : 'var(--s3)'};height:${Math.max(4, (v / maxDow) * 80)}px"></div><span class="xs muted">${'MTWTFSS'[i]}</span></div>`).join('')}</div></div>` : ''}
      ${topPayees.length ? `<div class="card tight"><div class="card-h" style="padding:12px 18px 0"><h3>Top places</h3></div>${topPayees.map((p) => `<div class="tx">${icBox(C.cat(p.cat).icon, C.cat(p.cat).color)}<div class="grow"><div class="t ell">${esc(p.k)}</div><div class="sub">${p.n} time${p.n === 1 ? '' : 's'}</div></div><div class="amt num">${F(p.a)}</div></div>`).join('')}</div>` : ''}
    </div>`;
  }

  /* ---------- SETTINGS ---------- */
  function settingsView() {
    const s = S().settings;
    const row = (act, ic, t, sub, right) => `<div class="setrow" data-act="${act}"><div class="ic">${ic}</div><div class="grow"><div class="b">${t}</div>${sub ? `<div class="xs muted">${sub}</div>` : ''}</div>${right || '<span class="muted">›</span>'}</div>`;
    return `<div class="page"><div class="head"><button class="ibtn" data-go="home" aria-label="Back">←</button><h1>Settings</h1></div>
      <div class="section-t"><span>You</span></div><div class="card tight">
        ${row('editName', '🙂', 'Your name', esc(s.name || 'Not set'))}
        ${row('currency', '💱', 'Currency', esc(s.currency))}
        ${row('startDay', '📅', 'Month starts on', s.startDay === 1 ? '1st (calendar month)' : `Day ${s.startDay} — e.g. your salary day`)}
      </div>
      <div class="section-t"><span>Organise</span></div><div class="card tight">
        ${row('accounts', '🏦', 'Accounts', `${S().accounts.length} accounts · ${F(C.netWorth())} total`)}
        ${row('categories', '🏷️', 'Categories', `${S().categories.filter((c) => !c.hidden).length} active`)}
      </div>
      <div class="section-t"><span>App</span></div><div class="card tight">
        ${row('theme', s.theme === 'light' ? '☀️' : '🌙', 'Theme', s.theme === 'light' ? 'Light' : s.theme === 'auto' ? 'Match phone' : 'Dark')}
        ${row('pin', '🔒', 'App lock', s.pinHash ? 'PIN is on' : 'Off — protect with a 4-digit PIN')}
        ${row('haptics', '📳', 'Vibration on tap', '', `<button class="toggle ${s.haptics ? 'on' : ''}" data-act="haptics" aria-label="Vibration"></button>`)}
      </div>
      <div class="section-t"><span>Your data (stays on this phone)</span></div><div class="card tight">
        ${row('backup', '💾', 'Download backup', 'Save a file you can restore on any phone')}
        ${row('restore', '♻️', 'Restore backup', 'Replace everything with a backup file')}
        ${row('importCsv', '📥', 'Import bank statement (CSV)', 'From your bank or another app')}
        ${row('export', '📤', 'Export transactions (CSV)', 'Opens in Excel / Google Sheets')}
        ${row('demo', '🧪', 'Load demo data', 'Try the app with sample data')}
        ${row('wipe', '🗑️', '<span class="bad">Erase everything</span>', '')}
      </div>
      <input type="file" id="fileIn" class="hidden">
      <p class="xs muted" style="text-align:center;padding:6px 24px 20px">Hisaab · private budget tracker · no account, no ads, no tracking.<br>Everything is stored only in this browser. Clearing browser data deletes it, so download a backup now and then.</p>
    </div>`;
  }

  /* ---------- render ---------- */
  function render() {
    const app = $('#app');
    const html = view.tab === 'home' ? homeView() : view.tab === 'activity' ? activityView() : view.tab === 'plan' ? planView() : view.tab === 'insights' ? insightsView() : settingsView();
    app.innerHTML = html;
    document.querySelectorAll('.nav a').forEach((a) => a.classList.toggle('on', a.dataset.tab === view.tab));
    const q = $('#q');
    if (q) q.oninput = () => { view.q = q.value; const pos = q.selectionStart; render(); const n = $('#q'); n.focus(); n.setSelectionRange(pos, pos); };
  }
  function go(tab) {
    if (tab.includes(':')) { const [t, sub] = tab.split(':'); view.tab = t; view.plan = sub; }
    else view.tab = tab;
    view.selDay = null;
    if (tab !== 'activity') view.q = '';
    render();
    window.scrollTo({ top: 0 });
  }
  function applyTheme() {
    let t = S().settings.theme || 'dark';
    if (t === 'auto') t = matchMedia('(prefers-color-scheme: light)').matches ? 'light' : 'dark';
    document.documentElement.setAttribute('data-theme', t);
    const m = $('meta[name=theme-color]');
    if (m) m.content = t === 'light' ? '#f3f4f8' : '#0a0c11';
  }

  window.UI = { view, render, go, toast, sheet, closeSheet, confirmBox, esc, relDate, dueText, tint, icBox, ring, haptic, applyTheme, txRow, ICON, $ };
})();
