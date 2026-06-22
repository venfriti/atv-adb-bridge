/**
 * auth.js
 *
 * Cookie-based session auth. Sessions are a signed timestamp:
 *   <unix-ms>.<hmac-sha256(unix-ms, COOKIE_SECRET)>
 *
 * No session store. The server re-validates the signature and age on every
 * request. TTL is one week — enforced both by Max-Age on the cookie and by
 * the server-side age check, so a stolen cookie expires even if the browser
 * doesn't honour Max-Age.
 *
 * If DASHBOARD_PASSWORD is not set the middleware is a no-op and a warning
 * is logged. Set the env var and restart to enable auth.
 */

import { createHmac, timingSafeEqual } from "node:crypto";

const SESSION_TTL_MS = 7 * 24 * 60 * 60 * 1000; // 1 week
const SESSION_TTL_SECS = Math.floor(SESSION_TTL_MS / 1000);
const COOKIE_NAME = "atv_session";

// ── Primitives ──────────────────────────────────────────────────────────────

function sign(secret, value) {
  return createHmac("sha256", secret).update(value).digest("hex");
}

function parseCookies(header) {
  const out = {};
  if (!header) return out;
  for (const part of header.split(";")) {
    const idx = part.indexOf("=");
    if (idx === -1) continue;
    out[part.slice(0, idx).trim()] = decodeURIComponent(part.slice(idx + 1).trim());
  }
  return out;
}

function safeEqual(a, b) {
  // timingSafeEqual requires equal-length buffers.
  try {
    const ba = Buffer.from(a, "hex");
    const bb = Buffer.from(b, "hex");
    if (ba.length !== bb.length || ba.length === 0) return false;
    return timingSafeEqual(ba, bb);
  } catch {
    return false;
  }
}

// ── Session token ───────────────────────────────────────────────────────────

export function makeToken(secret) {
  const ts = Date.now().toString();
  return `${ts}.${sign(secret, ts)}`;
}

export function isValidToken(cookieHeader, secret) {
  const value = parseCookies(cookieHeader)[COOKIE_NAME];
  if (!value) return false;
  const dot = value.indexOf(".");
  if (dot === -1) return false;
  const ts = value.slice(0, dot);
  const sig = value.slice(dot + 1);
  if (Date.now() - Number(ts) > SESSION_TTL_MS) return false;
  return safeEqual(sig, sign(secret, ts));
}

// ── Cookie helpers ──────────────────────────────────────────────────────────

export function setSessionCookie(res, secret) {
  const token = makeToken(secret);
  // No Secure flag — this service runs over plain HTTP on the LAN.
  res.setHeader(
    "Set-Cookie",
    `${COOKIE_NAME}=${token}; HttpOnly; SameSite=Strict; Path=/; Max-Age=${SESSION_TTL_SECS}`
  );
}

export function clearSessionCookie(res) {
  res.setHeader(
    "Set-Cookie",
    `${COOKIE_NAME}=; HttpOnly; SameSite=Strict; Path=/; Max-Age=0`
  );
}

// ── Middleware ──────────────────────────────────────────────────────────────

export function authMiddleware(password, secret) {
  if (!password) {
    console.warn(
      "[auth] DASHBOARD_PASSWORD is not set — dashboard is unprotected. " +
      "Set the env var and restart to enable auth."
    );
    return (_req, _res, next) => next();
  }
  return (req, res, next) => {
    if (isValidToken(req.headers.cookie, secret)) return next();
    // JSON / API callers get 401; browser navigations get a login redirect.
    const isApi =
      req.path.startsWith("/api") ||
      req.headers.accept?.includes("application/json");
    if (isApi) return res.status(401).json({ error: "unauthorized" });
    res.redirect(`/login?next=${encodeURIComponent(req.path)}`);
  };
}

// ── Login page ──────────────────────────────────────────────────────────────

function esc(s) {
  return String(s).replace(/[&<>"']/g, (c) =>
    ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c])
  );
}

export function loginPage({ error = "", next = "/" } = {}) {
  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="UTF-8"/>
  <meta name="viewport" content="width=device-width,initial-scale=1,maximum-scale=1"/>
  <title>TV Remote · Sign in</title>
  <link rel="preconnect" href="https://fonts.googleapis.com" />
  <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin />
  <link href="https://fonts.googleapis.com/css2?family=IBM+Plex+Mono:wght@400;600&family=Libre+Baskerville:ital,wght@0,400;1,400&display=swap" rel="stylesheet" />
  <style>
    *, *::before, *::after { box-sizing: border-box; margin: 0; padding: 0; }
    body {
      background: #100e0b; color: #e8ddc8;
      font-family: 'IBM Plex Mono', ui-monospace, monospace;
      display: flex; align-items: center; justify-content: center;
      min-height: 100svh; padding: 24px;
    }
    .wordmark {
      font-family: 'Libre Baskerville', Georgia, serif;
      font-size: 1.1rem; font-weight: 400; color: #e8ddc8;
    }
    .wordmark em { color: #c8922a; font-style: italic; }
    .card {
      background: #1e1b16; border: 1px solid #3a3428; border-radius: 12px;
      padding: 36px 32px; width: min(360px, 100%);
      display: flex; flex-direction: column; gap: 20px;
    }
    .field { display: flex; flex-direction: column; gap: 8px; }
    label { font-size: .72rem; letter-spacing: .08em; color: #9a8e7a; }
    input[type="password"] {
      padding: 10px 14px; width: 100%;
      background: #1a1714; border: 1px solid #3a3428;
      border-radius: 6px; color: #e8ddc8;
      font-family: inherit; font-size: .95rem;
      outline: none; transition: border-color .15s;
    }
    input[type="password"]:focus { border-color: #c8922a; }
    button {
      padding: 10px 0; background: #c8922a; color: #100e0b; border: none;
      border-radius: 999px; font-family: inherit; font-size: .78rem;
      font-weight: 600; letter-spacing: .06em;
      cursor: pointer; transition: background .15s; margin-top: 4px;
    }
    button:hover { background: #d8a240; }
    .err { color: #c06050; font-size: .78rem; letter-spacing: .02em; }
  </style>
</head>
<body>
  <div class="card">
    <div class="wordmark">remote<em>.</em></div>
    ${error ? `<p class="err">${esc(error)}</p>` : ""}
    <form method="POST" action="/login">
      <input type="hidden" name="next" value="${esc(next)}"/>
      <div class="field">
        <label for="pw">Password</label>
        <input id="pw" name="password" type="password"
               autofocus autocomplete="current-password"/>
      </div>
      <button type="submit">Sign in</button>
    </form>
  </div>
</body>
</html>`;
}
