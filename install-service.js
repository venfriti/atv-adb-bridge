/**
 * install-service.js  (Windows only)
 *
 * Registers the bridge as a real Windows service via node-windows, so the
 * SCM owns its lifecycle and starts it at boot — the same model as your Go
 * filedrop service, and more robust than a scheduled task for ordering and
 * crash-restart.
 *
 * node-windows is an OPTIONAL dependency installed only on the deploy box:
 *     npm install node-windows --no-save
 * Then, from an ELEVATED (Administrator) prompt:
 *     node install-service.js
 *
 * After install, this script also applies DelayedAutoStart via `sc config`,
 * because node-windows doesn't expose that flag directly. Delayed start lets
 * networking come up before the bridge tries to reach the TV — without it a
 * service can bind/connect too early after boot (the classic "not running
 * after reboot" bug). filedrop relies on the same flag.
 *
 * Set ATV_HOST (and any other env) here so the service has them; the SCM
 * does not inherit your shell environment.
 */

import { Service } from "node-windows";
import { execSync } from "node:child_process";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));

const SERVICE_NAME = "atv-bridge";

const svc = new Service({
  name: SERVICE_NAME,
  description: "Local Android TV remote bridge (Android TV Remote Protocol v2).",
  script: path.join(__dirname, "index.js"),
  // Env the service runs with. EDIT ATV_HOST to your TV's static IP.
  env: [
    { name: "NODE_ENV", value: "production" },
    { name: "ATV_HOST", value: process.env.ATV_HOST || "192.168.1.63" },
    { name: "ATV_HTTP_PORT", value: process.env.ATV_HTTP_PORT || "5742" },
    // Persist the cert outside the project dir so it survives reinstalls and
    // is never caught by git. ProgramData is the conventional spot.
    {
      name: "ATV_CERT_PATH",
      value: process.env.ATV_CERT_PATH || "C:\\ProgramData\\atv-bridge\\atv-cert.json",
    },
  ],
  // Restart policy: let the SCM relaunch on crash with a short grow-on-fail.
  wait: 2,
  grow: 0.5,
  maxRestarts: 10,
});

svc.on("install", () => {
  console.log(`${SERVICE_NAME} installed.`);
  try {
    // Apply delayed-auto start (node-windows can't set this itself).
    execSync(`sc config ${SERVICE_NAME} start= delayed-auto`, { stdio: "inherit" });
    console.log("DelayedAutoStart applied.");
  } catch (e) {
    console.warn("Could not set delayed-auto (set it manually with: sc config atv-bridge start= delayed-auto):", e.message);
  }
  svc.start();
  console.log("Service started. Manage with: sc query atv-bridge / net stop atv-bridge / net start atv-bridge");
});

svc.on("alreadyinstalled", () => {
  console.log(`${SERVICE_NAME} is already installed.`);
});

svc.on("error", (e) => {
  console.error("Service error:", e);
});

svc.install();
