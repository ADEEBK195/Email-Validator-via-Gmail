<div align="center">

# 📧 Gmail Email Validator

**Row-preserving, duplicate-safe email verification using Gmail SMTP & IMAP**

Validate email lists straight from Excel or Google Sheets without breaking row order or losing duplicates. Features a pipelined sliding-window engine, envelope-first bounce detection, automatic `421` cooldown retries, `550-5.4.5` daily-limit protection, a real-time web dashboard, and a CLI.

[![Node.js](https://img.shields.io/badge/Node.js-18%2B-339933?logo=node.js&logoColor=white)](https://nodejs.org/)
[![Express](https://img.shields.io/badge/Express-5.x-000000?logo=express&logoColor=white)](https://expressjs.com/)
[![Nodemailer](https://img.shields.io/badge/Nodemailer-10.x-0F9D58)](https://nodemailer.com/)
[![ImapFlow](https://img.shields.io/badge/ImapFlow-2.x-2563EB)](https://imapflow.com/)
[![License: ISC](https://img.shields.io/badge/License-ISC-blue.svg)](https://opensource.org/licenses/ISC)

[Features](#-features) •
[How It Works](#-how-it-works) •
[Quick Start](#-quick-start) •
[Spreadsheet Workflow](#-spreadsheet-workflow) •
[CLI Mode](#-cli-mode) •
[Configuration](#%EF%B8%8F-configuration) •
[Troubleshooting](#-troubleshooting--faq)

</div>

---

## ✨ Features

- **Strict 1:1 Row-Order & Duplicate Preservation** — Every row stays at its exact original index and duplicate rows are never dropped, so pasting the status column back into Excel or Google Sheets aligns line-for-line.
- **Smart Duplicate Caching** — Validates each unique address once and instantly applies the cached result to duplicate rows, saving time and Gmail sending quota.
- **Turbo Pipelined Engine (`~8x` faster than 1-by-1)** — Keeps up to 8 emails in flight concurrently while a single background IMAP loop monitors bounces for all active pings, preserving the full bounce wait window.
- **Envelope-First Bounce Detection** — Batch-fetches IMAP envelope headers (`inReplyTo`) to match unique message tokens before downloading full message bodies, cutting latency and parsing specific reasons (`550 5.1.1`, `550 5.1.2`, mailbox full, rejected/blocked).
- **Rate-Limit Resilience (`421-4.3.0`)** — Never marks an email `INVALID` or skips ahead when Google temporarily throttles sending. Automatically resets the SMTP pool, cools down (`20s` → `40s`), and retries the same email up to 3 attempts.
- **Daily Quota Safety Halt (`550-5.4.5`)** — Stops immediately when Gmail's daily sending limit is reached, surfaces an alert banner in the UI, and keeps remaining rows untouched as `PENDING` instead of falsely marking them `INVALID`.
- **Natural Template Rotation** — Cycles randomly through 6 casual greeting templates in memory (or sends your custom subject/body when rotation is disabled).
- **Auto-Delete Bounce Notifications** — Optionally cleans up matched `mailer-daemon@googlemail.com` bounce notices from the secondary Gmail inbox.
- **Real-Time Web Dashboard** — Live Server-Sent Events (SSE) updates, Pause/Resume/Stop controls, search & status filter pills, 1-click **Copy Status Column**, **Copy Email + Status**, and **Download CSV**.
- **Headless CLI Mode** — Run batch jobs from the terminal and export both a detailed CSV report and a clean `status_column.txt`.

---

## ⚡ Engine Modes Compared

| Mode | How It Works | Default Timing | Best For |
| --- | --- | --- | --- |
| **Turbo Pipelined** (`pipelined`, default) | Sends pings staggered every `3.5s` with up to `8` concurrent emails in flight; polls IMAP every `2s` for all active tokens | ~1 result every `3.5s` *(each email still gets the full `25s` bounce window)* | Large lists where speed and accuracy both matter |
| **Sequential** (`sequential`) | Sends 1 email, polls IMAP every `2.5s` until bounce or timeout, waits `3.5s`, then moves to the next | ~`28.5s` per valid email *(faster if it bounces early)* | Maximum caution on new or sensitive Gmail accounts |

---

## 🔍 How It Works

```mermaid
flowchart LR
    A["Input List (Excel / Sheets / File)"] --> B["Empty & Syntax Check"]
    B --> C{"Duplicate Cache Hit?"}
    C -- Yes --> D["Reuse Cached Status (0 Quota)"]
    C -- No --> E["Send Ping via Gmail SMTP"]
    E -- "421-4.3.0" --> F["Reset Socket, Cool Down (20s/40s) & Retry"]
    F --> E
    E -- "550-5.4.5" --> G["Halt Safely (Remaining Stay PENDING)"]
    E -- Accepted --> H["IMAP Bounce Scanner (mailer-daemon@googlemail.com)"]
    H -- "Bounce Matched" --> I["INVALID (+ Parsed Reason)"]
    H -- "No Bounce After Wait Window" --> J["VALID"]
    D --> K["1:1 Ordered Output & Export"]
    I --> K
    J --> K
```

1. **Unique Tracking Token** — Every outgoing message is stamped with a random token inside its `Message-ID` header (`<msg.<token>.<timestamp>@gmail.com>`).
2. **Envelope-First Scan** — The IMAP scanner queries `INBOX` for recent messages from `mailer-daemon@googlemail.com` (latest 15) and batch-fetches their envelopes.
3. **Match & Reason Extraction** — When a bounce's `inReplyTo` header contains the tracking token (with a body-scan fallback matching token or recipient address), the full message is fetched to extract the exact failure reason (`550 5.1.1`, `550 5.1.2`, quota exceeded, or blocked/rejected).
4. **Optional Cleanup** — If `deleteBounces` is enabled, the matched bounce email is removed from the secondary inbox.

---

## 🚀 Quick Start

### Prerequisites

- **Node.js 18+** (or newer)
- A **secondary / dedicated Gmail account** (recommended — don't use your primary inbox)
- **2-Step Verification** enabled and a **16-character Google App Password**

<details>
<summary><strong>🔑 How to generate a 16-character Gmail App Password (and why it's required)</strong></summary>

Google disabled regular password sign-in for third-party SMTP/IMAP apps and cannot send interactive 2FA prompts to a background tool. An **App Password** authenticates securely over `smtp.gmail.com:465` and `imap.gmail.com:993` without sharing your real Google password, and you can revoke it anytime in one click.

1. Enable **2-Step Verification**: <https://myaccount.google.com/signinoptions/two-step-verification>
2. Create an **App Password**: <https://myaccount.google.com/apppasswords>
   *(If you don't see the option, confirm 2-Step Verification is turned on first.)*
3. Enter a label (e.g. `Email Validator`) and copy the 16-character code (e.g. `abcd efgh ijkl mnop`).

</details>

### Installation

```bash
git clone https://github.com/ADEEBK195/Email-Validator-via-Gmail.git
cd Email-Validator-via-Gmail
npm install
```

Optionally create a local config file from the template (`config.json` is git-ignored):

```bash
cp config.example.json config.json
```

> Or skip editing `config.json` manually and enter your credentials directly in the **Gmail Settings** panel of the Web UI.

### Launch the Web UI

- **Terminal (Windows / macOS / Linux):**
  ```bash
  npm start
  ```
  Then open **<http://localhost:3000>** *(set `PORT` env var to use a different port)*.
- **Windows Double-Click Launcher:**
  Double-click `start.bat` to launch the server and open the dashboard automatically.

---

## 📋 Spreadsheet Workflow

Paste a column directly from Excel or Google Sheets (or upload a `.txt` / `.csv` file — CSV/TSV uploads automatically extract the first column):

| Row | Input Email | Output Status | Reason / Details |
| --- | --- | --- | --- |
| 1 | `alex@company.com` | `VALID` | Delivered (No bounce received) |
| 2 | `missing@company.com` | `INVALID` | Address not found (550 5.1.1 - User does not exist) |
| 3 | `alex@company.com` | `VALID` | Delivered (No bounce received) *(Duplicate row)* |
| 4 | `bad-syntax-email` | `INVALID` | Invalid email syntax |

When validation finishes (or after pausing/stopping):
1. Click **Copy Status Column (for Excel / Sheets)**.
2. Select the first cell of the adjacent column in Excel or Google Sheets.
3. Press `Ctrl + V` (`Cmd + V` on macOS). Every status lands beside its exact email row.

Other export options:
- **Copy Email + Status** — Copies tab-separated `email<TAB>status` lines.
- **Download CSV** — Exports `Row_Number, Original_Email, Status, Reason, Timestamp`.

---

## 💻 CLI Mode

Run validations headlessly from the terminal:

```bash
node cli.js --input sample_emails.txt
```

Generates two files in the working directory:
- `validation_results.csv` — Full detailed report with row number, email, status, reason, and timestamp.
- `status_column.txt` — Status-only column matching the input row-for-row.

### CLI Options

Flags override values loaded from `config.json` (if present):

| Flag | Default | Description |
| --- | --- | --- |
| `--input <file>` | `emails.txt` | Input `.txt` or `.csv` file (one email per line) |
| `--output <file>` | `validation_results.csv` | Path for the full CSV report |
| `--status-file <file>` | `status_column.txt` | Path for the status-only text file |
| `--user <email>` | `config.json` | Secondary Gmail address |
| `--pass <app-pass>` | `config.json` | 16-character Gmail App Password |
| `--name <name>` | `config.json` | Sender display name |
| `--subject <text>` | `config.json` / `Hi` | Subject line (when template rotation is off) |
| `--body <text>` | `config.json` | Email body (when template rotation is off) |
| `--wait <seconds>` | `25` | Bounce wait window in seconds |
| `--delay <ms>` | `3500` | Delay between outgoing sends in milliseconds |
| `--mode <mode>` | `pipelined` | Engine mode: `pipelined` or `sequential` |

---

## ⚙️ Configuration

Settings saved in the Web UI are persisted locally in `config.json` (see [config.example.json](config.example.json)):

| Key | Type | Default | Description |
| --- | --- | --- | --- |
| `user` | string | `""` | Secondary Gmail address |
| `pass` | string | `""` | 16-character Google App Password (masked in `/api/config`) |
| `mode` | string | `"pipelined"` | `"pipelined"` (concurrent window) or `"sequential"` (1-by-1) |
| `bounceWaitSeconds` | number | `25` | Seconds to wait for a bounce before marking `VALID` |
| `delayBetweenSendsMs` | number | `3500` | Minimum delay between outgoing SMTP sends (ms) |
| `smartCacheDuplicates` | boolean | `true` | Reuse results for duplicate addresses to save quota |
| `deleteBounces` | boolean | `true` | Delete matched bounce notifications from Gmail inbox |
| `rotateTemplates` | boolean | `true` | Rotate through 6 built-in casual greeting templates |
| `senderName` | string | `""` | Display name shown to recipients (defaults to email prefix) |
| `subject` | string | `"Hi"` | Subject line used when `rotateTemplates` is `false` |
| `body` | string | `"Hi,\n\nHope you're doing well!\n\nBest,"` | Body used when `rotateTemplates` is `false` |

> **Security:** Never commit `config.json` to GitHub. It is already listed in `.gitignore`.

---

## 📊 Status Reference

| Status | Meaning |
| --- | --- |
| `VALID` | Accepted by Gmail and no bounce arrived within `bounceWaitSeconds`. |
| `INVALID` | Empty line, invalid syntax, direct SMTP rejection, or matched bounce notification. |
| `CHECKING` | Ping sent (or cooling down after `421` / timeout) and awaiting bounce window. |
| `PENDING` | Queued and not yet processed (preserved if stopped early). |
| `CHECK_FAILED` | Temporary failure (`421` rate limit or network timeout) persisted after all 3 attempts — safe to re-run later. |
| `STOPPED` | Row where execution stopped automatically because Gmail's daily sending limit (`550-5.4.5`) was reached. |

---

## 🔌 API Reference

The Express backend (`server.js`) exposes a local REST + SSE API on `http://localhost:3000`:

| Method | Endpoint | Description |
| --- | --- | --- |
| `GET` | `/api/config` | Returns saved configuration with `pass` masked |
| `POST` | `/api/config` | Persists settings to `config.json` |
| `POST` | `/api/test-connection` | Verifies SMTP and IMAP login credentials |
| `GET` | `/api/events` | SSE stream (`init`, `started`, `rowUpdate`, `progress`, `paused`, `resumed`, `stopped`, `dailyLimitExceeded`, `completed`, `error`) |
| `POST` | `/api/start` | Starts validating the submitted `emails` array |
| `POST` | `/api/pause` | Pauses the active validation job |
| `POST` | `/api/resume` | Resumes a paused job |
| `POST` | `/api/stop` | Stops the active job |
| `GET` | `/api/export/status-only` | Downloads `status_column.txt` (exact 1:1 order) |
| `GET` | `/api/export/csv` | Downloads `email_validation_results.csv` |

---

## 🛠️ Troubleshooting & FAQ

<details>
<summary><strong><code>421-4.3.0 Temporary System Problem</code></strong></summary>

Google temporarily throttled outbound mail or experienced relay congestion. This does **not** mean the recipient address is invalid. The validator automatically resets the SMTP connection, waits `20s` (then `40s`), and retries the same email up to 3 times. If it happens frequently, increase **Stagger / Send Delay** (e.g. `5–10s`) or switch to `sequential` mode.

</details>

<details>
<summary><strong><code>550-5.4.5 Daily user sending limit exceeded</code></strong></summary>

Your Gmail account has hit its rolling 24-hour sending cap (typically ~100–500/day for consumer `@gmail.com` accounts via SMTP, and up to 2,000/day for Google Workspace). Validation stops automatically so remaining rows stay `PENDING`. Export your completed rows, then resume with the remaining rows once the quota resets (or use another secondary account).

</details>

<details>
<summary><strong>Some bounced emails showed up as <code>VALID</code></strong></summary>

Slow recipient mail servers can take longer than default to return a bounce. Increase **Bounce Wait Time** (up to `60` seconds in the UI) so delayed bounces arrive before the window expires.

</details>

<details>
<summary><strong><code>Test Connection</code> fails</strong></summary>

- Confirm you are using a **16-character App Password**, not your regular Google password.
- Verify **2-Step Verification** is enabled on the secondary account.
- Check that IMAP access is enabled in Gmail settings.

</details>

---

## 📁 Project Structure

```text
.
├── src/
│   └── validator.js         # Core SMTP/IMAP engine (pipelined & sequential modes)
├── public/
│   ├── index.html           # Web dashboard UI
│   ├── style.css            # Dark theme & status badge styles
│   └── app.js               # SSE listener, filtering, clipboard & CSV export
├── server.js                # Express server, config storage, SSE & REST routes
├── cli.js                   # Command-line runner
├── start.bat                # Windows quick-start launcher
├── config.example.json      # Safe config template (copy to config.json)
├── sample_emails.txt        # Sample input list
├── package.json             # Dependencies & npm scripts
└── README.md
```

---

## ⚠️ Disclaimer

This tool sends real email messages through your configured Gmail account. Use it responsibly, only with accounts you own, and in compliance with Google's Terms of Service and applicable email laws/regulations.

Licensed under the [ISC License](https://opensource.org/licenses/ISC).
