# Money HQ 3

Money HQ is an installable, local-first EUR finance app. The static site works offline after setup. Records stay in this browser on this device. There are no bank connections, cross-device sync or analytics.

## Start here

If you already use Money HQ, export a JSON backup from Settings before upgrading. Keep the same installation and site address. V3 reads your existing balances and history automatically.

For a new ledger, use **Home → Edit balances** to enter Bank of Ireland savings, Revolut spending, the future expenses vault, Trading 212 and any outstanding debt. If entering past activity, add that history first and then reconcile to your current balances. The preview lists each correction before you save.

## Record money once

- **Payday** splits a wage across the four accounts and previews the exact amounts. Save your usual percentages or named presets. Only **Record pay cheque** posts the income. Make any real transfers in your bank apps. Transfers already reflected in a recorded split should be left out of Activity.
- **One-off** records gifts, net winnings, refunds and other income directly in the receiving bank. For a mixed deposit, choose **Split by source or account** and enter each part once. Check the combined total before saving. Each part can be edited in Activity. These amounts appear separately from wages and leave your payday percentages unchanged.
- **Keep for fuel** reserves part of an incoming amount inside its existing bank balance. It leaves net worth unchanged and reduces the money available for other uses. **Log fuel** records one expense and uses the reserve in the paying account first. Unused reserves carry forward. The optional monthly Fuel limit resets each month.
- **Transfer** changes both bank balances together and leaves income, spending and net worth unchanged. When moving reserved fuel money, tick **Move reserved fuel money first**. The app carries up to the amount still reserved in the original bank.
- **Activity** lets you search, filter and backdate entries. Swipe left or tap Edit. Changing or deleting an entry reverses its previous effect and recalculates fuel reservations in date order. Same-day entries use the order in which you recorded them. **Change history** can undo the last ten changes in this window, latest first. Reloading, erasing or restoring clears this history.

## Home and planning

**Home** shows net worth, spending room, fuel, goals and recent activity. Drag the chart or use the labelled slider. Choose **Customise overview** to hide individual sections. The eye button masks amounts, notes and charts on the dashboard and reports. Edit forms and exports can still expose financial details. Settings includes appearance, backups, category management and optional additional bank accounts, assets or liabilities. Only the original four accounts participate in payday splits.

**Safe to spend** starts with Revolut. It protects your minimum balance, fuel and unpaid bills remaining after unreserved vault funds. It covers the past 30 days of overdue bills through your next payday, inclusive. With no valid payday it uses seven days including today. It assumes zero new income. The fuel calculation protects money earmarked in Revolut plus the portion of the remaining monthly limit that existing reserves cannot cover, including a proportional allowance for later months. The estimate depends on what you have entered. **Test a purchase** previews an expense without posting it.

**Plan → Goals** reserves money already held at BOI or in the vault. Contributions leave balances and net worth unchanged. Available funds exclude prior reservations and fuel. Set a priority, icon and optional deadline to see the required weekly and monthly amounts. An estimated finish uses contributions on at least two distinct dates. A shortfall appears if the underlying balance drops below reservations.

**Plan → Payday → Suggest allocation** previews an editable split. It considers fuel and the Revolut buffer, unpaid bills over the next 30 days or through payday if later, recent overdue payments and existing reservation shortfalls. Available savings offset these needs once. Goals follow in priority order, using monthly amounts for dated goals and the gap for undated emergency funds. The remaining pay covers up to the usual investment share and goes to Revolut. Reserve contributions separately under Goals after you record pay.

**Plan → Forecasts** separates the current portfolio value from recorded investment flows. For gain or loss calculations, set the opening net investment capital missing from Activity. Use **Portfolio income or fee** for dividends or fees. Annual return scenarios of 2%, 5% and 8% are hypothetical. Assumptions are editable and included in backups. Projections carry a negative opening portfolio as a fixed liability and exclude inflation, taxes, fees and interest on cash or debt.

## Insights and statements

- **Spending** compares calendar months and shows category budgets, trends, fuel and recurring bills. The general daily allowance excludes fuel. Use **Payments** to mark a due date as paid and enter the actual expense once in Activity.
- **Calendar** combines transactions, scheduled bills, goal deadlines and expected payday. Tap a date to review the entries or add a past expense.
- **Reports** breaks down income sources, largest purchases, fuel, progress and net worth. Choose a month to see that year's spending. **Print / PDF** uses the device print dialogue. Printing from the app requires visible balances.
- **Activity → Import CSV** previews up to 500 rows in a comma-delimited EUR statement under 2 MB. Include Date, Description and a signed Amount, with expenses negative. Use DD/MM/YYYY or YYYY-MM-DD. Supported status, currency and fee columns are checked. Review invalid rows manually. Each valid row starts skipped. Select an expense category or one-off source to include a row. Check possible duplicates by date, amount and bank. Leave previously recorded entries, internal transfers and wages skipped. Importing updates balances.

New records use Europe/Dublin dates. Legacy timestamps retain their UTC calendar day. Monthly comparisons use equivalent elapsed periods. Net saved is the net flow into BOI and the vault. Invested is the external flow into Trading 212. Balance corrections affect net worth and stay outside income and spending. Historical values use current balances and recorded entries, so missing adjustments or price changes can affect the chart.

## Install on iPhone

1. Open the HTTPS deployment in Safari.
2. Tap **Share**, then **Add to Home Screen**.
3. Enable **Open as Web App** if it appears, then tap **Add**.

Open the app online once and let the service worker cache the application before relying on offline access. If an existing installation continues to display the previous version, close its open tabs and Home Screen windows, then open it online again. Pending service worker releases activate after the previous release’s tabs and windows close, keeping each session on a consistent set of assets.

## Backups and migration

The storage key stays `moneyHQ.v1`. V3 uses data format 5. The first upgrade from formats 2–4 saves the untouched prior JSON at `moneyHQ.v1.before-v3`, available under **Export pre-V3 copy**. Existing balances, ledger entries, categories, goals and saved forecasts carry forward. New preferences start with a zero buffer and no assumed payday. Upgrading adds the Fuel category if missing and leaves other categories intact.

Original v1 euro records convert to integer cents. That migration keeps a copy at `moneyHQ.v1.before-v2` and preserves legacy rounding differences. Income totals reflect the amounts actually booked. Invalid legacy percentages fall back to valid defaults for new paydays. Early history may have gaps because v1 kept no record of manual balance changes.

Use **Settings → Export backup** before changing devices, updating or clearing browser data. Settings shows when an export was last started. Keep the downloaded file private and check that it saved successfully. **Restore backup** accepts current and older Money HQ JSON, validates before confirmation and keeps a pre-restore copy on this device. If a recovery copy cannot be written, existing records are preserved. Exported JSON, CSV and printed reports contain unencrypted financial details. Use CSV for spreadsheets and JSON to restore. Clearing browser data also removes the local recovery copies.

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

The smoke test starts a temporary server on a GitHub Pages-style subdirectory and cuts its connection to verify offline reloads. Set `MONEY_HQ_URL` to test a different URL with a trailing slash. Set `MONEY_HQ_CHROMIUM_PATH` to use an installed Chromium binary. The test creates a fresh browser context with synthetic data.

For GitHub Pages, publish from the root of `main` after review. The shell uses relative paths and scopes its service worker to the published directory. After editing app shell files, run `npm run shell` and commit the regenerated service worker. It verifies the complete release against generated asset hashes before activation. `npm test` checks that the worker is in sync. Open the deployment online, verify that the latest worker controls it, and reload offline.
