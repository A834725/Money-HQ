# Money HQ 4

Money HQ is an installable, local-first EUR finance app. The static site works offline after setup. Records stay in this browser on this device. There are no bank connections, cross-device sync or analytics.

## Start here

If you already use Money HQ, export a JSON backup from Settings before upgrading. Keep the same installation and site address. V4 reads your existing balances and history automatically. After the update, look for **Money HQ 4.0** in Settings. You can compare the balances to the old version before recording anything new.

For a new ledger, tap **Safe to spend** or use **Home → Edit balances** to enter Bank of Ireland savings, Revolut spending, the future expenses vault, Trading 212 and any outstanding debt. If entering past activity, add that history first and then reconcile to your current balances. The preview lists each correction before you save.

## Record money once

- **Payday** splits a wage across the four accounts and previews the exact amounts. Save your usual percentages or named presets. Optionally select a goal, reserve part of its account share and enter a next payday. The preview shows what would be available after the split. Only **Record pay cheque** posts the income. Make any real transfers in your bank apps. Transfers already reflected in a recorded split should be left out of Activity.
- **Home → Expense** shows the balance after a purchase. Repeat a recent everyday expense to fill in the form, check the date and amount, then save. Linked purchases and fuel stay separate.
- **One-off** records gifts, net winnings, refunds, reimbursements and other income directly in the receiving bank. For a mixed deposit, choose **Split by source or account** and enter each part once. Check the combined total before saving. Each part can be edited in Activity. These amounts appear separately from wages and leave your payday percentages unchanged. Reimbursements count towards net flow and stay outside income totals.
- **Keep for fuel** reserves part of an incoming amount inside its existing bank balance. It leaves net worth unchanged and reduces the money available for other uses. **Log fuel** records one expense and uses the reserve in the paying account first. Unused reserves carry forward. The optional monthly Fuel limit resets each month. After three different fill dates, Fuel shows an estimate based on your recent fill-ups.
- **Transfer** changes both bank balances together and leaves income, spending and net worth unchanged. When moving reserved fuel money, tick **Move reserved fuel money first**. The app carries up to the amount still reserved in the original bank.
- **Activity** lets you search, filter and backdate entries. Swipe left or tap Edit. Changing or deleting an entry reverses its previous effect and recalculates fuel reservations in date order. Same-day entries use the order in which you recorded them. **Change history** can undo up to ten changes, latest first. History survives reloads when browser space allows and resets on restore or erase.
- **Activity → Check entries** flags possible duplicates by date, type, account and amount. It can suggest labels for reimbursements, gifts and betting activity. Review the notes, then tick only the suggestions you recognise. Confirming multiple genuine entries keeps them all. Edit individual transactions separately to change amounts or remove a duplicate.

## Home and planning

**Home** starts with Revolut spending room, the daily amount, quick actions and a seven-day spending summary. Tap a total to inspect it. Scroll for goals, net worth and account balances. Drag the chart or use the labelled slider. Choose **Customise overview** to hide individual sections. The eye button masks amounts, notes and charts on the dashboard and reports. Edit forms and exports can still expose financial details. Settings includes appearance, backups, category management and optional additional bank accounts, assets or liabilities. Only the original four accounts participate in payday splits.

**Safe to spend** starts with Revolut. It protects your minimum balance, fuel, event budgets and the part of upcoming bills that unreserved vault funds cannot cover. It covers the past 30 days of overdue bills through your next payday, inclusive. With no valid payday it uses seven days including today. It assumes zero new income. The fuel calculation protects money earmarked in Revolut plus the portion of the remaining monthly limit that existing reserves cannot cover, including a proportional allowance for later months. The estimate depends on what you have entered. **Test a purchase** previews an expense without posting it.

**Plan → Goals** reserves money already held at BOI or in the vault. Contributions leave balances and net worth unchanged. Available funds exclude prior reservations and fuel. Set a priority, icon and optional deadline to see the required weekly and monthly amounts. An estimated finish uses contributions on at least two distinct dates. A shortfall appears if the underlying balance drops below reservations.

**Spend from goal** records a purchase paid directly from the goal account. For a trip, paying for a booking reduces the amount still reserved and preserves your progress towards funding the trip. For an emergency fund, using money reopens that part of the target. Deleting a linked purchase returns the money to the reserve. Removing a goal keeps its purchases in Activity.

**Plan → Events** sets a separate Revolut limit for a day or date range. The unused amount is protected while the event overlaps the spending plan. Tag purchases from the event or expense form. The remaining reserve falls as you spend, and any unused amount is released after the event. Fuel, bills and goal purchases have their own treatment.

**Plan → Payday → Suggest allocation** previews an editable split. It covers the Revolut buffer, events and fuel, then existing reservations and unpaid bills over the next 30 days or through payday if later. Available funds offset needs once. Goals follow in priority order. Any remaining money brings the split towards your saved percentages. You can record one goal contribution with the pay. Other money stays available until you reserve it.

Pay history groups wages received on the same day. It uses the median pay and, after three paydays, the median gap over up to eight recent paydays. Dated goals can show a target per pay. When the gap is unknown, suggestions use a monthly target. A manually entered payday takes priority. Estimates never post income.

**What if?** lets you try different pay amounts, numbers of paydays, weekly spending, a purchase and an optional goal. It uses the saved split and the end date you choose. This preview leaves balances and history untouched. The result assumes all modelled pay arrives in time. Check the timing of individual bills in Calendar.

**Plan → Forecasts** separates the current portfolio value from recorded investment flows. For gain or loss calculations, set the opening net investment capital missing from Activity. Use **Portfolio income or fee** for dividends or fees. Annual return scenarios of 2%, 5% and 8% are hypothetical. Assumptions are editable and included in backups. Projections carry a negative opening portfolio as a fixed liability and exclude inflation, taxes, fees and interest on cash or debt.

## Insights and statements

- **Spending** compares calendar months and shows category budgets, trends, fuel and recurring bills. The general daily allowance excludes fuel. Use **Log payment** to record a bill expense and mark the date paid together. If the purchase already exists, link a matching expense of the same amount within seven days or mark the date paid separately. Removing a linked expense reopens its bill.
- **Review** compares seven or 30 days with the previous period. Tap a day or category to see those expenses. The optional **Plan check** summarises saving frequency, emergency savings, budgets, goal pace and upcoming bills. Its score needs 30 days of history, three paydays and at least three measures. Details shows the calculation and missing inputs.
- **Calendar** combines transactions, scheduled bills, event dates, goal deadlines and expected payday. Tap a date to review the entries or add a past expense.
- **Reports** breaks down income sources, largest purchases, fuel, progress and net worth. Choose a month to see that year's spending. **Money HQ Wrapped** presents five cards for the selected month or year, using only the recorded history. **Print / PDF** uses the device print dialogue. Printing from the app requires visible balances.
- **Activity → Import CSV** previews up to 500 rows in a comma-delimited EUR statement under 2 MB. Include Date, Description and a signed Amount, with expenses negative. Use DD/MM/YYYY or YYYY-MM-DD. Supported status, currency and fee columns are checked. Review invalid rows manually. Each valid row starts skipped. Select an expense category or one-off source to include a row. Check possible duplicates by date, amount and bank. Leave previously recorded entries, internal transfers and wages skipped. Importing updates balances.

New records use Europe/Dublin dates. Legacy timestamps retain their UTC calendar day. Monthly comparisons use equivalent elapsed periods. Net saved is the net flow into BOI and the vault. Invested is the external flow into Trading 212. Balance corrections affect net worth and stay outside income and spending. Historical values use current balances and recorded entries, so missing adjustments or price changes can affect the chart.

## Install on iPhone

1. Open the HTTPS deployment in Safari.
2. Tap **Share**, then **Add to Home Screen**.
3. Enable **Open as Web App** if it appears, then tap **Add**.

Open the app online once and let the service worker cache the application before relying on offline access. If an existing installation continues to display the previous version, close its open tabs and Home Screen windows, then open it online again. Pending service worker releases activate after the previous release’s tabs and windows close, keeping each session on a consistent set of assets.

## Backups and migration

The storage key stays `moneyHQ.v1`. V4 uses data format 6. The first upgrade from V3 saves the untouched format 5 JSON at `moneyHQ.v1.before-v4`, available in Settings under **Export pre-V4 copy**. Existing balances, ledger entries, categories, goals, settings and saved forecasts carry forward. Event budgets start empty. No accounts or transactions are created by the upgrade.

Upgrades from formats 2–4 keep the original JSON at `moneyHQ.v1.before-v3` and add the Fuel category if missing.

Original v1 euro records convert to integer cents. That migration keeps a copy at `moneyHQ.v1.before-v2` and preserves legacy rounding differences. Income totals reflect the amounts actually booked. Invalid legacy percentages fall back to valid defaults for new paydays. Early history may have gaps because v1 kept no record of manual balance changes.

Use **Settings → Export backup** before changing devices, updating or clearing browser data. Settings shows when an export was last started. Keep the downloaded file private and check that it saved successfully. **Restore backup** accepts current and older Money HQ JSON, validates before confirmation and keeps a pre-restore copy on this device. If a recovery copy cannot be written, existing records are preserved. Plain JSON, CSV and printed reports contain unencrypted financial details. Use CSV for spreadsheets and JSON to restore. Clearing browser data also removes the local recovery copies.

**Settings → Encrypted backup** creates a password-protected JSON file using Web Crypto. Choose a unique passphrase of at least 12 characters, keep it safe and select **Save file**. Money HQ cannot recover a lost passphrase. Use **Restore backup** to unlock the file and review the transaction and goal counts before replacing anything. Encryption applies only to the exported file. On-device records, local undo and recovery copies remain in browser storage. Save backups away from the public site and repository.

## Development and publishing

Serve the repository as static files. No build step, backend or runtime dependencies are required.

```sh
python3 -m http.server 3000
npm test
```

For browser checks, make Playwright and its browser binaries available to Node.

```sh
node test/browser.cjs
MONEY_HQ_BROWSER=webkit node test/browser.cjs
```

The smoke test starts a temporary server on a GitHub Pages-style subdirectory and cuts its connection to verify offline reloads. Set `MONEY_HQ_URL` to test a different URL with a trailing slash. Set `MONEY_HQ_CHROMIUM_PATH` to use an installed Chromium binary. The tests use fresh browser contexts and synthetic data. They exercise linked pay, goals, bills, events, review, undo after reload, password-protected export and restore, and phone and desktop layouts.

For GitHub Pages, publish from the root of `main` after review. The shell uses relative paths and scopes its service worker to the published directory. After editing app shell files, run `npm run shell` and commit the regenerated service worker. It verifies the complete release against generated asset hashes before activation. `npm test` checks that the worker is in sync. Open the deployment online, verify that the latest worker controls it, and reload offline.
