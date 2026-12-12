# NetTrack — Monthly £ Net Worth Tracker

A local-first, cross-platform desktop application for Windows and macOS designed around a calm **1st-of-the-month UK net worth check-in ritual**. All financial data stays 100% on your machine in an integer-pence SQLite database—no cloud accounts, open-banking tokens, or subscriptions required.

**Tech Stack:** [Electron](https://www.electronjs.org/) · [React 19](https://react.dev/) · [TypeScript](https://www.typescriptlang.org/) · [Tailwind CSS](https://tailwindcss.com/) · [Recharts](https://recharts.org/) · Built-in [`node:sqlite`](https://nodejs.org/api/sqlite.html)

---

## Features

### 1st-of-the-Month Balance Check-In
- **Fast Keyboard Entry**: Press `Enter` to advance smoothly down account rows and record balances for the 1st of any month.
- **Inline Arithmetic**: Enter quick expressions directly in balance fields (e.g., `1450.20 + 300` or `2400 / 2`) without leaving the form.
- **Copy from Previous Month & Notes**: Pre-fill unchanged balances in one click and attach expandable per-account monthly notes.
- **Anomaly Detection & Live Preview**: Flags unexpected balance jumps/drops and previews account-by-account and overall Net Worth gains/losses before you save.

### Dashboard & UK Wealth Views
- **Wealth Lenses**: One-click switching between **Total Net Worth**, **Liquid / Accessible** (excludes locked pensions, property & mortgages), and **Ex-Property**.
- **Household Ownership Filters**: Filter views across **Household**, **Me**, or **Partner**.
- **UK Timeframes & Comparisons**: Built-in **UK Tax Year (`6 Apr – 5 Apr`)** filter alongside **YTD**, **1Y**, and **All-Time**, plus **UK Tax-Wrapper Asset Allocation** (Tax-Free ISAs & Premium Bonds, Tax-Deferred Pensions, Cash/Taxable GIA, and Property).

### Accounts & Trends
- **UK Provider Catalog**: Pre-populated UK banks, investment platforms, and pension providers with recognizable provider logos.
- **Rich Account Metadata**: Track optional APR/interest rates, ownership splits (`Me`, `Partner`, or `Joint` with custom % splits, defaulting to `50/50`), and an **exclude-from-dashboard** toggle for accounts you only want tracked in per-account MoM history.
- **Flexible Organization**: Reorder accounts to match your check-in workflow and archive closed accounts without losing historical snapshots.

### Properties & Mortgage Tracking
- **Linked Property & Mortgage Records**: Track property valuation sources alongside mortgage lender, deal type (`Fixed Rate`, `Tracker`, `Variable / SVR`, `Discount Variable`, `Offset`), interest rate, monthly payment, and remaining term.
- **Remortgage Deal Alerts**: Track deal start/end dates and receive alerts as your fixed/introductory rate approaches expiry.
- **Home Equity & UK LTV Tiers**: Automatic **Net Home Equity (£)**, **Loan-to-Value (LTV %)**, UK remortgage tier badge (`≤60%`, `≤75%`, `≤80%`, `≤85%`, `≤90%`), and the exact £ reduction required to unlock the next LTV band.

### UK Tax & Financial Health
- **UK Tax-Year Allowances (`6 Apr – 5 Apr`)**: Track per-owner contributions against the **£20,000 ISA** limit, **£4,000 Lifetime ISA** limit (with automatic **25% government bonus** tracking, counted toward the overall £20,000 ISA cap), and **£60,000 Pension** annual allowance (customizable for carry-forward or tapering).
- **FSCS Protection Alerts**: Aggregates deposits across UK brands sharing the same banking licence to highlight exposure above **£120,000** (single) or **£240,000** (joint).
- **Premium Bonds Cap Awareness**: Tracks NS&I Premium Bonds holdings against the **£50,000** individual limit.
- **Emergency Fund Runway**: Calculates how many months of essential expenses your liquid cash reserves cover.

### Goals, Milestones & Coast FIRE Forecasting
- **Milestones & ETA Predictor**: Set targets for Total Net Worth, Liquid Net Worth, individual asset accounts, or Debt Payoff (`→ £0`) with progress bars, chart reference lines, and estimated crossing dates derived from trailing 6-month velocity.
- **Compounding & Coast FIRE Sandbox**: Forecast 5–30 years ahead from your latest balances with configurable monthly contributions, real return %, and safe withdrawal rate (`3.5%` / `4.0%`).

### History Matrix
- **Spreadsheet View (`Accounts × Months`)**: Click any cell to edit historical £ balances inline, inspect mini SVG trend sparklines, and toggle optional category subtotal rows.
- **Comparison Modes**: Switch the entire matrix between **Balances (£)**, **MoM Gain/Loss (£)**, and **MoM Change (%)**.

### Local-First Storage, Security & Backups
- **SQLite WAL Storage**: Exact integer-pence storage (`amount_pence`) in SQLite (`WAL` mode) stored locally at:
  - **Windows**: `%APPDATA%\net-track\net-track.sqlite`
  - **macOS**: `~/Library/Application Support/NetTrack/net-track.sqlite`
- **App Lock & Biometrics**: Optional `scrypt`-hashed local PIN lock, **Windows Hello** (Windows) and **Touch ID** (macOS) biometric unlock, configurable idle auto-lock timer, and **Privacy Mode** to mask all currency figures.
- **Rolling Auto-Backups & Import/Export**: Automatically writes timestamped JSON backups on every snapshot save (configurable directory for OneDrive/Dropbox/iCloud/external drives + retention count), plus manual JSON and CSV import/export.

---

## Keyboard Shortcuts

| Shortcut (Windows) | Shortcut (macOS) | Action |
| --- | --- | --- |
| `Ctrl+Shift+H` | `Cmd+Shift+H` | Toggle Privacy Mode (mask/unmask £ values) |
| `Ctrl+Shift+L` | `Cmd+Shift+L` | Lock App immediately (when PIN lock is enabled) |
| `Enter` | `Enter` | Advance to the next account row during Balance Check-In |

---

## Prerequisites

- **Node.js 22+** (required for the built-in `node:sqlite` module)
- **npm** (bundled with Node.js)

---

## Quick Start

```bash
# Clone the repository
git clone https://github.com/Mark-Strain/net-track.git
cd net-track

# Install dependencies
npm install

# Launch the desktop app in development mode (with hot reload)
npm run dev

# Run TypeScript typechecks & Vitest unit/SQLite test suite
npm run typecheck
npm test

# Build production bundles (main, preload, renderer)
npm run build
```

---

## Packaging, Installing & Updating

### Building for Windows

Run on Windows to generate distribution files in `./dist`:

```bash
npm run dist:win
```

Output files:
- `net-track-<version>-setup.exe` — Interactive NSIS installer (Start Menu + Desktop shortcuts, customizable install directory)
- `net-track-<version>-portable.exe` — Standalone portable executable

### Building for macOS

Run on macOS to generate distribution files in `./dist`:

```bash
npm run dist:mac        # Apple Silicon (arm64) + Intel (x64) .dmg and .zip
npm run dist:mac:arm64  # Apple Silicon only
npm run dist:mac:x64    # Intel only
```

Output files:
- `net-track-<version>-arm64.dmg` / `net-track-<version>-arm64.zip` (Apple Silicon)
- `net-track-<version>-x64.dmg` / `net-track-<version>-x64.zip` (Intel)

> **Unsigned macOS App (Gatekeeper Note):** Local builds and CI builds without Apple Developer signing secrets (`CSC_LINK` / `CSC_KEY_PASSWORD`) are unsigned. After dragging `NetTrack.app` to `/Applications`, macOS Gatekeeper may warn that the app is from an unidentified developer or damaged. Either:
> - **Right-click → Open** on `NetTrack.app` (or open **System Settings → Privacy & Security → Open Anyway**), or
> - Clear the quarantine attribute in Terminal:
>   ```bash
>   xattr -cr /Applications/NetTrack.app
>   ```

### Automated Cross-Platform Releases (GitHub Actions)

The workflow at `.github/workflows/release.yml` (**Release Desktop Apps**) validates types and tests, builds macOS (`macos-latest`) and Windows (`windows-latest`) installers on Node.js 22, generates `SHA256SUMS.txt`, and publishes a GitHub Release with all installers attached:

- **Option 1 — 1-Click Release from GitHub UI (`workflow_dispatch`):**
  1. Open the **Actions** tab → **Release Desktop Apps** → **Run workflow**.
  2. Choose a version `bump` (`patch`, `minor`, `major`, or `none` to release the current `package.json` version), or enter an explicit `custom_version` (e.g. `1.2.0` or `1.2.0-beta.1`).
  3. Optionally choose `mac_arch` (`both`, `arm64`, or `x64`) and whether to create a `draft` release.
  4. The workflow runs a fast `typecheck` + `test` gate on Ubuntu, bumps & commits `package.json` + `package-lock.json`, builds macOS and Windows installers in parallel, and creates the `v<version>` GitHub Release only if both builds succeed.

- **Option 2 — Local CLI Version Bump & Tag Push:**
  ```powershell
  npm run release:patch   # e.g. 1.1.1 -> 1.1.2 + commits, tags v1.1.2, and pushes
  npm run release:minor   # e.g. 1.1.1 -> 1.2.0 + commits, tags v1.2.0, and pushes
  npm run release:major   # e.g. 1.1.1 -> 2.0.0 + commits, tags v2.0.0, and pushes
  ```
  Pushing a `v*` tag triggers the exact same workflow to build macOS + Windows and publish the GitHub Release.

- **Optional macOS signing:** Add `CSC_LINK` (base64 `.p12` certificate) and `CSC_KEY_PASSWORD` repository secrets for signed macOS releases; when omitted, the workflow automatically runs unsigned builds (`CSC_IDENTITY_AUTO_DISCOVERY=false`).

### Updating an Existing Installation

To install a newer version on your machine:
1. Download the latest release from GitHub Releases (or bump `"version"` in `package.json` and build locally).
2. **Windows:** Run `net-track-<version>-setup.exe` (built via `npm run dist:win`).
3. **macOS:** Open the `.dmg` (built via `npm run dist:mac`) and replace `NetTrack.app` in `/Applications`.

Because `appId` (`com.nettrack.desktop`) stays the same, upgrading replaces the application in place. Your SQLite database (`%APPDATA%\net-track\net-track.sqlite` on Windows, `~/Library/Application Support/NetTrack/net-track.sqlite` on macOS) is stored outside the app bundle/install directory and is preserved across upgrades and uninstalls (`deleteAppDataOnUninstall: false`).

---

## Project Structure

```text
net-track/
├── .github/workflows/
│   └── release.yml            # Cross-platform CI validation, build & GitHub Release workflow
├── build/                     # App icons (icon.ico, icon.png) and electron-builder afterPack hook
├── src/
│   ├── main/                  # Electron main process
│   │   ├── db/                # SQLite (node:sqlite) connection, migrations & repository
│   │   ├── services/          # Auto-backup, demo data, JSON/CSV import/export, PIN/biometric security
│   │   ├── index.ts           # App lifecycle, single-instance lock & window management
│   │   └── ipc.ts             # IPC handlers bridging renderer and repository/services
│   ├── preload/               # Context-isolated preload bridge (`window.api`)
│   ├── renderer/              # React 19 + Tailwind CSS + Recharts frontend
│   │   └── src/
│   │       ├── components/    # Sidebar, LockScreen, ProviderPicker, UkHealthSection, etc.
│   │       └── pages/         # Dashboard, CheckIn, Accounts, Properties, UkHealth, Goals, Matrix, Settings
│   └── shared/                # Shared TypeScript types, GBP currency helpers, UK providers & calculations
├── tests/                     # Vitest unit, SQLite repository & security test suites
└── electron-builder.yml       # Windows (NSIS/portable) and macOS (DMG/ZIP) packaging config
```

---

## Environment Variables

| Variable | Description |
| --- | --- |
| `NETTRACK_DB_PATH` | Override the default SQLite database path (e.g., to point at a test database or custom local folder). |
| `NETTRACK_SMOKE_TEST` | Set to `1` to bypass the single-instance lock and automatically exit shortly after startup for automated smoke testing. |

---

## License

This project is licensed under the **MIT License** — see [`LICENSE`](LICENSE) and [`package.json`](package.json).
