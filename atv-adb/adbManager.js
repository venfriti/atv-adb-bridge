/**
 * adbManager.js
 *
 * Per-request ADB execution. There is no fixed supervisor or pre-connected
 * device — every command does `adb connect <target>` first (idempotent, fast
 * when already connected) then runs the command against that target.
 *
 * Target is a `host:port` string passed by the caller, validated in routes.js
 * before reaching here. The default when no target is given is config.tvAdbAddr.
 *
 * All adb calls use execFile with an argument array — never a shell string.
 */

import { execFile } from "node:child_process";
import { config, INTENTS } from "./config.js";

function run(bin, args, timeoutMs = 8000) {
  return new Promise((resolve, reject) => {
    execFile(bin, args, { timeout: timeoutMs }, (err, stdout, stderr) => {
      if (err) { err.stderr = stderr; return reject(err); }
      resolve({ stdout, stderr });
    });
  });
}

class ADBManager {
  // Connect and check whether the device is fully authorized.
  // Returns true if `adb devices` shows the target with state "device".
  async connectAndCheck(target) {
    try {
      await run(config.adbBin, ["connect", target], 6000);
      const { stdout } = await run(config.adbBin, ["devices"], 5000);
      const line = stdout
        .split("\n")
        .map((l) => l.trim())
        .find((l) => l.startsWith(target));
      return Boolean(line && /\bdevice$/.test(line));
    } catch {
      return false;
    }
  }

  // For the /health endpoint.
  async checkReachable(target) {
    return this.connectAndCheck(target);
  }

  async fireIntent(target, name) {
    const preset = INTENTS[name];
    if (!preset) {
      const err = new Error(`unknown intent: ${name}`);
      err.code = "UNKNOWN_INTENT";
      throw err;
    }
    const ok = await this.connectAndCheck(target);
    if (!ok) {
      const err = new Error(`ADB not reachable: ${target}`);
      err.code = "ADB_DOWN";
      throw err;
    }
    if (preset.type === "am") {
      await run(config.adbBin, ["-s", target, "shell", "am", ...preset.args]);
    } else if (preset.type === "monkey") {
      await run(config.adbBin, [
        "-s", target, "shell", "monkey",
        "-p", preset.pkg,
        "-c", "android.intent.category.LAUNCHER",
        "1",
      ]);
    } else {
      throw new Error(`bad preset shape for ${name}`);
    }
    return true;
  }

  async reconnect(target) {
    try {
      await run(config.adbBin, ["disconnect", target], 5000);
    } catch {
      // disconnect can fail if nothing was connected — that's fine
    }
    return this.connectAndCheck(target);
  }

  async sendText(target, text) {
    const ok = await this.connectAndCheck(target);
    if (!ok) {
      const err = new Error(`ADB not reachable: ${target}`);
      err.code = "ADB_DOWN";
      throw err;
    }
    // Spaces must be encoded as %s for `input text`. execFile passes this as
    // a single argv element so no other shell metacharacters need escaping.
    const encoded = text.replace(/ /g, "%s");
    await run(config.adbBin, ["-s", target, "shell", "input", "text", encoded]);
    return true;
  }
}

export const adbManager = new ADBManager();
