# Changelog

## 4.0.0

- Put the Revolut spending plan, daily amount, upcoming bills and quick actions at the top of Home. Added editable repeat expenses and recent fuel estimates.
- Added wage history, editable pay suggestions, a next-payday preview and optional goal contributions within a pay split. A pay preview leaves balances untouched.
- Added purchases from savings goals, emergency fund replenishment, event budgets and bill payments that can link to existing expenses.
- Added entry review for suggested labels and possible duplicates. Separated reimbursements from income and included them in net flow.
- Added seven and 30-day reviews, a plan check, what-if scenarios, calendar events and monthly or annual Money HQ Wrapped.
- Added optional encrypted JSON exports and local undo across reloads. Data format 6 preserves a recovery copy of the previous V3 ledger and keeps the existing account setup.
- Updated the offline shell and expanded migration, calculation and browser coverage.

## 3.0.0

- Refreshed the iPhone layout, light and dark themes, app icon and quick actions. Home now has a customisable overview with spending and fuel details.
- Added split one-off income and a Fuel category with an optional monthly limit. Money set aside for fuel stays in the receiving account and can follow a transfer.
- Added a Revolut buffer, next payday, purchase preview, goal priorities, weekly targets and updated payday suggestions.
- Added a calendar, printable monthly reports, year view, statement review with duplicate warnings, optional named accounts, a balance correction preview and session undo.
- Upgraded the existing ledger to data format 5 with a pre-V3 recovery copy. Preserved all four original payday accounts, existing balances and previous JSON import support.
- Expanded migration, offline, calculation and phone layout tests and refreshed the integrity-checked service worker.

## 2.1.0

- Redesigned the iPhone dashboard and bottom navigation, refreshed light and dark themes, and added touch scrubbing to net worth and projection charts.
- Made the six-month spending trend selectable and surfaced recent overdue bill occurrences alongside upcoming bills.
- Applied available savings cash to payday funding needs after reservations and bill coverage, with an explanation of the funding gaps.
- Saved investment and forecast assumptions in data format 4 under `moneyHQ.v1`. Earlier backups remain restorable and balances carry over unchanged.
- Added category renaming across transactions and budgets and removal of unused categories. CSV exports now show booked legacy pay totals and identify portfolio income and fees.
- Hid the inline payday and projection amounts while privacy mode is active and updated the integrity-checked offline shell.

## 2.0.1

- Reconciled migrated pay totals to booked cents, preserved fractional and saved payday defaults and reported shortfalls using the final rounded split.
- Compared equivalent month-to-date periods, retained extrema in sampled charts and clarified month-end allowance and goal funding status.
- Added editable balance corrections, payment marks for recurring expenses and explicit Trading 212 portfolio income and fee treatment.
- Preserved prior data on failed migration or restore, added a downloadable pre-restore copy, serialised supported cross-tab writes and upgraded existing backups to data format 3.
- Improved small-screen money entry, dialog focus, transaction list performance, chart privacy and spreadsheet safety.
- Verified release assets before service worker installation and added mobile browser coverage for interrupted updates, offline writes and stale tabs.

## 2.0.0

- Redesigned Money HQ for iPhone with a responsive dashboard, bottom navigation, light and dark themes, system appearance and a privacy toggle.
- Added net-worth history, monthly comparisons and interactive chart selection.
- Added editable transactions, backdated entries, category creation, date and account filters, and balanced account transfers.
- Added savings and emergency goals with reservations, contribution history, monthly targets and estimated completion.
- Added category budgets, spending trends, allowances and recurring bills.
- Added allocation presets and suggestions for irregular pay, using upcoming bills and dated goals.
- Added portfolio cash-flow tracking, manual opening basis, compound growth projections and adjustable 1-, 5- and 10-year forecasts.
- Migrated the existing storage key to a versioned cents-based format and preserved a local copy of the original v1 payload.
- Hardened JSON restoration and spreadsheet CSV export. Updated the service worker to cache the full app and retire outdated Money HQ shell caches.
- Added calculation, migration and restoration tests plus a mobile and offline browser smoke test.
