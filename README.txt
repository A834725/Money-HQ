# Money HQ

A simple, iPhone-friendly personal finance PWA.

## Features
- Manual balances for BOI, Revolut, future-expenses vault, Trading 212 and debt
- Payday allocation with editable percentages that must total 100%
- Pay cheque records that update account totals and monthly figures
- Spending entries deducted from the recorded Revolut balance
- Transaction history
- JSON backup/restore and CSV transaction export
- Local browser storage; no bank credentials or external account connection

## Install on iPhone
A PWA must be served from an HTTPS website to be installable. Upload the contents of this folder to a static HTTPS host (for example, a private GitHub Pages repository or another static host). Then:
1. Open the hosted website in Safari on your iPhone.
2. Tap Share.
3. Choose Add to Home Screen.
4. Enable Open as Web App if that option appears, then tap Add.

## Important data notes
- Records are saved in the browser's localStorage on that device. They are not synced across devices.
- Export a JSON backup regularly. Clearing Safari website data or removing browser data can erase records.
- The app does not connect to banks or execute real transfers.
- Investment value is entered manually and should be updated to the current portfolio value.
- Payday allocations are internal records; make the corresponding transfers yourself.
- This is a personal tracking tool, not tax, investment or banking advice.
