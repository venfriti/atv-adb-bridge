/**
 * adbManager.js
 *
 * Owns the adb connection lifecycle (option ii) and all command execution.
 *
 * Lifecycle: on start, `adb connect <addr>`; then poll `adb devices` to know
 * whether the device is `device` (authorized+online) vs `offline`/absent.
 * On loss, reconnect with exponential backoff capped at 30s, forever — so
 * when the TV reboots back onto the network, this recovers without manual
 * action. `reachable` reflects "device present AND state === device", which
 * is what the dashboard's ADB light reads via /health.
 *
 * Execution: every adb call uses execFile(adbBin, [args...]) — an argument
 * array, never a shell string. Preset args and the text payload are passed
 * as discrete array elements, so nothing is interpreted by a shell.
 */

import { execFile } from "node:child_process";
import { EventEmitter } from "node:events";
import { config, INTENTS } from "./config.js";

function run(bin, args, timeoutMs = 8000) {
  return new Promise((resolve, reject) => {
    execFile(bin, args, { timeout: timeoutMs }, (err, stdout, stderr) => {
      if (err) {
        err.stderr = stderr;
        return reject(err);
      }
      resolve({ stdout, stderr });
    });
  });
}

class ADBManager extends EventEmitter {
  constructor() {
    super();
    this.reachable = false;
    this._backoff = config.backoffStartMs;
    this._healthTimer = null;
    this._reconnectTimer = null;
    this._stopped = false;
  }

  _adb(args, timeoutMs) {
    // Always target the configured device; -s comes from config, not callers.
    return run(config.adbBin, ["-s", config.tvAdbAddr, ...args], timeoutMs);
  }

  async start() {
    this._stopped = false;
    await this._connect();
    this._startHealthLoop();
  }

  async _connect() {
    try {
      // `adb connect` is idempotent; safe to call repeatedly.
      await run(config.adbBin, ["connect", config.tvAdbAddr], 6000);
      this._backoff = config.backoffStartMs; // reset on a clean connect attempt
    } catch (e) {
      // connect failing is normal when the TV is off; health loop will retry.
      this.emit("log", `adb connect failed: ${e.message}`);
    }
  }

  _startHealthLoop() {
    if (this._healthTimer) clearInterval(this._healthTimer);
    const tick = async () => {
      const ok = await this._checkDevice();
      this._setReachable(ok);
      if (!ok && !this._stopped) this._scheduleReconnect();
    };
    tick();
    this._healthTimer = setInterval(tick, config.healthIntervalMs);
  }

  async _checkDevice() {
    try {
      const { stdout } = await run(config.adbBin, ["devices"], 5000);
      // Lines look like: "192.168.1.63:5555\tdevice" or "...\toffline".
      const line = stdout
        .split("\n")
        .map((l) => l.trim())
        .find((l) => l.startsWith(config.tvAdbAddr));
      return Boolean(line && /\bdevice$/.test(line));
    } catch {
      return false;
    }
  }

  _scheduleReconnect() {
    if (this._reconnectTimer) return; // already pending
    const delay = this._backoff;
    this._backoff = Math.min(this._backoff * 2, config.backoffMaxMs);
    this._reconnectTimer = setTimeout(async () => {
      this._reconnectTimer = null;
      if (this._stopped) return;
      await this._connect();
    }, delay);
  }

  _setReachable(v) {
    if (this.reachable === v) return;
    this.reachable = v;
    this.emit("reachable", v);
  }

  // ── Public command surface ──────────────────────────────────────────────

  async fireIntent(name) {
    const preset = INTENTS[name];
    if (!preset) {
      const err = new Error(`unknown intent: ${name}`);
      err.code = "UNKNOWN_INTENT";
      throw err;
    }
    if (!this.reachable) {
      const err = new Error("ADB not reachable");
      err.code = "ADB_DOWN";
      throw err;
    }
    if (preset.type === "am") {
      await this._adb(["shell", "am", ...preset.args]);
    } else if (preset.type === "monkey") {
      await this._adb([
        "shell",
        "monkey",
        "-p",
        preset.pkg,
        "-c",
        "android.intent.category.LAUNCHER",
        "1",
      ]);
    } else {
      throw new Error(`bad preset shape for ${name}`);
    }
    return true;
  }

  async sendText(text) {
    if (!this.reachable) {
      const err = new Error("ADB not reachable");
      err.code = "ADB_DOWN";
      throw err;
    }
    // adb shell input text treats the string as a single arg. Spaces must be
    // encoded as %s for `input text`; other shell metacharacters are NOT a
    // concern because execFile passes this as one argv element (no shell).
    const encoded = text.replace(/ /g, "%s");
    await this._adb(["shell", "input", "text", encoded]);
    return true;
  }

  async shutdown() {
    this._stopped = true;
    if (this._healthTimer) clearInterval(this._healthTimer);
    if (this._reconnectTimer) clearTimeout(this._reconnectTimer);
  }
}

export const adbManager = new ADBManager();
