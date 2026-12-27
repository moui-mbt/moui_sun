import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";

const registry = JSON.parse(readFileSync(new URL("competitor-adapters.json", import.meta.url), "utf8"));

test("registry lists Rune, MyGo, GPUI, and NSGo with exact identities", () => {
  assert.deepEqual(registry.adapters.map(a => a.id), ["rune", "mygo", "gpui", "nsgo"]);
  const byId = Object.fromEntries(registry.adapters.map(a => [a.id, a]));
  assert.equal(byId.mygo.identity.commit, "de401c21db371f73ddabc8e84c596c78105f31ac");
  assert.equal(byId.nsgo.identity.commit, "79fd848b9186e02fed5d485c0dfa1da4a83e7ee4");
  assert.equal(byId.gpui.identity.commit, "531fd5df2f7fb9c6f8406f885c5254dfa5755ba9");
  assert.equal(byId.rune.repository, "https://github.com/anomalyco/rune");
});

test("no adapter claims a measurement: every entry is unknown with a blocker", () => {
  for (const adapter of registry.adapters) {
    assert.equal(adapter.status, "unknown", adapter.id);
    assert.ok(adapter.blocker.length > 10, adapter.id);
    assert.deepEqual(adapter.evidence, [], adapter.id);
  }
});

test("protocol stays the fixed nine-scene 512x512 protocol", () => {
  assert.equal(registry.protocol.sceneWidth, 512);
  assert.equal(registry.protocol.samples, 7);
  assert.equal(registry.protocol.sceneIds.length, 9);
});
