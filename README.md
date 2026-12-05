# NetTrack — Monthly £ Net Worth Tracker

A local-first Windows desktop application built with **Electron**, **React**, **TypeScript**, **Tailwind CSS**, **Recharts**, and **SQLite** (`node:sqlite`) for tracking your UK Net Worth on the **1st of every month**.

## Features

- **1st-of-the-Month Balance Ritual**: Fast keyboard-friendly £ entry form (`Enter` advances down rows), inline arithmetic expressions (e.g. `1450.20 + 300` or `2400 / 2`), expandable per-account monthly notes, one-click copy from last month, and live preview of account-by-account and overall Net Worth gains/losses before saving.
- **UK-Specific Wealth Views & Tax Wrappers**:
  - **Wealth Lenses**: One-click toggle between **Total Net Worth**, **Liquid / Accessible** (excludes locked Pensions, Property & Mortgage), and **Ex-Property**.
  - **UK Tax Year (`6 Apr – 5 Apr`)**: Built-in `Tax Yr` range filter and comparison alongside `YTD`, `1Y`, and `All-Time`, plus **UK Tax-Wrapper Asset Allocation** (Tax-Free ISAs & Premium Bonds, Tax-Deferred Pensions, Cash/Taxable GIA, Property).
  - **Home Equity & Mortgage LTV**: Automatic Net Home Equity (£), Loan-to-Value (LTV %), UK remortgage tier badge (`≤60%`, `≤75%`, `≤80%`, `≤85%`, `≤90%`), and exact £ reduction needed to unlock the next LTV band.
- **Goals, Milestones & FIRE Trajectory Sandbox**:
  - **Milestones & ETA Predictor**: Track targets across Total Net Worth, Liquid Net Worth, single asset accounts, or Debt Payoff (`→ £0`) with progress bars, chart reference lines, and estimated crossing dates from your trailing 6-month velocity.
  - **Compounding & Coast FIRE Sandbox**: Forecast 5–30 years ahead from your latest £ balances with configurable monthly contributions, real return %, and safe withdrawal rate (`3.5%` / `4.0%`).
- **Spreadsheet History Matrix & Household Split**:
  - **History Matrix**: Cross-tab (`Accounts × Months`) with inline click-to-edit £ cells, mini SVG trend sparklines, optional category subtotal rows, and toggleable **Balances (£)**, **MoM Gain/Loss (£)**, and **MoM Change (%)** modes.
  - **Household / Joint Account Ownership**: Tag accounts as `Me`, `Partner`, or `Joint` (customizable % split, default `50/50`) and switch between Household and individual views.
- **100% Local SQLite Storage, Rolling Auto-Backups & App Lock**:
  - Exact integer-pence storage (`amount_pence`) in `%APPDATA%\net-track\net-track.sqlite`.
  - **Automatic Rolling Backups**: Writes timestamped JSON backups on every snapshot save (configurable folder for OneDrive/Dropbox/external drives + retention count), alongside manual JSON & CSV import/export.
  - **PIN & Windows Hello Lock**: Optional scrypt-hashed local PIN + Windows Hello biometric unlock, idle auto-lock timer, and global `Ctrl+Shift+H` Privacy Mode / `Ctrl+Shift+L` Lock shortcuts.

## Quick Start

```powershell
# Launch the desktop app in development mode (with hot reload)
npm run dev

# Run TypeScript typechecks & Vitest unit/SQLite test suite
npm run typecheck
npm test

# Build production bundles (main, preload, renderer)
npm run build

# Package standalone Windows installer & portable .exe into ./dist
npm run dist:win
```

## Installing & Updating

### Building the Installer
Run `npm run dist:win` to generate Windows distribution files in `./dist`:
- `net-track-<version>-setup.exe` — interactive NSIS installer (Start Menu + Desktop shortcuts, customizable install directory)
- `net-track-<version>-portable.exe` — standalone portable executable

### Updating an Existing Installation
To release and install a newer version on your machine:
1. Bump `"version"` in `package.json` (for example, `1.0.0` → `1.1.0`).
2. Run `npm run dist:win`.
3. Run the newly generated `dist/net-track-<version>-setup.exe`.

Because `appId` (`com.nettrack.desktop`) stays the same, the installer upgrades the existing application in place. Your SQLite database at `%APPDATA%\net-track\net-track.sqlite` is stored outside the install directory and is preserved across both upgrades and uninstalls (`deleteAppDataOnUninstall: false`).
