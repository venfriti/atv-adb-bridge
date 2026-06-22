/**
 * adbClient.js
 *
 * Framework-agnostic client for the SEPARATE ADB intent service.
 * Responsibilities:
 *   - fire named intents (app launches, system shortcuts) via POST
 *   - send free text via POST (adb shell input text)
 *   - poll the service's /health for ADB reachability
 *
 * Every request carries X-API-Key (injected from window.__ADB_API_KEY__ at
 * serve time) and a `target` field (the ADB device address, defaulting to
 * window.__TV_ADB_ADDR__). The atv-adb service validates both.
 */

const ADB_BASE =
  (typeof window !== "undefined" && window.__ADB_BASE__) ||
  `http://localhost:8090`;

const ADB_API_KEY =
  (typeof window !== "undefined" && window.__ADB_API_KEY__) || "";

const TV_ADB_ADDR =
  (typeof window !== "undefined" && window.__TV_ADB_ADDR__) ||
  "192.168.1.63:5555";

function apiHeaders(extra = {}) {
  const h = { "Content-Type": "application/json", ...extra };
  if (ADB_API_KEY) h["X-API-Key"] = ADB_API_KEY;
  return h;
}

class ADBClient {
  constructor() {
    this._subs = new Set();
    this._reachable = false;
    this._poll = null;
  }

  startHealthPolling(intervalMs = 5000) {
    const tick = async () => {
      let ok = false;
      try {
        const r = await fetch(
          `${ADB_BASE}/health?target=${encodeURIComponent(TV_ADB_ADDR)}`,
          { headers: ADB_API_KEY ? { "X-API-Key": ADB_API_KEY } : {} }
        );
        if (r.ok) {
          const j = await r.json();
          ok = Boolean(j?.adbReachable);
        }
      } catch {
        ok = false;
      }
      this._setReachable(ok);
    };
    tick();
    this._poll = setInterval(tick, intervalMs);
  }

  stopHealthPolling() {
    if (this._poll) clearInterval(this._poll);
    this._poll = null;
  }

  _setReachable(v) {
    if (this._reachable === v) return;
    this._reachable = v;
    for (const cb of this._subs) cb(v);
  }

  subscribe(cb) {
    this._subs.add(cb);
    cb(this._reachable);
    return () => this._subs.delete(cb);
  }

  reachable() {
    return this._reachable;
  }

  async intent(name) {
    const r = await fetch(`${ADB_BASE}/api/tv/intent`, {
      method: "POST",
      headers: apiHeaders(),
      body: JSON.stringify({ intent: name, target: TV_ADB_ADDR }),
    });
    if (!r.ok) {
      const j = await r.json().catch(() => ({}));
      throw new Error(j.error || `intent ${name} failed`);
    }
    return true;
  }

  async reconnect() {
    const r = await fetch(`${ADB_BASE}/api/tv/adb/reconnect`, {
      method: "POST",
      headers: apiHeaders(),
      body: JSON.stringify({ target: TV_ADB_ADDR }),
    });
    const j = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(j.error || "reconnect failed");
    // Push the new reachability state immediately without waiting for the
    // next health-poll tick.
    this._setReachable(Boolean(j.adbReachable));
    return j.adbReachable;
  }

  async sendText(text) {
    const r = await fetch(`${ADB_BASE}/api/tv/text`, {
      method: "POST",
      headers: apiHeaders(),
      body: JSON.stringify({ text, target: TV_ADB_ADDR }),
    });
    if (!r.ok) {
      const j = await r.json().catch(() => ({}));
      throw new Error(j.error || "send text failed");
    }
    return true;
  }
}

export const adbClient = new ADBClient();
export { ADB_BASE };
