/**
 * uninstall-service.js  (Windows only)
 *
 * Removes the atv-adb Windows service. Run from an ELEVATED prompt:
 *     node uninstall-service.js
 */

import { Service } from "node-windows";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));

const svc = new Service({
  name: "atv-adb",
  script: path.join(__dirname, "index.js"),
});

svc.on("uninstall", () => {
  console.log("atv-adb uninstalled.");
});
svc.on("error", (e) => console.error("Service error:", e));

svc.uninstall();
