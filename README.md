# Gmail Email Validator

A local Node.js web app and CLI tool that validates email addresses by sending lightweight messages from a secondary Gmail account (SMTP) and monitoring for bounce notifications (`Mail Delivery Subsystem`) via Gmail IMAP.

Built specifically for spreadsheet workflows: **row order and duplicate rows are strictly preserved 1:1**, so you can copy the status column and paste it directly back into Excel or Google Sheets without shifting a single row.

---

## Features

- **1:1 Row-Order & Duplicate Preservation** — Every input line keeps its exact row position and duplicate rows are retained in the output.
- **Smart Duplicate Caching** — Tests each unique email once and instantly reuses the result across duplicate rows to save daily Gmail quota.
- **Two Validation Modes**
  - **Turbo Pipelined (`pipelined`, default)** — Sends pings on a staggered delay (default `3.5s`) with up to 8 emails in flight simultaneously while a single background IMAP loop scans bounces for all active pings. Keeps the full bounce wait window while significantly reducing total runtime.
  - **Sequential (`sequential`)** — Processes one email at a time and waits for its full bounce window before moving to the next.
- **Fast Envelope-First Bounce Detection** — Batch-fetches IMAP message envelopes (`inReplyTo`) to match unique message tokens, falling back to full source inspection only when needed. Extracts specific bounce reasons (`550 5.1.1` user not found, `550 5.1.2` domain not found, mailbox full, rejected/blocked).
- **Rate-Limit Resilience (`421-4.3.0`)** — Never marks an email `INVALID` or skips ahead on Google's temporary system error. Automatically resets the SMTP pool, cools down (`20s`, then `40s`), and retries the same email up to 3 attempts.
- **Daily Quota Safety Halt (`550-5.4.5`)** — Immediately stops validation when Gmail's daily sending limit is reached instead of marking remaining rows `INVALID`. Completed rows remain available to copy or export, and remaining rows stay `PENDING`.
- **Natural Template Rotation** — Rotates through casual greeting templates in memory (configurable) or uses your custom subject and body.
- **Auto-Delete Bounce Notices** — Optionally deletes matched `mailer-daemon@googlemail.com` bounce notifications from the secondary Gmail inbox.
- **Real-Time Web Dashboard** — Live Server-Sent Events (SSE) table updates, Pause/Resume/Stop controls, search & status filter pills, 1-click **Copy Status Column**, **Copy Email + Status**, and **Download CSV**.
- **CLI Mode** — Headless validation outputting both a full CSV report and a line-for-line `status_column.txt`.

---

## How It Works

```mermaid
flowchart LR
    A["Input List (Excel / Sheets / File)"] --> B["Syntax & Empty Check"]
    B --> C{"Duplicate Cache Hit?"}
    C -- Yes --> D["Reuse Cached Status"]
    C -- No --> E["Send Ping via Gmail SMTP"]
    E -- "421-4.3.0" --> F["Cool Down & Retry Same Email"]
    F --> E
    E -- "550-5.4.5" --> G["Stop Safely (Keep Remaining PENDING)"]
    E -- Accepted --> H["IMAP Bounce Monitor (mailer-daemon@googlemail.com)"]
    H -- "Bounce Matched" --> I["INVALID (+ Reason)"]
    H -- "No Bounce Within Wait Window" --> J["VALID"]
    D --> K["1:1 Ordered Results & Export"]
    I --> K
    J --> K
```

1. Each outgoing message gets a unique `Message-ID` token (`<msg.<token>.<timestamp>@gmail.com>`).
2. The IMAP scanner polls `INBOX` for messages from `mailer-daemon@googlemail.com` and batch-fetches their envelopes.
3. If `inReplyTo` matches the token (or if the fallback body scan finds the token/recipient), the email is flagged `INVALID` with the parsed bounce reason.
4. If no bounce arrives within `bounceWaitSeconds`, the email is marked `VALID`.

---

## Prerequisites

- **Node.js** (v18 or newer recommended)
- A **secondary / dedicated Gmail account** (avoid using your primary personal email)
- **2-Step Verification** enabled on that Google account
- A **16-character Google App Password**

### Why a 16-Character App Password Is Required

Google disabled regular password sign-in for third-party SMTP/IMAP apps and cannot send interactive 2FA prompts to a background tool. An **App Password** lets this tool authenticate securely over SMTP (`smtp.gmail.com:465`) and IMAP (`imap.gmail.com:993`) without exposing your main Google password, and you can revoke it anytime with one click.

1. Enable 2-Step Verification: <https://myaccount.google.com/signinoptions/two-step-verification>
2. Create an App Password: <https://myaccount.google.com/apppasswords>
3. Copy the generated 16-character code (e.g. `abcd efgh ijkl mnop`).

---

## Installation

```bash
git clone https://github.com/ADEEBK195/Email-Validator-via-Gmail.git
cd Email-Validator-via-Gmail
npm install
```

Optionally copy the example config (never commit `config.json` — it is listed in `.gitignore`):

```bash
cp config.example.json config.json
```

You can also skip editing `config.json` manually and enter your Gmail address and App Password directly inside the **Gmail Settings** panel in the Web UI.

---

## Usage

### Web UI

**Option 1 — Terminal:**
```bash
npm start
```
Then open <http://localhost:3000>.

**Option 2 — Windows Launcher:**
Double-click `start.bat` to launch the server and automatically open <http://localhost:3000>.

**Workflow in the Web UI:**
1. Open **Gmail Settings**, enter your secondary Gmail address and 16-character App Password, click **Test Connection**, and **Save Settings**.
2. Paste your email column from Excel or Google Sheets (or upload a `.txt`/`.csv` file).
3. Click **Start Validation**.
4. When finished (or paused/stopped), click:
   - **Copy Status Column (for Excel / Sheets)** — copies only the status column in exact 1:1 row order (`Ctrl + V` next to your original column).
   - **Copy Email + Status** — copies tab-separated `email<TAB>status` rows.
   - **Download CSV** — downloads `Row_Number, Original_Email, Status, Reason, Timestamp`.

### CLI Mode

```bash
node cli.js --input sample_emails.txt
```

Supported flags (falls back to `config.json` when omitted):

| Flag | Default | Description |
| --- | --- | --- |
| `--input <file>` | `emails.txt` | Input `.txt` or `.csv` file (one email per line) |
| `--output <file>` | `validation_results.csv` | Full CSV output path |
| `--status-file <file>` | `status_column.txt` | Status-only column output path |
| `--user <email>` | `config.json` | Sender Gmail address |
| `--pass <app-pass>` | `config.json` | 16-character Gmail App Password |
| `--name <name>` | `config.json` | Sender display name |
| `--subject <text>` | `config.json` / `Hi` | Subject line when template rotation is disabled |
| `--body <text>` | `config.json` | Email body when template rotation is disabled |
| `--wait <seconds>` | `25` | Seconds to wait for a bounce notification |
| `--delay <ms>` | `3500` | Delay between outgoing sends in milliseconds |
| `--mode <mode>` | `pipelined` | Validation mode: `pipelined` or `sequential` |

---

## Configuration Reference (`config.json`)

| Key | Default | Description |
| --- | --- | --- |
| `user` | `""` | Secondary Gmail address |
| `pass` | `""` | 16-character Google App Password |
| `mode` | `"pipelined"` | `"pipelined"` (concurrent sliding window) or `"sequential"` (1-by-1) |
| `bounceWaitSeconds` | `25` | Max seconds to wait for a bounce before marking `VALID` |
| `delayBetweenSendsMs` | `3500` | Delay between outgoing SMTP sends (ms) |
| `smartCacheDuplicates` | `true` | Cache results for duplicate addresses to save quota |
| `deleteBounces` | `true` | Delete matched bounce notices from the Gmail inbox |
| `rotateTemplates` | `true` | Rotate through built-in casual greeting templates |
| `senderName` | `""` | Optional display name on outgoing emails |
| `subject` | `"Hi"` | Fallback subject when `rotateTemplates` is `false` |
| `body` | `"Hi,\n\nHope you're doing well!\n\nBest,"` | Fallback body when `rotateTemplates` is `false` |

> **Security Note:** Never commit `config.json` to version control. It is ignored via `.gitignore`.

---

## Status Values

| Status | Meaning |
| --- | --- |
| `VALID` | Email was accepted and no bounce arrived within `bounceWaitSeconds`. |
| `INVALID` | Empty line, invalid syntax, direct SMTP rejection, or bounce notification received. |
| `CHECKING` | Ping sent (or retrying after a temporary `421` / timeout); waiting for bounce window. |
| `PENDING` | Queued and not yet processed (preserved untouched if stopped early). |
| `CHECK_FAILED` | Temporary failure (`421` rate limit or network timeout) persisted after retries — re-check later. |
| `STOPPED` | Row where validation halted automatically due to Gmail's daily sending limit (`550-5.4.5`). |

---

## Error Handling & Gmail Limits

- **`421-4.3.0 Temporary System Problem`** — Google is temporarily throttling outbound mail or congested. The tool does **not** mark the email `INVALID`; it resets the SMTP connection, waits (`20s` then `40s`), and retries the same address up to 3 times.
- **`550-5.4.5 Daily user sending limit exceeded`** — The account has hit Gmail's rolling 24-hour sending cap. Validation stops immediately, displays an alert banner in the UI, and leaves remaining rows as `PENDING`.
- **Gmail Limits** — Consumer `@gmail.com` accounts have much lower daily SMTP sending limits (typically ~100–500/day depending on account age/reputation) than Google Workspace accounts (up to 2,000/day). Higher `delayBetweenSendsMs` values reduce the chance of `421` throttling.

---

## API Endpoints

| Method | Path | Description |
| --- | --- | --- |
| `GET` | `/api/config` | Returns saved config (with `pass` masked) |
| `POST` | `/api/config` | Saves configuration to `config.json` |
| `POST` | `/api/test-connection` | Verifies SMTP and IMAP login credentials |
| `GET` | `/api/events` | Server-Sent Events stream (`init`, `started`, `rowUpdate`, `progress`, `paused`, `resumed`, `stopped`, `dailyLimitExceeded`, `completed`, `error`) |
| `POST` | `/api/start` | Starts validation for a list of emails |
| `POST` | `/api/pause` | Pauses the active validation job |
| `POST` | `/api/resume` | Resumes a paused validation job |
| `POST` | `/api/stop` | Stops the active validation job |
| `GET` | `/api/export/status-only` | Downloads `status_column.txt` (1:1 order) |
| `GET` | `/api/export/csv` | Downloads `email_validation_results.csv` |

---

## Project Structure

```text
.
├── src/
│   └── validator.js         # Core SMTP/IMAP validator (pipelined & sequential engines)
├── public/
│   ├── index.html           # Web dashboard markup
│   ├── style.css            # Dark theme UI styles
│   └── app.js               # SSE client, table filtering, copy/export logic
├── server.js                # Express server, config persistence, SSE & API routes
├── cli.js                   # Command-line interface
├── start.bat                # Windows quick-start launcher
├── config.example.json      # Safe template for config.json
├── sample_emails.txt        # Example input list
├── package.json             # Project manifest & dependencies
└── README.md
```

---

## Dependencies

- [`express`](https://www.npmjs.com/package/express) — HTTP server & static hosting
- [`nodemailer`](https://www.npmjs.com/package/nodemailer) — Pooled Gmail SMTP client
- [`imapflow`](https://www.npmjs.com/package/imapflow) — Gmail IMAP client for bounce monitoring

---

## Disclaimer

This tool sends real email messages from your configured Gmail account. Use it responsibly, only with accounts you own, and in compliance with Google's Terms of Service and applicable email regulations.
