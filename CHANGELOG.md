# Changelog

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
