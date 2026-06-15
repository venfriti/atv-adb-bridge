# atv-adb

Standalone ADB intent service for the TV remote dashboard. It owns the
**fragile ADB path** — app launches, system shortcuts (Bluetooth/Settings),
and text entry — kept deliberately separate from the durable Protocol-v2
bridge (`atv-bridge`). The video feed is provided by **ws-scrcpy**, which runs
separately; this service does not touch it.

## Why this is separate

The v2 bridge survives TV reboots and never needs ADB. ADB-over-WiFi is more
capable (it can launch any app by package and inject text) but more fragile —
it drops when the TV reboots and may need re-authorizing. Splitting them means
a flaky ADB connection degrades only the apps/system/text zone of the
dashboard; the D-pad, power, volume, and media keys keep working over v2.

## What runs where

```
Dashboard (served by atv-bridge :3000)
  ├── ws://…:3000/ws        → v2 bridge (durable control + telemetry)
  ├── http://…:8090/*       → THIS service (apps, system, text)  ← atv-adb
  └── iframe http://…:8000  → ws-scrcpy (monitor-only video)
```

## Prerequisites

1. **adb** (Android platform-tools) installed and on PATH, or set `ADB_BIN`.
2. **ADB enabled on the TV**: Developer options → USB/Network debugging on,
   then once from a machine on the LAN:
   ```
   adb connect 192.168.1.63:5555
   ```
   Accept the authorization prompt on the TV. (The TV resets out of tcpip
   mode on reboot — this service re-runs `adb connect` automatically, but the
   first authorization is manual.)
3. **ws-scrcpy** for the video feed — installed and run separately (see below).

## Run

```bash
npm install
ATV_ADB_ADDR=192.168.1.63:5555 npm start   # service on :8090
```

Verify:
```bash
curl http://localhost:8090/health           # {"adbReachable":true,...} once connected
curl http://localhost:8090/api/tv/intents   # the allowed preset names
```

## Configuration

| Var | Default | Notes |
|-----|---------|-------|
| `ATV_ADB_ADDR` | `192.168.1.63:5555` | TV's adb endpoint; matches ws-scrcpy udid. |
| `ADB_BIN` | `adb` | Path to adb binary (set if not on PATH). |
| `ADB_HTTP_PORT` | `8090` | This service's port. |
| `ADB_ALLOWED_ORIGINS` | `localhost:3000,localhost:5173` | CORS origins (dashboard prod/dev). |
| `ADB_BACKOFF_MAX_MS` | `30000` | Reconnect backoff ceiling. |

## Endpoints

- `GET /health` → `{ adbReachable }` — the dashboard's ADB light reads this.
- `GET /api/tv/intents` → allowed preset names.
- `POST /api/tv/intent` `{ "intent": "netflix" }` → runs a named preset.
- `POST /api/tv/text` `{ "text": "the wire" }` → `adb shell input text`.

### Intent presets

Defined in `config.js` (the only intents the API can run). From your TV:

| Name | Command shape |
|------|---------------|
| `settings` | `am start -a android.settings.SETTINGS` |
| `bluetooth` | `am start -n com.android.tv.settings/.accessories.AddAccessoryActivity` |
| `stremio` | `monkey -p com.stremio.one` |
| `youtube` | `monkey -p com.google.android.youtube.tv` |
| `spotify` | `monkey -p com.spotify.tv.android` |
| `netflix` | `monkey -p com.netflix.ninja` |

If one is wrong for your build, edit `config.js` — it's the single source of
truth. Find the right component with `adb shell dumpsys window | grep -i focus`
while the app is open, or `adb logcat` while launching manually.

## Security

The API never accepts arbitrary intents or shell strings. Callers send a
**named key**; it's looked up in `config.js` and run via `execFile` with an
**argument array** — no shell, no interpolation, no injection surface. A
request like `{"intent":"x;rm -rf /"}` simply fails the name lookup with 400.
Text goes to `adb shell input text` as a single argv element for the same
reason. CORS is restricted to the dashboard origins. Trusted-LAN tool — do not
expose to the public internet.

## Running ws-scrcpy (the video feed)

This service does **not** build or bundle ws-scrcpy. Run it separately:

```bash
# easiest: the published image
docker run --rm -p 8000:8000 -e WS_SCRCPY_PORT=8000 \
  --add-host host.docker.internal:host-gateway \
  ghcr.io/sofakingfourfun/ws-scrcpy:latest
# or from source: github.com/NetrisTV/ws-scrcpy  (npm i && npm start)
```

ws-scrcpy connects to the same `adb` device. The dashboard embeds it read-only
(`pointer-events: none`); all control still goes through v2/this service, so
the feed never needs to handle input.

## Limitations (be aware)

- **Text entry** uses `adb shell input text`, which encodes spaces as `%s`.
  Some characters (quotes, unicode, emoji) may not transmit reliably — this is
  an `input text` limitation, not a bug here. Plain ASCII search terms work.
- **First authorization is manual.** Auto-reconnect handles reboots after the
  TV has authorized this host once; a factory reset re-triggers the prompt.
- `monkey` launches an app to its default entry — it does not deep-link to a
  specific title or screen.

## Install as a Windows service (optional, alongside atv-bridge)

Same pattern as the bridge — `node-windows`, delayed-auto start. Use a distinct
service name (`atv-adb`) so both can autostart on the Legion. Set `ATV_ADB_ADDR`
and `ADB_BIN` in the service env. (adb must be installed system-wide so the
SYSTEM account can find it; set `ADB_BIN` to the full `adb.exe` path.)
