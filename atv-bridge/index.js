/**
 * index.js
 *
 * Entry point. Wires:
 *   - Express: REST pairing routes under /api/tv, JSON body parsing.
 *   - In production: serves the built Vite frontend from dist/.
 *     In development: Vite runs separately and proxies here, so we DON'T
 *     try to serve dist/ (it may not exist).
 *   - ws: a WebSocket server sharing the same HTTP server. Clients receive
 *     the 5-state snapshot on connect and on every change, and send remote
 *     commands as JSON: { type: "key", id: "DPAD_UP" } or
 *     { type: "app", id: "youtube" }.
 *   - The tvController singleton starts supervised on boot, so it connects
 *     from the saved cert and self-heals without manual intervention.
 */

import http from "node:http";
import path from "node:path";
import { fileURLToPath } from "node:url";
import express from "express";
import { WebSocketServer } from "ws";
import { config } from "./config.js";
import { router } from "./routes.js";
import { tvController } from "./tvController.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));

const app = express();
app.use(express.json());
app.use("/api/tv", router);

// In production, serve the built SPA. Any non-API route falls through to
// index.html so client-side routing (multi-view) works on refresh.
if (config.isProduction) {
  const distDir = path.join(__dirname, "dist");
  app.use(express.static(distDir));
  app.get("*", (req, res, next) => {
    if (req.path.startsWith("/api")) return next();
    res.sendFile(path.join(distDir, "index.html"));
  });
}

const server = http.createServer(app);

// ── WebSocket layer ────────────────────────────────────────────────────────

const wss = new WebSocketServer({ server, path: "/ws" });

function broadcast(obj) {
  const msg = JSON.stringify(obj);
  for (const client of wss.clients) {
    if (client.readyState === client.OPEN) client.send(msg);
  }
}

// Push every telemetry change to all dashboards.
tvController.on("state", (snapshot) => {
  broadcast({ type: "state", ...snapshot });
});

// Surface device-side errors (e.g. a bad app link) to the dashboard.
tvController.on("device_error", (err) => {
  broadcast({ type: "device_error", error: String(err?.error ?? err) });
});

wss.on("connection", (socket) => {
  // Send current state immediately so a freshly-loaded dashboard is correct.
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
      // Optimistic ack; real effects arrive via subsequent state pushes.
      socket.send(JSON.stringify({ type: "ack", id: msg.id }));
    } catch (e) {
      socket.send(JSON.stringify({ type: "error", error: e.message, code: e.code }));
    }
  });
});

// ── Boot ─────────────────────────────────────────────────────────────────

server.listen(config.httpPort, () => {
  console.log(`atv-bridge listening on http://0.0.0.0:${config.httpPort}`);
  console.log(`TV target: ${config.tvHost} (remote ${config.remotePort}, pairing ${config.pairingPort})`);
  console.log(`Cert path: ${config.certPath}`);
  // Begin supervised connection from saved cert (no-op until paired).
  tvController.startSupervised().catch((e) => {
    console.error("supervisor start error:", e.message);
  });
});

// Graceful shutdown so the service stops cleanly under the SCM.
function shutdown(signal) {
  console.log(`\n${signal} received — shutting down.`);
  tvController.shutdown().finally(() => {
    wss.close();
    server.close(() => process.exit(0));
    // Hard exit fallback if sockets linger.
    setTimeout(() => process.exit(0), 3000).unref();
  });
}
process.on("SIGINT", () => shutdown("SIGINT"));
process.on("SIGTERM", () => shutdown("SIGTERM"));

// Never let an unexpected throw kill the service — log and keep serving.
process.on("uncaughtException", (e) => console.error("uncaughtException:", e));
process.on("unhandledRejection", (e) => console.error("unhandledRejection:", e));
