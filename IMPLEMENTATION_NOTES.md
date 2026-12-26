# iYojana CRM — Enhancement & Integration Notes

## 1. Simplified Environment Variables (`.env.example`)
Only **5 variables** remain in `.env.example` (no WhatsApp, Ollama, SMS, SMTP, or manual Google Client ID/Secret prompts):
- `GEMINI_API_KEY` *(auto-injected by AI Studio; optional — core CRM runs deterministically without it)*
- `APP_URL` *(auto-injected by AI Studio; used for public meeting-reschedule links)*
- `SESSION_SECRET` *(recommended for production: persistent HMAC-SHA256 session signing)*
- `INSURANCE_VAULT_KEY` *(recommended for production: persistent AES-256-GCM encryption for sensitive insurance fields)*
- `ADMIN_PASSCODE` *(optional extra admin passcode lock before sharing externally)*

Optional integrations (`OLLAMA_*`, `WHATSAPP_API_TOKEN`/`WHATSAPP_PHONE_NUMBER_ID`, `SMTP_*`, `SMS_GATEWAY_API_KEY`) remain safely disabled in code with honest status indicators and never block CRM startup.

## 2. Google Workspace Integration (Gmail & Google Calendar)
- **Single OAuth Configuration:** Uses client-side Firebase Auth + Google Workspace OAuth (`firebase-applet-config.json`) provisioned via the built-in setup card — avoiding `redirect_uri_mismatch` on dynamic Cloud Run preview URLs.
- **Minimum Least-Privilege Scopes:**
  - `https://www.googleapis.com/auth/userinfo.email` *(enforces employee-to-Google-account ownership match)*
  - `https://www.googleapis.com/auth/gmail.send` *(send greetings & follow-ups after explicit confirmation)*
  - `https://www.googleapis.com/auth/gmail.readonly` *(owner-only client thread metadata association)*
  - `https://www.googleapis.com/auth/calendar.events` *(read upcoming events, create/update/cancel follow-up & birthday reminders after explicit confirmation)*
- **Preconfigured Employee Accounts (`Settings → Integrations → Google Accounts`):**
  - `EMP-08` — Amit Adkar (`amitadkhar123@gmail.com`, Admin)
  - `EMP-03` — Supriya Rajan Kubal (`supriyaa@iyojana.com`, Admin)
  - `EMP-07` — Aditya Hirve (`adityahirve95@gmail.com`, Advisor)
  - `EMP-04` — Devashree Naik (`naikdevashree22@gmail.com`, Advisor)
- **Privacy & Security Guarantees:**
  - No account is auto-authenticated; each employee individually signs in with their own Google account.
  - Access tokens live strictly in JS memory during the active session (never persisted in `localStorage`, `sessionStorage`, or SQLite).
  - Admins see connection health, last sync times, sync errors, and account-mapping controls — **never** another employee's private Gmail messages or Calendar event contents.
  - Every mutating Gmail/Calendar action requires an explicit confirmation modal.
  - Duplicate Google Calendar birthday reminders are prevented via `google_event_links.dedupe_key`.

## 3. What Works Immediately vs. What Needs Setup
| Feature | Status Right Now | Notes |
|---|---|---|
| Client 360° Multi-Product Basket (Add/Edit + History) | Ready immediately | Includes duplicate folio/policy warning & change history. |
| 6-Factor Risk Appetite Assessment | Ready immediately | Transparent Conservative/Moderate/Aggressive scoring, liquidity cap, reassessment history. |
| Intelligent SIP Planner + 3 Scenarios + PDF | Ready immediately | Linked directly to scored Risk Assessment; clearly labeled non-guaranteed. |
| WhatsApp Click-to-Chat (`wa.me`) & Templates | Ready immediately | Manual send deep link; zero API cost; logs honestly as manual send. |
| Official WhatsApp Business API Automation | Disabled (Optional) | Requires approved Meta Business API credentials (`WHATSAPP_API_TOKEN`, `WHATSAPP_PHONE_NUMBER_ID`). |
| Birthday Reminders & Notification Centre | Ready immediately | Uses existing leap-year-safe logic, advance lead days & dedupe keys. |
| Live Gmail Send/Read & Google Calendar CRUD | Requires OAuth setup confirmation | Approve the **Gmail and Google Calendar** setup card, then each employee signs in from Settings. |

## 4. Database Backup Note
The previously truncated/corrupted local SQLite snapshot (`data/iyojana_crm.db` + incomplete WAL) was safely archived to `data/corrupted_backup_20261226/` so a clean valid v9 SQLite database initializes cleanly on startup.
