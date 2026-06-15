/**
 * index.js — ADB intent service (standalone)
 *
 * Endpoints:
 *   GET  /health          -> { adbReachable } for the dashboard's ADB light
 *   POST /api/tv/intent   -> { intent: "<name>" } runs a named preset
 *   POST /api/tv/text     -> { text: "<string>" } via `adb shell input text`
 *   GET  /api/tv/intents  -> list of allowed preset names (debug/UI)
 *
 * This service ONLY runs predefined presets and a single text command. It is
 * intended for a trusted LAN; CORS is restricted to the dashboard origins.
 * ws-scrcpy (the video feed) runs separately on :8000 — this service does
 * not touch it.
 */

import express from "express";
import { config, INTENTS } from "./config.js";
import { adbManager } from "./adbManager.js";

const app = express();
app.use(express.json({ limit: "16kb" }));

// Minimal CORS: only the dashboard origins, only the methods we use.
app.use((req, res, next) => {
  const origin = req.headers.origin;
  if (origin && config.allowedOrigins.includes(origin)) {
    res.setHeader("Access-Control-Allow-Origin", origin);
  }
  res.setHeader("Access-Control-Allow-Methods", "GET, POST, OPTIONS");
  res.setHeader("Access-Control-Allow-Headers", "Content-Type");
  if (req.method === "OPTIONS") return res.sendStatus(204);
  next();
});

app.get("/health", (req, res) => {
  res.json({ adbReachable: adbManager.reachable, device: config.tvAdbAddr });
});

app.get("/api/tv/intents", (req, res) => {
  res.json({ intents: Object.keys(INTENTS) });
});

app.post("/api/tv/intent", async (req, res) => {
  const name = req.body?.intent;
  if (typeof name !== "string" || !name) {
    return res.status(400).json({ ok: false, error: "intent name required" });
  }
  try {
    await adbManager.fireIntent(name);
    res.json({ ok: true });
  } catch (e) {
    const status = e.code === "UNKNOWN_INTENT" ? 400 : e.code === "ADB_DOWN" ? 503 : 502;
    res.status(status).json({ ok: false, error: e.message, code: e.code });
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
  try {
    await adbManager.sendText(text);
    res.json({ ok: true });
  } catch (e) {
    const status = e.code === "ADB_DOWN" ? 503 : 502;
    res.status(status).json({ ok: false, error: e.message, code: e.code });
  }
});

const server = app.listen(config.httpPort, () => {
  console.log(`atv-adb service on http://0.0.0.0:${config.httpPort}`);
  console.log(`TV adb target: ${config.tvAdbAddr} via "${config.adbBin}"`);
  adbManager.on("log", (m) => console.log("[adb]", m));
  adbManager.on("reachable", (v) => console.log(`[adb] reachable: ${v}`));
  adbManager.start().catch((e) => console.error("adb start error:", e.message));
});

function shutdown(sig) {
  console.log(`\n${sig} received — shutting down.`);
  adbManager.shutdown().finally(() => {
    server.close(() => process.exit(0));
    setTimeout(() => process.exit(0), 3000).unref();
  });
}
process.on("SIGINT", () => shutdown("SIGINT"));
process.on("SIGTERM", () => shutdown("SIGTERM"));
process.on("uncaughtException", (e) => console.error("uncaughtException:", e));
process.on("unhandledRejection", (e) => console.error("unhandledRejection:", e));
