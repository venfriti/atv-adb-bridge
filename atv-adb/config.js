/**
 * config.js — ADB intent service
 *
 * This service is SEPARATE from the v2 bridge by design. It owns the fragile
 * ADB path (app launches, system shortcuts, text entry) so the durable v2
 * remote stays uncontaminated.
 *
 * SECURITY MODEL (non-negotiable): the HTTP API never accepts arbitrary
 * intent strings or shell commands. Callers send a *named key* only; the key
 * is looked up here and executed via execFile with an ARGUMENT ARRAY — never
 * a shell string. There is no string interpolation into a shell, so there is
 * no command-injection surface even though this runs `adb`.
 *
 * Each preset is one of two shapes:
 *   { type: "am",     args: [...] }  -> adb -s <dev> shell am start ...
 *   { type: "monkey", pkg: "..."  }  -> adb -s <dev> shell monkey -p <pkg> -c android.intent.category.LAUNCHER 1
 * The device target (-s <dev>) and the `adb` binary path are injected from
 * config, not from the request.
 */

import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));

export const config = {
  // TV's adb endpoint. Matches the address used by ws-scrcpy's udid.
  tvAdbAddr: process.env.ATV_ADB_ADDR || "192.168.1.63:5555",

  // Path to the adb binary. On Windows this is typically the platform-tools
  // adb.exe; override if it isn't on PATH.
  adbBin: process.env.ADB_BIN || "adb",

  // HTTP port for this service. The frontend's __ADB_BASE__ points here.
  httpPort: Number(process.env.ADB_HTTP_PORT) || 8090,

  // Connection supervisor (option ii): connect on start, reconnect with
  // backoff, cap at 30s, probe forever — mirrors the v2 bridge philosophy.
  backoffStartMs: Number(process.env.ADB_BACKOFF_START_MS) || 1000,
  backoffMaxMs: Number(process.env.ADB_BACKOFF_MAX_MS) || 30000,
  // How often to re-verify the device is still authorized/online.
  healthIntervalMs: Number(process.env.ADB_HEALTH_MS) || 5000,

  certPathNote: __dirname, // unused; kept for symmetry/debug

  // ── Auth ────────────────────────────────────────────────────────────────
  // Shared API key the dashboard sends in X-API-Key. Must match ADB_API_KEY
  // in atv-bridge. If unset, this service runs without auth (with a warning).
  adbApiKey: process.env.ADB_API_KEY || "",
};

/**
 * The intent presets. Derived verbatim from the commands you confirmed.
 * Edit here to correct a component path against your actual TV — this is the
 * single source of truth, and the only intents the API can ever run.
 *
 * Originals provided:
 *   settings : am start -a android.settings.SETTINGS
 *   stremio  : monkey -p com.stremio.one
 *   bluetooth: am start -n com.android.tv.settings/.accessories.AddAccessoryActivity
 *   spotify  : monkey -p com.spotify.tv.android
 *   youtube  : monkey -p com.google.android.youtube.tv
 *   netflix  : monkey -p com.netflix.ninja
 */
export const INTENTS = {
  settings: { type: "am", args: ["start", "-a", "android.settings.SETTINGS"] },
  bluetooth: {
    type: "am",
    args: ["start", "-n", "com.android.tv.settings/.accessories.AddAccessoryActivity"],
  },
  stremio: { type: "monkey", pkg: "com.stremio.one" },
  youtube: { type: "monkey", pkg: "com.google.android.youtube.tv" },
  spotify: { type: "monkey", pkg: "com.spotify.tv.android" },
  netflix: { type: "monkey", pkg: "com.netflix.ninja" },
};
