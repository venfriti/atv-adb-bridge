import test from "node:test";
import assert from "node:assert/strict";
import { config, INTENTS } from "./config.js";

const SHELL_META = /[;&|`$<>\\]/;

test("every allowlisted intent preset uses a structured am arg-array or monkey package with zero shell metacharacters", () => {
  const names = Object.keys(INTENTS);
  assert.ok(names.length >= 6, "expected core TV app/system presets");

  for (const [name, spec] of Object.entries(INTENTS)) {
    if (spec.type === "am") {
      assert.ok(Array.isArray(spec.args) && spec.args.length > 0, `${name}: am args must be a non-empty array`);
      for (const arg of spec.args) {
        assert.equal(typeof arg, "string");
        assert.doesNotMatch(arg, SHELL_META, `${name}: unexpected shell metacharacter in arg "${arg}"`);
      }
    } else if (spec.type === "monkey") {
      assert.match(spec.pkg, /^[a-zA-Z0-9_.]+$/, `${name}: monkey package must be a valid Android package id`);
    } else {
      assert.fail(`${name}: unsupported intent type "${spec.type}"`);
    }
  }
});

test("supervisor reconnect backoff and health polling bounds are valid", () => {
  assert.ok(config.backoffStartMs > 0);
  assert.ok(config.backoffMaxMs >= config.backoffStartMs);
  assert.ok(config.healthIntervalMs > 0);
});
