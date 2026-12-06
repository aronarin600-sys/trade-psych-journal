# Trade Psych — Trading Journal

The whole website is one file: **`index.html`**. Double-click it to open it in Chrome or Edge.

## Add your MT5 trades
**Easiest: upload the MT5 report**
1. In MT5, open **Toolbox → History**, right-click, choose **Report → HTML** and save the file.
2. In the journal, open **Trades → Import from MT5** and choose that file (or drag it in).
3. Click **Add trades**.

**Or copy and paste**
1. In MT5, open **Toolbox → History**. Right-click and choose **Positions**.
2. Click one row, then press **Ctrl+A** and **Ctrl+C**.
3. In the journal, open **Trades → Import from MT5**, press **Ctrl+V**, then click **Add trades**.

You can paste your whole history every time. Trades already in the journal are skipped.
Net P&L includes commission and swap. R is worked out from your stop loss when the trade had one.

## Other things you can do
- **+ Add Trade**: enter a trade by hand.
- **Click any trade** to add notes, edit it or delete it.
- **Daily Journal**: write notes for each trading day.
- **Filters** (top bar): date range, symbol, and Buy/Sell. Every page follows them.
- **Reports**: results by day of week, month, hold time, symbol, side and R-multiple.
- **Your name**: click it at the bottom-left to change it.

## Keep your data safe
Trades are saved in this browser on this computer.
On the **Trades** page, click **Backup (JSON)** every week or so. **Restore backup** loads a backup again, for example on a new computer.

The older version of this project is kept in `old-edgelog/`.
