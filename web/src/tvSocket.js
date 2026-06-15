/**
 * tvSocket.js
 *
 * Framework-agnostic transport between the dashboard and the bridge. It owns
 * the WebSocket to /ws, reconnects to the BRIDGE (distinct from the bridge's
 * own reconnect to the TV), and exposes a tiny subscribe/send API. No React,
 * no DOM here — this module is intended to survive UI rewrites unchanged.
 *
 *   subscribe(cb)  -> returns unsubscribe; cb gets every message object
 *   getState()     -> last known snapshot ({ state, powered, volume, ... })
 *   sendKey(id)    -> { type:'key', id }
 *   sendApp(id)    -> { type:'app', id }
 *   linkState()    -> 'open' | 'connecting' | 'closed'  (browser<->bridge)
 */

const WS_URL = (() => {
  const proto = location.protocol === "https:" ? "wss:" : "ws:";
  return `${proto}//${location.host}/ws`;
})();

class TVSocket {
  constructor() {
    this._ws = null;
    this._subs = new Set();
    this._lastSnapshot = { state: "offline", powered: null, volume: null, currentApp: null, host: null };
    this._link = "closed"; // browser <-> bridge link status
    this._retry = 500;
    this._retryMax = 5000;
    this._shouldRun = false;
  }

  start() {
    this._shouldRun = true;
    this._open();
  }

  _open() {
    if (!this._shouldRun) return;
    this._setLink("connecting");
    const ws = new WebSocket(WS_URL);
    this._ws = ws;

    ws.onopen = () => {
      this._retry = 500;
      this._setLink("open");
    };

    ws.onmessage = (ev) => {
      let msg;
      try {
        msg = JSON.parse(ev.data);
      } catch {
        return;
      }
      if (msg.type === "state") {
        const { type, ...snap } = msg;
        this._lastSnapshot = snap;
      }
      this._emit(msg);
    };

    ws.onclose = () => {
      this._setLink("closed");
      if (!this._shouldRun) return;
      setTimeout(() => this._open(), this._retry);
      this._retry = Math.min(this._retry * 2, this._retryMax);
    };

    ws.onerror = () => {
      // onclose will follow and handle the retry.
      try { ws.close(); } catch {}
    };
  }

  _setLink(s) {
    if (this._link === s) return;
    this._link = s;
    this._emit({ type: "link", link: s });
  }

  _emit(msg) {
    for (const cb of this._subs) cb(msg);
  }

  subscribe(cb) {
    this._subs.add(cb);
    // Replay current known state so a new subscriber is immediately correct.
    cb({ type: "state", ...this._lastSnapshot });
    cb({ type: "link", link: this._link });
    return () => this._subs.delete(cb);
  }

  getState() {
    return this._lastSnapshot;
  }

  linkState() {
    return this._link;
  }

  _send(obj) {
    if (this._ws && this._ws.readyState === WebSocket.OPEN) {
      this._ws.send(JSON.stringify(obj));
      return true;
    }
    return false;
  }

  sendKey(id) {
    return this._send({ type: "key", id });
  }

  sendApp(id) {
    return this._send({ type: "app", id });
  }
}

// Single shared instance for the app.
export const tvSocket = new TVSocket();
