/**
 * tvController.js
 *
 * A single module-level controller around one AndroidRemote instance.
 *
 * Responsibilities:
 *   1. Cert persistence ({ key, cert } PEM strings) to a 0600 JSON file.
 *   2. The stateful pairing bridge: /initiate starts AndroidRemote.start()
 *      but does NOT await it to completion — it resolves once the library
 *      emits 'secret' (TV is showing the code). /verify calls sendCode() on
 *      this same live instance; success is confirmed by the 'ready' event.
 *   3. A 5-state telemetry model derived from the events the library DOES
 *      emit (it has no 'disconnected'/'close' event), plus a heartbeat
 *      freshness timer (the TV pings ~every 5s).
 *   4. A reconnect supervisor. NOTE: the library's RemoteManager already
 *      auto-retries on close for some error codes, but it gives up silently
 *      on EHOSTDOWN (TV powered off) and never reports the drop. Our
 *      supervisor owns the whole instance: on 'unpaired'/'error' or on
 *      staleness, it tears down (stop()) and re-instantiates from saved
 *      certs with exponential backoff capped at 30s, probing forever so the
 *      dashboard recovers automatically when the TV boots again.
 *
 * The five states: 'pairing' | 'connected' | 'stale' | 'offline' | 'unpaired'
 */

import { promises as fs } from "node:fs";
import { EventEmitter } from "node:events";
import pkg from "androidtv-remote";
import { config } from "./config.js";

const { AndroidRemote, RemoteKeyCode, RemoteDirection } = pkg;

/**
 * Map of dashboard command ids -> library keycodes. This is the single
 * source of truth for what the WS layer accepts. App launches are NOT here;
 * they go through sendAppLink (see ALLOWED_APP_LINKS / sendAppLink below).
 */
export const KEY_COMMANDS = {
  POWER: RemoteKeyCode.KEYCODE_POWER,
  DPAD_UP: RemoteKeyCode.KEYCODE_DPAD_UP,
  DPAD_DOWN: RemoteKeyCode.KEYCODE_DPAD_DOWN,
  DPAD_LEFT: RemoteKeyCode.KEYCODE_DPAD_LEFT,
  DPAD_RIGHT: RemoteKeyCode.KEYCODE_DPAD_RIGHT,
  DPAD_CENTER: RemoteKeyCode.KEYCODE_DPAD_CENTER,
  BACK: RemoteKeyCode.KEYCODE_BACK,
  HOME: RemoteKeyCode.KEYCODE_HOME,
  VOLUME_UP: RemoteKeyCode.KEYCODE_VOLUME_UP,
  VOLUME_DOWN: RemoteKeyCode.KEYCODE_VOLUME_DOWN,
  MUTE: RemoteKeyCode.KEYCODE_MUTE,
  // Media transport. NOTE: the protocol has no "seek to position" — only
  // step-wise fast-forward/rewind. The UI exposes FF/RW buttons, not a
  // draggable scrubber, because a scrubber would imply a capability the
  // protocol can't honor.
  PLAY_PAUSE: RemoteKeyCode.KEYCODE_MEDIA_PLAY_PAUSE,
  FAST_FORWARD: RemoteKeyCode.KEYCODE_MEDIA_FAST_FORWARD,
  REWIND: RemoteKeyCode.KEYCODE_MEDIA_REWIND,
  NEXT: RemoteKeyCode.KEYCODE_MEDIA_NEXT,
  PREVIOUS: RemoteKeyCode.KEYCODE_MEDIA_PREVIOUS,
  // Opens general Android settings; navigate from there with the D-pad.
  SETTINGS: RemoteKeyCode.KEYCODE_SETTINGS,
};

/**
 * RETAINED BUT NOT WIRED TO THE UI. App launching now routes through the
 * separate ADB intent service (via `monkey`), because deep-links proved
 * unreliable for these apps (Stremio especially). This map and sendApp()
 * are kept so the v2 deep-link capability remains available if ever needed,
 * but the dashboard does not call them.
 */
export const ALLOWED_APP_LINKS = {
  youtube: "https://www.youtube.com",
  netflix: "https://www.netflix.com/title",
  primevideo: "https://app.primevideo.com",
  disneyplus: "https://www.disneyplus.com",
  spotify: "https://open.spotify.com",
};

class TVController extends EventEmitter {
  constructor() {
    super();
    /** @type {import('androidtv-remote').AndroidRemote | null} */
    this.remote = null;

    // 5-state telemetry. Starts 'offline' until we connect or pair.
    this.state = "offline";

    // Last known device telemetry, pushed to the dashboard on state changes.
    this.powered = null;
    this.volume = null; // { level, maximum, muted }
    this.currentApp = null;

    // Pairing bridge: the deferred that /initiate awaits (resolves on
    // 'secret') and the deferred that /verify awaits (resolves on 'ready').
    this._secretDeferred = null;
    this._readyDeferred = null;
    this._pairing = false;

    // Heartbeat freshness: any inbound traffic bumps this. A timer flips us
    // to 'stale' if nothing arrives within staleAfterMs while 'connected'.
    this._lastSeen = 0;
    this._staleTimer = null;

    // Supervisor backoff state.
    this._backoffMs = config.backoffStartMs;
    this._supervising = false;
    this._reconnectTimer = null;
    this._stopped = false;
  }

  // ── State helpers ──────────────────────────────────────────────────────

  _setState(next) {
    if (this.state === next) return;
    this.state = next;
    this.emit("state", this.snapshot());
  }

  snapshot() {
    return {
      state: this.state,
      powered: this.powered,
      volume: this.volume,
      currentApp: this.currentApp,
      host: config.tvHost,
    };
  }

  _bumpSeen() {
    this._lastSeen = Date.now();
    // Any traffic while stale means we're back to connected.
    if (this.state === "stale") this._setState("connected");
    this._armStaleTimer();
  }

  _armStaleTimer() {
    if (this._staleTimer) clearTimeout(this._staleTimer);
    this._staleTimer = setTimeout(() => {
      // Only meaningful if we believed we were connected.
      if (this.state === "connected") this._setState("stale");
    }, config.staleAfterMs);
  }

  _clearStaleTimer() {
    if (this._staleTimer) {
      clearTimeout(this._staleTimer);
      this._staleTimer = null;
    }
  }

  // ── Cert persistence ───────────────────────────────────────────────────

  async _loadCert() {
    try {
      const raw = await fs.readFile(config.certPath, "utf8");
      const parsed = JSON.parse(raw);
      if (parsed?.key && parsed?.cert) return parsed;
      return null;
    } catch {
      return null; // missing/corrupt => treat as unpaired
    }
  }

  async _saveCert(cert) {
    // 0600: the private key is plaintext PEM here; anyone who can read this
    // file can impersonate this remote to the TV until you unpair on the TV.
    // Mode keeps it from being world-readable. Acceptable for a trusted LAN.
    await fs.writeFile(config.certPath, JSON.stringify(cert, null, 2), {
      mode: 0o600,
    });
  }

  async hasCert() {
    return (await this._loadCert()) !== null;
  }

  // ── Wiring shared by pairing and reconnect ─────────────────────────────

  /**
   * Attach our event handlers to a fresh AndroidRemote instance. Used both
   * for pairing (cert: {}) and for reconnect (cert: saved).
   */
  _wire(remote) {
    remote.on("secret", () => {
      // TV is now displaying the code. Unblock /initiate.
      this._setState("pairing");
      if (this._secretDeferred) {
        this._secretDeferred.resolve();
        this._secretDeferred = null;
      }
    });

    remote.on("ready", () => {
      this._bumpSeen();
      this._setState("connected");
      // Successful pairing completion path.
      if (this._readyDeferred) {
        this._readyDeferred.resolve();
        this._readyDeferred = null;
      }
      // A successful connect resets backoff.
      this._backoffMs = config.backoffStartMs;
    });

    remote.on("powered", (powered) => {
      this.powered = powered;
      this._bumpSeen();
      this.emit("state", this.snapshot());
    });

    remote.on("volume", (volume) => {
      this.volume = volume;
      this._bumpSeen();
      this.emit("state", this.snapshot());
    });

    remote.on("current_app", (app) => {
      this.currentApp = app;
      this._bumpSeen();
      this.emit("state", this.snapshot());
    });

    remote.on("unpaired", () => {
      // The cert was rejected by the TV. Re-pairing is required; do NOT
      // keep trying to reconnect with a dead cert.
      this._setState("unpaired");
      if (this._readyDeferred) {
        this._readyDeferred.reject(new Error("unpaired"));
        this._readyDeferred = null;
      }
    });

    remote.on("error", (err) => {
      // Library emits this for e.g. bad app links. Surface it; don't crash.
      this.emit("device_error", err);
    });
  }

  // ── Pairing bridge ─────────────────────────────────────────────────────

  /**
   * Phase 2a: begin pairing. Instantiates with an empty cert, starts the
   * handshake, and resolves once the TV shows the code ('secret'). Does NOT
   * await start() to completion — start() only resolves after the remote
   * connection is up, which can't happen until sendCode() runs in /verify.
   */
  async initiatePairing() {
    // If the TV is already showing the code, succeed immediately — the client
    // just needs to open the "enter code" UI without restarting the handshake.
    if (this._pairing && this.state === "pairing") {
      return;
    }
    if (this._pairing) {
      throw new Error("pairing already in progress");
    }
    // Stop any active supervised connection first — we're taking the socket.
    await this._teardown();

    this._pairing = true;
    this._setState("pairing");

    const remote = new AndroidRemote(config.tvHost, {
      pairing_port: config.pairingPort,
      remote_port: config.remotePort,
      service_name: config.serviceName,
      cert: {}, // empty => library generates a fresh self-signed cert
    });
    this.remote = remote;
    this._wire(remote);

    // Deferred that resolves when 'secret' fires.
    const secretPromise = new Promise((resolve, reject) => {
      this._secretDeferred = { resolve, reject };
    });

    // Kick off start() but don't await it here — it resolves much later,
    // after sendCode -> ready. Capture rejection so it doesn't go unhandled.
    remote
      .start()
      .catch((e) => {
        // start() rejecting before 'secret' means the handshake failed.
        if (this._secretDeferred) {
          this._secretDeferred.reject(e || new Error("pairing failed"));
          this._secretDeferred = null;
        }
      });

    // Guard: if the TV never shows a code, fail rather than hang forever.
    const timeout = new Promise((_, reject) =>
      setTimeout(() => reject(new Error("timed out waiting for TV code")), 15000)
    );

    try {
      await Promise.race([secretPromise, timeout]);
    } catch (e) {
      this._pairing = false;
      await this._teardown();
      this._setState("offline");
      throw e;
    }
  }

  /**
   * Phase 2b: complete pairing. sendCode() is synchronous and returns false
   * on the local SHA-256 checksum mismatch (mistyped code) — that's an
   * immediate 400. True success is confirmed by the subsequent 'ready'
   * event; we gate on that with a timeout. On ready we persist the cert and
   * the same instance is already transitioning into the remote-control loop.
   */
  async verifyPairing(code) {
    if (!this._pairing || !this.remote) {
      throw new Error("no pairing in progress — call initiate first");
    }

    // Deferred resolved by 'ready' (success) or 'unpaired' (rejected code).
    const readyPromise = new Promise((resolve, reject) => {
      this._readyDeferred = { resolve, reject };
    });

    // Pass the full 6-char code as displayed — the library does code.slice(2)
    // internally (first 2 chars are a checksum byte). Do not strip anything.
    const localOk = this.remote.sendCode(code);
    if (localOk === false) {
      this._readyDeferred = null;
      const err = new Error("invalid code");
      err.code = "BAD_CODE";
      throw err;
    }

    const timeout = new Promise((_, reject) =>
      setTimeout(() => reject(new Error("timed out confirming pairing")), 15000)
    );

    try {
      await Promise.race([readyPromise, timeout]);
    } catch (e) {
      this._pairing = false;
      await this._teardown();
      this._setState("unpaired");
      throw e;
    }

    // Persist the cert the library generated, then enter supervision so the
    // connection self-heals from here on.
    const cert = this.remote.getCertificate();
    await this._saveCert(cert);
    this._pairing = false;
    this._supervising = true; // already connected; supervisor watches drops
    return true;
  }

  // ── Connect from saved cert + supervisor ────────────────────────────────

  /**
   * Connect using the persisted cert. Resolves when 'ready' fires. Rejects
   * if there's no cert (=> unpaired) or the attempt fails.
   */
  async connectFromCert() {
    const cert = await this._loadCert();
    if (!cert) {
      this._setState("unpaired");
      throw new Error("no saved certificate — pairing required");
    }

    await this._teardown();

    const remote = new AndroidRemote(config.tvHost, {
      pairing_port: config.pairingPort,
      remote_port: config.remotePort,
      service_name: config.serviceName,
      cert,
    });
    this.remote = remote;
    this._wire(remote);

    const readyPromise = new Promise((resolve, reject) => {
      this._readyDeferred = { resolve, reject };
    });

    remote.start().catch((e) => {
      if (this._readyDeferred) {
        this._readyDeferred.reject(e || new Error("connect failed"));
        this._readyDeferred = null;
      }
    });

    const timeout = new Promise((_, reject) =>
      setTimeout(() => reject(new Error("connect timed out")), 12000)
    );

    await Promise.race([readyPromise, timeout]);
    return true;
  }

  /**
   * Start the supervisor: connect now, and on any failure enter the
   * exponential-backoff reconnect loop (cap 30s, probe forever). This is
   * what makes the dashboard recover automatically after the TV reboots,
   * covering the library's silent give-up on EHOSTDOWN.
   */
  async startSupervised() {
    this._stopped = false;
    this._supervising = true;
    if (!(await this.hasCert())) {
      this._setState("unpaired");
      return; // nothing to supervise until paired
    }
    this._attemptReconnect(true);
  }

  async _attemptReconnect(immediate = false) {
    if (this._stopped) return;
    if (this._reconnectTimer) {
      clearTimeout(this._reconnectTimer);
      this._reconnectTimer = null;
    }

    const tryOnce = async () => {
      if (this._stopped) return;
      try {
        await this.connectFromCert();
        // Success: connected, ready handler already reset backoff.
      } catch (e) {
        if (this.state !== "unpaired") this._setState("offline");
        // Schedule next attempt with exponential backoff, capped.
        const delay = this._backoffMs;
        this._backoffMs = Math.min(this._backoffMs * 2, config.backoffMaxMs);
        if (!this._stopped) {
          this._reconnectTimer = setTimeout(
            () => this._attemptReconnect(false),
            delay
          );
        }
      }
    };

    if (immediate) {
      await tryOnce();
    } else {
      await tryOnce();
    }
  }

  // ── Commands ────────────────────────────────────────────────────────────

  sendKey(commandId) {
    const keycode = KEY_COMMANDS[commandId];
    if (keycode === undefined) {
      const err = new Error(`unknown command: ${commandId}`);
      err.code = "UNKNOWN_COMMAND";
      throw err;
    }
    if (!this.remote || (this.state !== "connected" && this.state !== "stale")) {
      const err = new Error("TV not connected");
      err.code = "NOT_CONNECTED";
      throw err;
    }
    this.remote.sendKey(keycode, RemoteDirection.SHORT);
  }

  sendApp(appId) {
    const link = ALLOWED_APP_LINKS[appId];
    if (!link) {
      const err = new Error(`unknown app: ${appId}`);
      err.code = "UNKNOWN_APP";
      throw err;
    }
    if (!this.remote || (this.state !== "connected" && this.state !== "stale")) {
      const err = new Error("TV not connected");
      err.code = "NOT_CONNECTED";
      throw err;
    }
    this.remote.sendAppLink(link);
  }

  // ── Teardown ──────────────────────────────────────────────────────────

  async _teardown() {
    this._clearStaleTimer();
    if (this.remote) {
      try {
        this.remote.stop();
      } catch {
        // stop() touches remoteManager.client.destroy(); ignore if not up.
      }
      this.remote.removeAllListeners();
      this.remote = null;
    }
  }

  async shutdown() {
    this._stopped = true;
    this._supervising = false;
    if (this._reconnectTimer) clearTimeout(this._reconnectTimer);
    await this._teardown();
  }
}

// Single module-level instance — the singleton the whole app shares.
export const tvController = new TVController();
