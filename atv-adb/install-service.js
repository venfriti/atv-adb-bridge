/**
 * install-service.js  (Windows only)
 *
 * Registers atv-adb as a real Windows service via node-windows so the SCM
 * owns its lifecycle and starts it at boot — same pattern as atv-bridge.
 *
 * node-windows is an OPTIONAL dependency — install it only on the deploy box:
 *     npm install node-windows --no-save
 * Then, from an ELEVATED (Administrator) prompt:
 *     node install-service.js
 *
 * ADB note: the SYSTEM account must be able to reach the adb binary.
 * The default below points to the Android SDK platform-tools. If SYSTEM
 * can't read that path, copy adb.exe somewhere system-wide (e.g.
 * C:\Windows\System32\adb.exe) and set ADB_BIN below accordingly.
 */

import { Service } from "node-windows";
import { execSync } from "node:child_process";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));

const SERVICE_NAME = "atv-adb";

const svc = new Service({
  name: SERVICE_NAME,
  description: "ADB intent service for the TV remote dashboard (app launches, text entry).",
  script: path.join(__dirname, "index.js"),
  env: [
    { name: "ATV_ADB_ADDR", value: process.env.ATV_ADB_ADDR || "192.168.1.63:5555" },
    {
      name: "ADB_BIN",
      value:
        process.env.ADB_BIN ||
        "C:\\Users\\tolu\\AppData\\Local\\Android\\Sdk\\platform-tools\\adb.exe",
    },
    { name: "ADB_HTTP_PORT", value: process.env.ADB_HTTP_PORT || "8090" },
    {
      name: "ADB_ALLOWED_ORIGINS",
      value: process.env.ADB_ALLOWED_ORIGINS || "http://localhost:5742,http://localhost:5173",
    },
  ],
  wait: 2,
  grow: 0.5,
  maxRestarts: 10,
});

svc.on("install", () => {
  console.log(`${SERVICE_NAME} installed.`);
  try {
    execSync(`sc config ${SERVICE_NAME} start= delayed-auto`, { stdio: "inherit" });
    console.log("DelayedAutoStart applied.");
  } catch (e) {
    console.warn("Could not set delayed-auto:", e.message);
  }
  svc.start();
  console.log("Service started. Manage with: sc query atv-adb / net stop atv-adb / net start atv-adb");
});

svc.on("alreadyinstalled", () => {
  console.log(`${SERVICE_NAME} is already installed.`);
});

svc.on("error", (e) => {
  console.error("Service error:", e);
});

svc.install();
