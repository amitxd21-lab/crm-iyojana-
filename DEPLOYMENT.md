# iYojana CRM — Deployment & Operations Guide

## 1. Architecture Summary

iYojana CRM runs as a single Node.js service (`server.ts`) serving both:
- Express REST API routes (`/api/*`) backed by SQLite (`node:sqlite`, database file `./data/iyojana_crm.sqlite` by default).
- Compiled React SPA static assets from `dist/` when `NODE_ENV=production` (`vite.middlewares` in development).

Node.js **22+** is required so built-in `node:sqlite` and `node:crypto` (`scrypt`) are available without native C++ addon compilation (`better-sqlite3` is not needed).

---

## 2. Production Build & Start Commands

```bash
npm install
npm run lint
npm run build
NODE_ENV=production npm start
```

> **Note on `npm start`**: `package.json` configures `"start": "node server.ts"` (using Node's native TypeScript execution / `tsx` dev runner). If targeting an older Node runtime that does not strip TypeScript natively, run `npx tsx server.ts` with `NODE_ENV=production`.

---

## 3. Environment Variables

Configure these strictly on the server (never expose secrets with a `VITE_` prefix):

| Variable | Required | Purpose |
| :--- | :--- | :--- |
| `PORT` | Optional (default `3000`) | HTTP server port |
| `NODE_ENV` | `production` in prod | Serves built `dist/` bundle instead of Vite dev server |
| `GEMINI_API_KEY` | Optional | Enables Gemini responses in the AI Operations Assistant (`/api/ai/agent`) |
| `OLLAMA_BASE_URL` | Optional | Optional local/LAN Ollama HTTP fallback (validated by server allowlist) |
| `OLLAMA_MODEL` | Optional (`llama3.2`) | Ollama model name when `OLLAMA_BASE_URL` is configured |
| `SESSION_SECRET` | Recommended in prod | Secret for server token/vault entropy |
| `INSURANCE_VAULT_KEY` | Recommended in prod | 32-byte key / passphrase for AES-256-GCM sensitive insurance field vaulting |
| `ADMIN_PASSCODE` | Optional | Server-side Admin reset helper |

---

## 4. Hosting Options & Critical SQLite Persistence Warning

### Ephemeral Filesystems on Free PaaS Tiers
Most free cloud PaaS tiers (such as **Render Free Web Services**, **Railway Trial**, **Heroku Dynos**, or stateless **Cloud Run** containers without mounted volumes) wipe their local container disk on every redeploy, sleep/wake cycle, or container restart. Because iYojana CRM stores all client, lead, insurance, auth credential, and audit records in a local SQLite file (`./data/iyojana_crm.sqlite`), **deploying to an ephemeral container filesystem without a persistent volume will reset database changes after restart**.

### Recommended Free / Low-Cost Persistent Setups

1. **Office / Self-Hosted Always-On Machine or Mini-PC (Zero Cloud Cost)**:
   - Run `NODE_ENV=production` on an internal Windows/Linux/macOS office workstation or LAN server.
   - Expose securely to the 3 advisors over Tailscale / WireGuard VPN or Cloudflare Tunnel.
   - Schedule daily automated copies of `./data/iyojana_crm.sqlite` (and `.sqlite-wal` / `.sqlite-shm` via `sqlite3 .backup` or quiet-hour copy) to encrypted cloud/USB backup.
2. **Fly.io or Render with a Persistent Disk Volume**:
   - Mount a persistent volume at `/app/data` (or point `IYJ_DB_PATH` / working `data/` directory to the mounted persistent disk) so SQLite survives deploys and restarts.
3. **VPS (Oracle Cloud Always-Free ARM/AMD VM, Hetzner, DigitalOcean)**:
   - Run behind Caddy/Nginx with automatic HTTPS (`Let's Encrypt`) and `systemd` process supervision.

---

## 5. First-Time Production Security Checklist

1. Start the server and open the web app.
2. Click **Claim / Set Passwords** in the header (or complete the first-run setup prompt) to assign strong individual passwords for:
   - `EMP-03` (**Supriya Rajan Kubal** — Principal Advisor / Admin)
   - `EMP-07` (**Aditya Pramod Pendse** — Senior Relationship Manager / Advisor)
   - `EMP-04` (**Devashree Naik** — Relationship Manager / Advisor)
3. Once the first password is set, passwordless `/api/session` switching is automatically locked (`401 Unauthorized` without a valid Bearer token).
4. Review **Masters & Settings → Team Visibility** (`sharedTeamVisibility` defaults to `false`). Keep `false` for strict per-advisor portfolio isolation, or toggle `true` when management approves team-wide visibility.
5. Periodically verify backups of `./data/iyojana_crm.sqlite` before importing bulk `.xlsx` workbooks or upgrading schema migrations.
