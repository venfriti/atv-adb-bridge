/**
 * index.js
 *
 * Entry point. Wires:
 *   - Express: REST pairing routes under /api/tv, JSON body parsing.
 *   - Auth: password-protected login page, HMAC-signed session cookie (1 week).
 *     Set DASHBOARD_PASSWORD (and optionally COOKIE_SECRET, ADB_API_KEY) in the
 *     service environment to enable. Without DASHBOARD_PASSWORD the dashboard
 *     runs unprotected with a console warning.
 *   - In production: serves the built Vite frontend from dist/ with the
 *     ADB_API_KEY injected at serve time (replaces {{ADB_API_KEY}} placeholder).
 *     In development: Vite runs separately and proxies here.
 *   - ws: a WebSocket server sharing the same HTTP server. Clients receive
 *     the 5-state snapshot on connect and on every change, and send remote
 *     commands as JSON: { type: "key", id: "DPAD_UP" } or
 *     { type: "app", id: "youtube" }.
 *   - The tvController singleton starts supervised on boot, so it connects
 *     from the saved cert and self-heals without manual intervention.
 */

import http from "node:http";
import path from "node:path";
import { promises as fs } from "node:fs";
import { fileURLToPath } from "node:url";
import express from "express";
import { WebSocketServer } from "ws";
import { config } from "./config.js";
import { router } from "./routes.js";
import { tvController } from "./tvController.js";
import {
  authMiddleware,
  isValidToken,
  setSessionCookie,
  clearSessionCookie,
  loginPage,
} from "./auth.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));

const app = express();
app.use(express.json());
app.use(express.urlencoded({ extended: false }));

// ── Login / logout (unprotected) ───────────────────────────────────────────

app.get("/login", (req, res) => {
  // Already logged in → go to the dashboard.
  if (config.dashboardPassword && isValidToken(req.headers.cookie, config.cookieSecret)) {
    return res.redirect("/");
  }
  const next = sanitizeNext(req.query.next);
  res.type("html").send(loginPage({ next }));
});

app.post("/login", (req, res) => {
  const { password = "", next } = req.body;
  const destination = sanitizeNext(next);
  if (!config.dashboardPassword || password === config.dashboardPassword) {
    setSessionCookie(res, config.cookieSecret);
    return res.redirect(destination);
  }
  res.status(401).type("html").send(loginPage({ error: "Incorrect password.", next: destination }));
});

app.post("/logout", (req, res) => {
  clearSessionCookie(res);
  res.redirect("/login");
});

// ── Auth gate ──────────────────────────────────────────────────────────────

app.use(authMiddleware(config.dashboardPassword, config.cookieSecret));

// ── API routes ─────────────────────────────────────────────────────────────

app.use("/api/tv", router);

// ── Static frontend ────────────────────────────────────────────────────────
// Always serve from dist/ if a build exists. In Vite dev mode the frontend
// runs on its own port (5173) and only proxies /api + /ws here, so these
// routes are never hit — registering them unconditionally is harmless.

const distDir = path.join(__dirname, "dist");

app.use(express.static(distDir, { index: false }));

let indexHtmlCache = null;
app.get("*", async (req, res, next) => {
  if (req.path.startsWith("/api")) return next();
  try {
    if (!indexHtmlCache) {
      indexHtmlCache = await fs.readFile(path.join(distDir, "index.html"), "utf8");
    }
    const html = indexHtmlCache.replace('"{{ADB_API_KEY}}"', JSON.stringify(config.adbApiKey));
    res.setHeader("Cache-Control", "no-cache");
    res.type("html").send(html);
  } catch {
    res.status(503).send("No frontend build found. Run <code>npm run build</code> in atv-bridge/.");
  }
});

// ── HTTP server ────────────────────────────────────────────────────────────

const server = http.createServer(app);

// ── WebSocket layer ────────────────────────────────────────────────────────

const wss = new WebSocketServer({
  server,
  path: "/ws",
  // Reject unauthenticated upgrade requests.
  verifyClient: ({ req }) =>
    !config.dashboardPassword ||
    isValidToken(req.headers.cookie, config.cookieSecret),
});

function broadcast(obj) {
  const msg = JSON.stringify(obj);
  for (const client of wss.clients) {
    if (client.readyState === client.OPEN) client.send(msg);
  }
}

tvController.on("state", (snapshot) => {
  broadcast({ type: "state", ...snapshot });
});

tvController.on("device_error", (err) => {
  broadcast({ type: "device_error", error: String(err?.error ?? err) });
});

wss.on("connection", (socket) => {
  socket.send(JSON.stringify({ type: "state", ...tvController.snapshot() }));

  socket.on("message", (raw) => {
    let msg;
    try {
      msg = JSON.parse(raw.toString());
    } catch {
      socket.send(JSON.stringify({ type: "error", error: "invalid JSON" }));
      return;
    }

    try {
      if (msg.type === "key") {
        tvController.sendKey(msg.id);
      } else if (msg.type === "app") {
        tvController.sendApp(msg.id);
      } else {
        socket.send(JSON.stringify({ type: "error", error: `unknown message type: ${msg.type}` }));
        return;
      }
      socket.send(JSON.stringify({ type: "ack", id: msg.id }));
    } catch (e) {
      socket.send(JSON.stringify({ type: "error", error: e.message, code: e.code }));
    }
  });
});

// ── Boot ───────────────────────────────────────────────────────────────────

server.listen(config.httpPort, () => {
  console.log(`atv-bridge listening on http://0.0.0.0:${config.httpPort}`);
  console.log(`TV target: ${config.tvHost} (remote ${config.remotePort}, pairing ${config.pairingPort})`);
  console.log(`Cert path: ${config.certPath}`);
  if (config.dashboardPassword) {
    console.log("[auth] Password protection enabled.");
  }
  tvController.startSupervised().catch((e) => {
    console.error("supervisor start error:", e.message);
  });
});

function shutdown(signal) {
  console.log(`\n${signal} received — shutting down.`);
  tvController.shutdown().finally(() => {
    wss.close();
    server.close(() => process.exit(0));
    setTimeout(() => process.exit(0), 3000).unref();
  });
}
process.on("SIGINT", () => shutdown("SIGINT"));
process.on("SIGTERM", () => shutdown("SIGTERM"));
process.on("uncaughtException", (e) => console.error("uncaughtException:", e));
process.on("unhandledRejection", (e) => console.error("unhandledRejection:", e));

// ── Helpers ────────────────────────────────────────────────────────────────

function sanitizeNext(next) {
  // Only allow relative paths starting with / to prevent open-redirect.
  if (typeof next === "string" && next.startsWith("/") && !next.startsWith("//")) {
    return next;
  }
  return "/";
}
