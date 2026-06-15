/**
 * adbClient.js
 *
 * Framework-agnostic client for the SEPARATE ADB intent service (unit two),
 * distinct from the v2 bridge's tvSocket. Responsibilities:
 *   - fire named intents (app launches, system shortcuts) via POST
 *   - send free text via POST (adb shell input text)
 *   - poll the service's /health for ADB reachability, so the dashboard's
 *     ADB status light reflects the real connection independent of v2.
 *
 * Base URL is configurable via a global the page sets (window.__ADB_BASE__),
 * defaulting to the ws-scrcpy host's sibling intent service. No DOM here.
 */

const ADB_BASE =
  (typeof window !== "undefined" && window.__ADB_BASE__) ||
  "http://localhost:8090"; // intent service default; ws-scrcpy is :8000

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
        const r = await fetch(`${ADB_BASE}/health`, { method: "GET" });
        if (r.ok) {
          const j = await r.json();
          ok = Boolean(j?.adbReachable);
        }
      } catch {
        ok = false; // service down or unreachable => ADB not available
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
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ intent: name }),
    });
    if (!r.ok) {
      const j = await r.json().catch(() => ({}));
      throw new Error(j.error || `intent ${name} failed`);
    }
    return true;
  }

  async sendText(text) {
    const r = await fetch(`${ADB_BASE}/api/tv/text`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ text }),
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
