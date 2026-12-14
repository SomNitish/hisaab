# Hisaab 💸

A private budget and expense tracker that runs in your phone's browser and installs like an app.
**No sign-up, no server, no bank login, no ads.** All data stays on the device (browser storage) and it works offline.

## Features

**Fast entry**
- Big custom keypad with sums (`120+80`), Expense / Income / Transfer
- Categories sorted by what you use most, auto-picked from the note ("Swiggy" → Food) and it learns your choices
- Note autocomplete that also fills your usual amount, `#tags` in the note, Today / Yesterday / any date
- **Paste a bank / UPI SMS** (📋 button, or long-press ＋): reads amount, merchant, date and account type
- Undo after every add or delete

**Budgets**
- Monthly budget with **safe-to-spend per day** (leftover minus upcoming bills, spread over days left)
- Category limits with **rollover** of unspent money, colour warnings and a "today" pace marker
- ✨ Auto-fill limits from your last 3 months, alert when a category hits 85% / goes over
- **Month can start on any day** (e.g. salary on the 25th)

**Bills, subscriptions & goals**
- Bills with weekly / monthly / quarterly / yearly repeats, due-soon cards on Home, one-tap **Paid**, optional auto-add
- Monthly cost of all bills and subscriptions
- Savings goals with progress rings, "save X/month to hit it by…", history, and confetti 🎉

**Insights**
- Spending trend vs last month, month-in-review summary, savings rate, daily average
- Donut by category with change vs last month, 6-month income vs spending, weekday pattern, top places
- Calendar heat-map of daily spending; search and filters by type, account and category

**Accounts & data**
- Cash, bank/UPI, credit card and wallet accounts with live balances; transfers between them
- Custom categories (emoji + colour), hide unused ones
- Import a bank statement CSV, export CSV, backup / restore JSON, demo data
- 4-digit **PIN lock** (asks again after 1 minute in the background), dark / light / auto theme, vibration feedback

## Put it on GitHub Pages
1. Create a new public repo (e.g. `hisaab`) and upload everything in this folder (keep `css/` and `js/`).
2. Settings → Pages → Deploy from a branch → `main` / root → Save.
3. Open `https://<your-username>.github.io/hisaab/` on your phone → browser menu → **Add to Home screen**.

After changing files later, bump `VERSION` in `sw.js` so phones load the new version.

## Your data
Everything is stored only in the browser on that phone. Clearing browser/site data erases it, so use
**Settings → Download backup** now and then. A backup file can be restored on any phone.
