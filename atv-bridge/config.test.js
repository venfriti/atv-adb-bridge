import test from "node:test";
import assert from "node:assert/strict";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { config } from "./config.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));

test("certPath resolves module-relative and cwd-independently by default", () => {
  assert.ok(path.isAbsolute(config.certPath), "certPath must be absolute");
  if (!process.env.ATV_CERT_PATH) {
    assert.equal(config.certPath, path.join(__dirname, "atv-cert.json"));
  }
});

test("supervisor backoff and staleness thresholds satisfy ordering invariants", () => {
  assert.ok(config.backoffStartMs > 0);
  assert.ok(config.backoffMaxMs >= config.backoffStartMs);
  assert.ok(config.staleAfterMs > 0);
  assert.equal(config.pairingPort, 6467);
  assert.equal(config.remotePort, 6466);
});
