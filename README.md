# Money HQ

Money HQ is a local-first personal finance PWA for EUR accounts. It runs from a static HTTPS site and stores records in the browser on the current device.

## Get started

On the Overview tab, use **Edit balances** to enter current values for Bank of Ireland savings, Revolut spending, the future expenses vault, Trading 212 and outstanding debt. Use Activity to record income, expenses and transfers. If working back from known balances, enter your activity first and then reconcile the resulting balances to your current statements.

- **Overview** shows net worth, account balances, month-on-month totals, recent activity and goal summaries. Tap or drag the chart to inspect a point, or use its labelled slider. The eye button masks calculated amounts, hides charts and temporarily hides the inline payday and projection forms. Editing dialogues and exported files display the underlying amounts.
- **Activity** supports backdated entries, transfers and custom expense categories. A transfer changes both accounts and leaves total net worth, income and spending unaffected. Editing and deleting an entry reverses its original effect first. Balance corrections can also be edited or deleted from Activity. Use **Settings → Manage categories** to create or rename a category. Renames update past transactions and budgets. Categories become removable after their transactions and budgets use other categories.
- **Spending** compares calendar months and tracks categories, budgets, daily and seven-day allowances, and weekly, monthly or annual bills. Tap a month in the six-month trend to see its category breakdown. The bill summary shows unpaid occurrences due over the next 30 days and overdue in the past 30 days. Open **Payments** to mark or unmark a scheduled occurrence. Record the actual expense once in Activity.
- **Goals** reserves cash held in a selected savings account. Reservations are excluded from the available cash for other goals and leave balances and net worth unchanged. If an account falls below its reservations after spending or an adjustment, the app shows the shortfall.
- **Payday** records one income event split across the four accounts. Save percentages or named presets, or request a suggestion based on unpaid bills in the spending summary, uncovered goal reservations and monthly funding needs for dated goals. Available vault cash covers bills first. Remaining unreserved cash offsets goal funding needs in the same account. **Save percentages** changes your defaults for future paydays. All allocations are local records. Make any real transfers in your banking apps.
- **Plan** separates portfolio value from recorded investment flows. To calculate a gain or loss, provide the opening net investment capital missing from Activity. Choose **Portfolio income or fee** when recording Trading 212 dividends or fees so they count towards portfolio performance without appearing as invested capital. **Update projection** saves the assumptions for each tool on this device and includes them in backups. Conservative, moderate and optimistic scenarios start with annual return assumptions of 2%, 5% and 8%. Income, spending and contributions are yours to set. Projections are hypothetical and show any monthly reduction in cash less debt. They carry a negative opening portfolio as a fixed liability and exclude tax, fees, inflation and interest on cash or debt.

The calendar follows Europe/Dublin for new records. Prior app timestamps retain their original UTC calendar dates. Overview compares the current month with the equivalent elapsed days of the previous month. Cash savings show net flows into the savings accounts. Invested totals show net external flows into Trading 212. Manual balance corrections are tracked separately and excluded from cash flows. Historical net worth is reconstructed from current balances and recorded entries. Unlogged historical adjustments and portfolio changes cannot be reconstructed.

## Install on iPhone

1. Open the HTTPS deployment in Safari.
2. Tap **Share**, then **Add to Home Screen**.
3. Enable **Open as Web App** if it appears, then tap **Add**.

Open the app online once and let the service worker cache the application before relying on offline access. If an existing installation continues to display the previous version, close its open tabs and Home Screen windows, then open it online again. Pending service worker releases activate after the previous release’s tabs and windows close, keeping each session on a consistent set of assets.

## Backups and migration

The app keeps the `moneyHQ.v1` storage key and versions the value inside it. The first 2.0 launch converts v1 euro amounts to integer cents, preserves stored current balances and retains an untouched local copy under `moneyHQ.v1.before-v2`. Archived legacy rounding offsets remain in the ledger. Monthly income uses the amount actually booked across the accounts. Release 2.1 adds saved assumptions in data format 4. Earlier 2.0 installations upgrade in place and keep their current balances and recorded entries. An incomplete legacy percentage split is retained in the migration copy and replaced by valid defaults for new payday entries. Early history may have gaps because v1 kept no record of manual balance changes.

Export JSON in **Settings → Data and backup** before changing devices, updating your installation or clearing browser data. You can restore original v1 and subsequent Money HQ exports. Restoration validates the file before confirmation and keeps the previous payload available as **Export pre-restore copy**. The first v1 snapshot remains available under **Export pre-upgrade copy**. When storage cannot preserve a recovery copy, the app keeps the active records and reports the error. CSV export is suitable for spreadsheets. Use JSON for restoration. Exported files contain your financial records and are unencrypted. This app has no bank connections, cross-device sync or external tracking.

## Development and publishing

Serve the repository as static files. No build step, backend or runtime dependencies are required.

```sh
python3 -m http.server 3000
npm test
```

For browser checks, make Playwright available on Node’s module path. Run:

```sh
node test/browser.cjs
MONEY_HQ_BROWSER=webkit node test/browser.cjs
```

The smoke test starts a temporary server on a GitHub Pages-style subdirectory and cuts its connection to verify offline reloads. Set `MONEY_HQ_URL` to test a different URL with a trailing slash. Set `MONEY_HQ_CHROMIUM_PATH` to use an installed Chromium binary. The test creates a fresh browser context with synthetic data.

For GitHub Pages, publish from the root of `main` after review. The shell uses relative paths and scopes its service worker to the published directory. After editing app shell files, run `npm run shell` and commit the regenerated service worker. It verifies the complete release against generated asset hashes before activation. `npm test` checks that the worker is in sync. Open the deployment online, verify that the latest worker controls it, and reload offline.
