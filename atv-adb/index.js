/**
 * index.js — ADB intent service (standalone)
 *
 * Endpoints:
 *   GET  /health                 -> { adbReachable, device } for the dashboard ADB light
 *   POST /api/tv/intent          -> { intent, target? } runs a named preset
 *   POST /api/tv/text            -> { text, target? } via `adb shell input text`
 *   GET  /api/tv/intents         -> list of allowed preset names (debug/UI)
 *
 * Auth: if ADB_API_KEY is set, every request (except OPTIONS) must carry
 *   X-API-Key: <key>
 * without it the request is rejected with 401.
 *
 * Target: callers may include a `target` field (body for POST, query for GET)
 * containing a `host:port` string to address a specific device. If omitted,
 * config.tvAdbAddr is used as the default.
 */

import express from "express";
import { config, INTENTS } from "./config.js";
import { adbManager } from "./adbManager.js";

const app = express();
app.use(express.json({ limit: "16kb" }));

// ── CORS ───────────────────────────────────────────────────────────────────
// Allow all origins — this service is LAN-only and auth is handled by
// the X-API-Key header, not by cookie/session, so wildcard is safe.

app.use((req, res, next) => {
  res.setHeader("Access-Control-Allow-Origin", "*");
  res.setHeader("Access-Control-Allow-Methods", "GET, POST, OPTIONS");
  res.setHeader("Access-Control-Allow-Headers", "Content-Type, X-API-Key");
  if (req.method === "OPTIONS") return res.sendStatus(204);
  next();
});

// ── API key auth ────────────────────────────────────────────────────────────

if (config.adbApiKey) {
  app.use((req, res, next) => {
    if (req.headers["x-api-key"] === config.adbApiKey) return next();
    res.status(401).json({ ok: false, error: "unauthorized" });
  });
} else {
  console.warn("[auth] ADB_API_KEY is not set — ADB service is unprotected.");
}

// ── Target validation ──────────────────────────────────────────────────────

const TARGET_RE = /^[\w.-]+:\d{1,5}$/;

function resolveTarget(value) {
  const t = (value || config.tvAdbAddr).trim();
  if (!TARGET_RE.test(t)) return null;
  return t;
}

// ── Routes ─────────────────────────────────────────────────────────────────

app.get("/health", async (req, res) => {
  const target = resolveTarget(req.query.target);
  if (!target) return res.status(400).json({ ok: false, error: "invalid target" });
  const reachable = await adbManager.checkReachable(target);
  res.json({ adbReachable: reachable, device: target });
});

app.get("/api/tv/intents", (_req, res) => {
  res.json({ intents: Object.keys(INTENTS) });
});

app.post("/api/tv/intent", async (req, res) => {
  const name = req.body?.intent;
  if (typeof name !== "string" || !name) {
    return res.status(400).json({ ok: false, error: "intent name required" });
  }
  const target = resolveTarget(req.body?.target);
  if (!target) return res.status(400).json({ ok: false, error: "invalid target" });

  try {
    await adbManager.fireIntent(target, name);
    res.json({ ok: true });
  } catch (e) {
    const status = e.code === "UNKNOWN_INTENT" ? 400 : e.code === "ADB_DOWN" ? 503 : 502;
    res.status(status).json({ ok: false, error: e.message, code: e.code });
  }
});

app.post("/api/tv/adb/reconnect", async (req, res) => {
  const target = resolveTarget(req.body?.target);
  if (!target) return res.status(400).json({ ok: false, error: "invalid target" });
  try {
    const reachable = await adbManager.reconnect(target);
    res.json({ ok: true, adbReachable: reachable, device: target });
  } catch (e) {
    res.status(502).json({ ok: false, error: e.message });
  }
});

app.post("/api/tv/text", async (req, res) => {
  const text = req.body?.text;
  if (typeof text !== "string" || !text.length) {
    return res.status(400).json({ ok: false, error: "text required" });
  }
  if (text.length > 500) {
    return res.status(400).json({ ok: false, error: "text too long (max 500)" });
  }
  const target = resolveTarget(req.body?.target);
  if (!target) return res.status(400).json({ ok: false, error: "invalid target" });

  try {
    await adbManager.sendText(target, text);
    res.json({ ok: true });
  } catch (e) {
    const status = e.code === "ADB_DOWN" ? 503 : 502;
    res.status(status).json({ ok: false, error: e.message, code: e.code });
  }
});

// ── Boot ───────────────────────────────────────────────────────────────────

const server = app.listen(config.httpPort, () => {
  console.log(`atv-adb service on http://0.0.0.0:${config.httpPort}`);
  console.log(`Default ADB target: ${config.tvAdbAddr} via "${config.adbBin}"`);
  if (config.adbApiKey) console.log("[auth] API key protection enabled.");
});

function shutdown(sig) {
  console.log(`\n${sig} received — shutting down.`);
  server.close(() => process.exit(0));
  setTimeout(() => process.exit(0), 3000).unref();
}
process.on("SIGINT",  () => shutdown("SIGINT"));
process.on("SIGTERM", () => shutdown("SIGTERM"));
process.on("uncaughtException",  (e) => console.error("uncaughtException:", e));
process.on("unhandledRejection", (e) => console.error("unhandledRejection:", e));
