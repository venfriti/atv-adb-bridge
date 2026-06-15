# atv-bridge

Local middleware that bridges a web dashboard to a Xiaomi Android TV
(MiTV-AFKR0, Android 11) over the **Android TV Remote Protocol v2** — no ADB.
Express handles the pairing REST flow and serves the UI; a raw `ws` server
carries real-time remote commands; the connection survives reboots via a
persisted TLS cert and a self-healing supervisor.

## Architecture

```
Browser dashboard (React)
   │  REST /api/tv/*   (pairing, status)
   │  WebSocket /ws    (commands + 5-state telemetry)
   ▼
Express + ws  ──────────────  tvController (singleton)
                                 │  androidtv-remote (AndroidRemote)
                                 │    pairing TLS  :6467
                                 │    remote  TLS  :6466
                                 ▼
                            Xiaomi Android TV
```

- **`config.js`** — env-driven config; cert path resolves against the module
  dir, not `cwd`, so it's correct under the Windows service (where `cwd` is
  `System32`).
- **`tvController.js`** — one `AndroidRemote` instance; pairing bridge; cert
  persistence (`0600`); 5-state telemetry; exponential-backoff supervisor.
- **`routes.js`** — pairing REST (`/initiate`, `/verify`), `/status`,
  `/commands`, `/reconnect`.
- **`index.js`** — Express + ws wiring, state broadcast, prod static serving.
- **`web/`** — React (Vite). `tvSocket.js` is framework-agnostic transport;
  `useTV.js` is the only React seam.

### Connection states

`pairing` · `connected` · `stale` (no TV traffic >15s) · `offline`
(supervisor retrying) · `unpaired` (cert rejected — re-pair needed).

The library has **no disconnect event**; `stale` is derived from the TV's
~5s heartbeat going quiet. The library also gives up silently when the TV is
fully powered off (`EHOSTDOWN`); the supervisor owns the whole instance and
re-connects from the saved cert with backoff capped at 30s, probing forever,
so the dashboard recovers on its own when the TV boots again.

## Configuration (env vars)

| Var | Default | Notes |
|-----|---------|-------|
| `ATV_HOST` | `192.168.1.63` | TV's IP. Use a **static DHCP reservation**. |
| `ATV_HTTP_PORT` | `3000` | REST + UI + WS share this. |
| `ATV_CERT_PATH` | module dir / `C:\ProgramData\atv-bridge\atv-cert.json` (service) | TLS cert store. |
| `ATV_STALE_MS` | `15000` | Heartbeat-silence threshold. |
| `ATV_BACKOFF_MAX_MS` | `30000` | Reconnect backoff ceiling. |

## Run — development

Two processes. Vite serves the UI with HMR and proxies `/api` + `/ws` to
Express, so URLs are identical in dev and prod.

```bash
npm install
ATV_HOST=192.168.1.63 npm run dev:server   # Express on :3000
npm run dev:web                            # Vite on :5173  → open this
```

## Run — production (manual)

```bash
npm install
npm run build                 # emits dist/
ATV_HOST=192.168.1.63 npm start   # NODE_ENV=production, serves dist/ on :3000
```

## Install as a Windows service (the Legion)

Real SCM-managed service, same model as filedrop, with `DelayedAutoStart`.

```powershell
npm install
npm run build
npm install node-windows --no-save
# edit ATV_HOST inside install-service.js (or set it in the shell)
#   then, from an ELEVATED prompt:
node install-service.js
```

Manage it:

```powershell
sc query atv-bridge
net stop atv-bridge
net start atv-bridge
node uninstall-service.js   # elevated
```

The OS layer keeps the **process** alive (boot, crash-restart). The in-process
supervisor keeps the **TV connection** alive (drops, power-off). Two layers,
each its own job. Note `3000` (bridge) and `5743` (filedrop) don't collide.

## Pairing

1. Open the dashboard → **Pair** tab → **Start pairing**.
2. A 6-character code shows on the TV. Type it **exactly as displayed**
   (it includes letters; the protocol uses the first byte as a checksum —
   don't strip anything).
3. **Finish pairing.** The cert is written and the connection goes live.
   It persists across TV and server reboots.

## Apps

App buttons use `sendAppLink(url)` — **deep-links, not package names**. The
correct link can vary per app version / TV build. If one is wrong the TV
emits an error (shown as a toast). Fix by editing `ALLOWED_APP_LINKS` in
`tvController.js` and `APPS` in `web/src/commands.js`.

## Security

This is a **trusted-LAN tool with no auth**, by design. The TLS private key
is stored as plaintext PEM (mode `0600`); anyone who can read that file can
impersonate this remote until you unpair on the TV. Do not expose this
service to the public internet.

## Troubleshooting

- **Stuck `offline`** — TV reachable? `ping` the IP; confirm `ATV_HOST`. The
  supervisor keeps retrying every ≤30s.
- **`unpaired`** — cert rejected or missing; re-pair from the Pair tab.
- **Pairing never shows a code** — TV off or wrong IP; `/initiate` times out
  after 15s. Retry with the TV awake.
- **Service not running after reboot** — confirm delayed-auto:
  `sc qc atv-bridge` should show `DELAYED`. Re-apply:
  `sc config atv-bridge start= delayed-auto`.
```
