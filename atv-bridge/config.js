/**
 * config.js
 *
 * Central configuration resolved from environment variables, with safe
 * module-relative defaults.
 *
 * WHY module-relative and not "./": a relative path resolves against
 * process.cwd(), which under systemd / a Windows service / pm2 is NOT the
 * project directory (often "/" or C:\Windows\System32). Certs would then be
 * written somewhere the next boot can't find them, presenting as a phantom
 * "please re-pair" bug that works fine when launched by hand. Resolving
 * against import.meta.url makes the default cwd-independent.
 */

import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));

export const config = {
  // The Xiaomi TV's IP on the LAN. MUST be set (or rely on the default only
  // for local testing). A static DHCP reservation on the router is assumed.
  tvHost: process.env.ATV_HOST || "192.168.1.63",

  // Android TV Remote Protocol v2 ports. These are protocol constants; only
  // override if you know the device differs.
  pairingPort: Number(process.env.ATV_PAIRING_PORT) || 6467,
  remotePort: Number(process.env.ATV_REMOTE_PORT) || 6466,

  // Service name advertised during pairing. Cosmetic; shows on some TVs.
  serviceName: process.env.ATV_SERVICE_NAME || "atv-bridge",

  // HTTP port for Express (REST + static frontend + WS upgrade share this).
  httpPort: Number(process.env.ATV_HTTP_PORT) || 3000,

  // Where the TLS pairing certs are persisted. Default sits next to the
  // server source, NOT in cwd. Kept out of any likely git subdir.
  certPath:
    process.env.ATV_CERT_PATH || path.join(__dirname, "atv-cert.json"),

  // Supervisor / telemetry tuning.
  // The TV pings ~every 5s; absence of any traffic beyond this = "stale".
  staleAfterMs: Number(process.env.ATV_STALE_MS) || 15000,
  // Exponential backoff ceiling for the reconnect supervisor.
  backoffMaxMs: Number(process.env.ATV_BACKOFF_MAX_MS) || 30000,
  backoffStartMs: Number(process.env.ATV_BACKOFF_START_MS) || 1000,

  // In dev, Vite serves the UI and proxies here; in prod, Express serves
  // the built dist/. Only skip dist serving when explicitly in development.
  isProduction: process.env.NODE_ENV !== "development",

  // ── Auth ────────────────────────────────────────────────────────────────
  // Password for the dashboard login page. If unset, auth is skipped (with a
  // warning). Set both vars and restart the service to enable auth.
  dashboardPassword: process.env.DASHBOARD_PASSWORD || "",
  // HMAC secret for signing session cookies. Defaults to a derivation of the
  // password so you only need one env var; set explicitly for extra hardening.
  cookieSecret:
    process.env.COOKIE_SECRET ||
    (process.env.DASHBOARD_PASSWORD
      ? process.env.DASHBOARD_PASSWORD + "_atv_cookie"
      : ""),

  // ── ADB service API key ─────────────────────────────────────────────────
  // Shared secret the dashboard injects into the page and the atv-adb service
  // checks on every request. If unset, atv-adb runs without auth.
  adbApiKey: process.env.ADB_API_KEY || "",
};
