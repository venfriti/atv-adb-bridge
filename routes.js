/**
 * routes.js
 *
 * REST endpoints for the pairing flow. These are a stateful pairing session
 * wearing a REST costume: /initiate and /verify operate on the SAME live
 * AndroidRemote instance held in the tvController singleton. If the process
 * restarts between the two calls, pairing is dead and you start over — that
 * is inherent to the TLS handshake, not a flaw in the routes.
 */

import { Router } from "express";
import { tvController, ALLOWED_APP_LINKS, KEY_COMMANDS } from "./tvController.js";

export const router = Router();

// Current connection snapshot — handy for the dashboard on first load and
// for debugging from curl.
router.get("/status", (req, res) => {
  res.json(tvController.snapshot());
});

// What the dashboard is allowed to send over the v2 socket. Apps are no
// longer advertised here — they route through the ADB intent service.
router.get("/commands", (req, res) => {
  res.json({
    keys: Object.keys(KEY_COMMANDS),
  });
});

/**
 * POST /api/tv/pair/initiate
 * Triggers the TV to display its pairing code. Resolves once the code is on
 * screen (the library's 'secret' event). The AndroidRemote instance stays
 * alive in the singleton for /verify to use.
 */
router.post("/pair/initiate", async (req, res) => {
  try {
    await tvController.initiatePairing();
    res.json({ ok: true, message: "TV is displaying a pairing code. Enter it to finish." });
  } catch (e) {
    res.status(502).json({ ok: false, error: e.message });
  }
});

/**
 * POST /api/tv/pair/verify   { "code": "ABC123" }
 * Sends the 6-char code (as displayed — do not strip) to the live instance,
 * waits for 'ready', persists the cert, and hands off to the supervisor.
 */
router.post("/pair/verify", async (req, res) => {
  const code = req.body?.code;
  if (typeof code !== "string" || code.trim().length === 0) {
    return res.status(400).json({ ok: false, error: "code is required" });
  }
  try {
    await tvController.verifyPairing(code.trim());
    res.json({ ok: true, message: "Paired. Connection is now active." });
  } catch (e) {
    const status = e.code === "BAD_CODE" ? 400 : 502;
    res.status(status).json({ ok: false, error: e.message });
  }
});

/**
 * POST /api/tv/reconnect
 * Manual nudge to (re)connect from the saved cert. The supervisor already
 * does this automatically; this is here for an explicit retry from the UI.
 */
router.post("/reconnect", async (req, res) => {
  try {
    await tvController.startSupervised();
    res.json({ ok: true, snapshot: tvController.snapshot() });
  } catch (e) {
    res.status(502).json({ ok: false, error: e.message });
  }
});
