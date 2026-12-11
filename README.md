# ATV Remote Dashboard

[![CI](https://github.com/venfriti/atv-adb-bridge/actions/workflows/ci.yml/badge.svg)](https://github.com/venfriti/atv-adb-bridge/actions/workflows/ci.yml)

A self-hosted browser-based remote for a **Xiaomi Android TV (MiTV-AFKR0, Android 11)**, running entirely on the local network. Three Windows services work together to produce a single dashboard at `http://localhost:5742`.

```
Browser  ──── localhost:5742 ────────────►  atv-bridge   (atvbridge.exe)
              └── WebSocket /ws                │ Android TV Remote Protocol v2 (TLS :6466/:6467)
              └── REST /api/tv/*               │
                                               ▼
              localhost:8090 ──────────►  atv-adb              Xiaomi Android TV
              └── POST /api/tv/intent          │ ADB-over-WiFi :5555         192.168.1.63
              └── POST /api/tv/text            │
              └── GET  /health                 ▼

              iframe :8000 ────────────►  ws-scrcpy    (wsscrcpy.exe)
                                               │ scrcpy WebSocket (H.264 stream)
                                               ▼
```

## Setup & Verification

Requires Node.js `>=18`.

```bash
# Dashboard server + React UI (atv-bridge)
cd atv-bridge && npm ci && npm test && npm run build

# Isolated ADB intent proxy (atv-adb)
cd ../atv-adb && npm ci && npm test
```

## Selected Merged PRs

**PR:** [`venfriti/atv-adb-bridge#1`](https://github.com/venfriti/atv-adb-bridge/pull/1) — Add Node/Vite CI pipeline and zero-dependency invariant tests for ADB allowlist and TLS cert resolution
- **Root Cause:** Neither service in the monorepo had automated checks guarding server syntax, React/Vite production bundling, or the two core security/reliability invariants: zero-shell-metacharacter allowlisted ADB presets (`atv-adb/config.js`) and cwd-independent TLS cert path resolution (`atv-bridge/config.js`).
- **Integration Point:** Added zero-dependency `node:test` suites (`atv-adb/config.test.js`, `atv-bridge/config.test.js`) and `.github/workflows/ci.yml` verifying both packages in a single cached pipeline without introducing external test-framework bloat to either lockfile.
- **Blast Radius:** Runtime transport (`tvController.js`, `adbManager.js`) and both `package-lock.json` files remain untouched; changes are scoped to test files, `"test"` scripts, CI workflow, and documentation.
- **Verification:** 4/4 `node --test` assertions pass locally and in GitHub Actions alongside `node --check` on all backend entrypoints and `vite build` for the React UI (enforced via `main` branch protection).

---

## What's in this repo

### `atv-bridge/` — dashboard server (port 5742)

The main service. It does two things: serve the React web UI and maintain a persistent connection to the TV over the **Android TV Remote Protocol v2** (the same protocol the Google Home app uses — TLS, certificate-based, survives reboots).

**What it controls directly (v2 protocol):**
- All D-pad, navigation, back, home keys
- Media play/pause, next, previous
- Volume up/down, mute
- Power

**What it delegates:**
- App launching and text input → `atv-adb` (port 8090)
- Live video feed → `ws-scrcpy` iframe (port 8000)

The v2 path is the durable one — it reconnects automatically with exponential backoff (cap 30s) and works even when ADB is unavailable. The connection state machine has five states: `pairing · connected · stale · offline · unpaired`. `stale` is detected by the TV's ~5-second heartbeat going quiet (the underlying library has no disconnect event, so silence is the signal).

Pairing writes a TLS certificate to disk. Once paired, the cert persists across TV and laptop reboots — you only pair once unless the TV does a factory reset.

**Key files:**
- `tvController.js` — singleton `AndroidRemote` instance, pairing, cert persistence, supervisor
- `routes.js` — REST endpoints (`/initiate`, `/verify`, `/status`, `/commands`, `/reconnect`)
- `index.js` — Express + WebSocket wiring, state broadcast to all clients
- `web/` — React (Vite). `useTV.js` is the only React hook that touches the transport

---

### `atv-adb/` — ADB service (port 8090)

A deliberately thin, deliberatley separate ADB-over-WiFi proxy. It handles the **fragile path**: app launching via `am start` / `monkey`, system shortcuts, and text injection via `adb shell input text`. Kept separate so an unstable ADB connection degrades only the apps/system/text zone of the dashboard — the d-pad and media controls keep working over v2 without caring.

The service auto-reconnects after TV reboots (re-runs `adb connect`) but the first authorization requires physical action on the TV (accept the "Allow USB debugging" prompt). After that, it's automatic.

**Endpoints:**
- `GET /health` → `{ adbReachable }` — the dashboard's ADB indicator reads this
- `POST /api/tv/intent` `{ "intent": "netflix" }` → named preset lookup → `execFile`
- `POST /api/tv/text` `{ "text": "search term" }` → `adb shell input text`

All intents are named presets defined in `config.js` — the API never accepts arbitrary shell strings. Injection surface is zero.

**Preset commands defined:**

| Name | What it runs |
|------|--------------|
| `settings` | `am start -a android.settings.SETTINGS` |
| `bluetooth` | `am start -n com.android.tv.settings/.accessories.AddAccessoryActivity` |
| `stremio` | `monkey -p com.stremio.one` |
| `youtube` | `monkey -p com.google.android.youtube.tv` |
| `spotify` | `monkey -p com.spotify.tv.android` |
| `netflix` | `monkey -p com.netflix.ninja` |

---

### `ws-scrcpy/` (sibling repo, `../ws-scrcpy`) — video feed (port 8000)

A [fork of ws-scrcpy](https://github.com/NetrisTV/ws-scrcpy) that streams H.264 video from the TV to the browser via WebSocket. It runs the scrcpy server JAR on the TV over ADB and decodes the stream in the browser using the MSE player (HTML5 `<video>` + MediaSource API, hardware-accelerated where available).

In this setup it is **display-only** — control buttons are hidden, touch events are unused, all TV control goes through v2 or ADB. The stream is embedded as a single always-mounted `<iframe>` in the dashboard.

**Stream resolution:** negotiated at `window.screen.width × window.screen.height` (your monitor's resolution, e.g. 1920×1080), not the iframe's display size. The browser downsamples for the thumbnail view.

---

## The iframe architecture

A single `position: fixed` iframe lives in the DOM at all times at the theater-content div's pixel dimensions. When the feed is in **thumbnail mode**, a CSS `transform: translate(…) scale(…)` shrinks it visually into the feed-box — the iframe itself never changes size and the WebSocket stream never reconnects. When the user expands to **theater mode**, the transform is removed and the iframe snaps to full size.

```
Collapsed (thumbnail):             Expanded (theater):
┌──────────────────────────┐       ┌──────────────────────────┐
│  theater-content (hidden)│       │  theater-modal-frame     │
│  ┌────────────────────┐  │       │  ┌──────────────────────┐│
│  │ iframe (full size) │  │  →    │  │ iframe (full size)   ││
│  │ CSS scaled to      │  │       │  │ no transform         ││
│  │ feed-box thumbnail │  │       │  └──────────────────────┘│
│  └────────────────────┘  │       └──────────────────────────┘
└──────────────────────────┘
```

This avoids reconnection lag, stream interruption, and resolution negotiation on every expand/collapse.

On mobile (< 768px), the desktop two-column layout is replaced by a tab bar. The iframe parks off-screen (`translateX(-9999px)`) when collapsed on mobile since there is no feed-box thumbnail in the mobile layout — the stream stays live.

---

## Services (Windows)

All three run as Windows SCM services with `DelayedAutoStart`.

| Service name | Port | Manages |
|---|---|---|
| `atvbridge.exe` | 5742 | Dashboard + v2 protocol |
| `atvadb.exe` | 8090 | ADB intents + text |
| `wsscrcpy.exe` | 8000 | Video stream |

Manage them (elevated PowerShell):
```powershell
sc query atvbridge.exe
net stop atvbridge.exe && net start atvbridge.exe

sc query wsscrcpy.exe
net stop wsscrcpy.exe && net start wsscrcpy.exe
```

---

## First-time setup

### 1. Install atv-bridge

```powershell
cd atv-bridge
npm install
npm run build          # builds web/dist/
# edit ATV_HOST and ATV_HTTP_PORT in install-service.js, then elevated:
npm install node-windows --no-save
node install-service.js
```

### 2. Install atv-adb

```powershell
cd atv-adb
npm install
# edit ATV_ADB_ADDR and ADB_HTTP_PORT in install-service.js, then elevated:
npm install node-windows --no-save
node install-service.js
```

### 3. Install ws-scrcpy

```powershell
cd ..\ws-scrcpy
npm install
npm run dist           # builds dist/
# edit the service env in install-service.js (WS_SCRCPY_PORT=8000), then elevated:
npm install node-windows --no-save
node install-service.js
```

### 4. Pair with the TV

1. Open `http://localhost:5742`
2. Click **Pair** → **Start pairing**
3. A 6-character code appears on the TV screen — enter it exactly (it includes letters)
4. **Finish pairing** — done. The cert persists forever.

### 5. Authorize ADB

With the TV on, once:
```powershell
adb connect 192.168.1.63:5555
```
Accept the "Allow USB debugging?" prompt on the TV. The service reconnects automatically after this.

---

## Development

Two processes for atv-bridge (Vite proxies `/api` and `/ws` to Express so the URL is identical in dev and prod):

```bash
cd atv-bridge
npm run dev:server   # Express on :5742
npm run dev:web      # Vite on :5173 — open this
```

After changing `web/src/`:
```bash
npm run build        # rebuilds web/dist/
# then restart atvbridge.exe service to serve new files
```

After changing `ws-scrcpy/src/`:
```bash
cd ../ws-scrcpy
npm run dist
# then restart wsscrcpy.exe service
```

---

## Configuration

### atv-bridge env vars

| Var | Default | Notes |
|-----|---------|-------|
| `ATV_HOST` | `192.168.1.63` | TV's IP — use a static DHCP reservation |
| `ATV_HTTP_PORT` | `5742` | REST + UI + WebSocket |
| `ATV_CERT_PATH` | `C:\ProgramData\atv-bridge\atv-cert.json` | Pairing cert |
| `ATV_STALE_MS` | `15000` | Heartbeat silence before marking connection stale |
| `ATV_BACKOFF_MAX_MS` | `30000` | Reconnect backoff ceiling |

### atv-adb env vars

| Var | Default | Notes |
|-----|---------|-------|
| `ATV_ADB_ADDR` | `192.168.1.63:5555` | TV's ADB endpoint |
| `ADB_BIN` | `adb` | Full path to adb.exe if not on PATH |
| `ADB_HTTP_PORT` | `8090` | This service's port |
| `ADB_BACKOFF_MAX_MS` | `30000` | Reconnect backoff ceiling |

---

## Troubleshooting

**Dashboard shows `offline`** — TV unreachable; `ping 192.168.1.63`. The supervisor keeps retrying every ≤30s on its own.

**Dashboard shows `unpaired`** — cert rejected or missing. Re-pair from the Pair tab.

**Pairing never shows a code on the TV** — TV is off or wrong IP. `/initiate` times out after 15s. Wake the TV and retry.

**ADB indicator stays red** — run `adb connect 192.168.1.63:5555` manually; the TV may need to accept a new authorization (after reboot, the service reconnects but may need you to `adb connect` once if TCP mode was lost).

**Service not autostarting after reboot** — confirm delayed-auto:
```powershell
sc qc atvbridge.exe   # should show START_TYPE = DELAYED_AUTO_START
# if not:
sc config atvbridge.exe start= delayed-auto
```

**Video feed is black / not loading** — check `wsscrcpy.exe` is running (`sc query wsscrcpy.exe`). Hard-refresh the dashboard (Ctrl+Shift+R). The TV must be on and ADB connected for ws-scrcpy to negotiate the stream.

---

## Security

Trusted-LAN tool with no authentication, by design. Do not expose any of the three ports to the public internet. The v2 TLS private key is stored as plaintext JSON (mode `0600`); anyone who can read that file can impersonate this remote until you unpair on the TV. The ADB service accepts only named preset intents — no arbitrary shell execution.
