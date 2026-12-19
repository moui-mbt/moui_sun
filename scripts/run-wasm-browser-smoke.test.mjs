#!/usr/bin/env node

import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { existsSync, mkdtempSync } from "node:fs";
import { createServer } from "node:http";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";

import {
  cleanupResources,
  removeUserDataDir,
  stopChrome,
  stopServer,
} from "./run-wasm-browser-smoke.mjs";

const delay = milliseconds =>
  new Promise(resolveDelay => setTimeout(resolveDelay, milliseconds));

const waitFor = async (predicate, timeoutMs, intervalMs) => {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    if (predicate()) return true;
    await delay(intervalMs);
  }
  return predicate();
};

const listen = async () => {
  const server = createServer((_request, response) => {
    response.writeHead(200, { "Content-Type": "text/plain" });
    response.end("ok");
  });
  await new Promise((resolveListen, reject) => {
    server.once("error", reject);
    server.listen(0, "127.0.0.1", resolveListen);
  });
  return server;
};

test("cleanupResources closes the localhost server when Chrome cleanup throws", async () => {
  const server = await listen();
  assert.equal(server.listening, true);
  const warnings = [];

  await cleanupResources({
    cdp: { close() {} },
    chrome: { child: { pid: 12345 }, userDataDir: "/tmp/unused-profile" },
    server,
    stopChromeImpl: async () => {
      const error = new Error(
        "ENOTEMPTY: directory not empty, rmdir '/tmp/profile/Default/Cache'",
      );
      error.code = "ENOTEMPTY";
      throw error;
    },
    stopServerImpl: stopServer,
    onWarning: message => warnings.push(message),
  });

  assert.equal(server.listening, false);
  assert.ok(
    warnings.some(message => message.includes("ENOTEMPTY")),
    "Chrome cleanup failure must be reported as a warning",
  );
});

test("removeUserDataDir retries transient ENOTEMPTY and EBUSY errors", async () => {
  const transientCodes = ["ENOTEMPTY", "EBUSY"];
  const waits = [];
  let attempts = 0;

  const result = await removeUserDataDir("/tmp/simulated-profile", {
    rmImpl: () => {
      attempts += 1;
      if (attempts <= transientCodes.length) {
        const error = new Error(
          `${transientCodes[attempts - 1]}: transient cleanup race`,
        );
        error.code = transientCodes[attempts - 1];
        throw error;
      }
    },
    retryDelaysMs: [5, 7],
    sleepImpl: async milliseconds => {
      waits.push(milliseconds);
    },
  });

  assert.deepEqual(result, { removed: true, attempts: 3, error: null });
  assert.deepEqual(waits, [5, 7]);
});

test("removeUserDataDir returns a bounded failure for persistent ENOTEMPTY", async () => {
  let attempts = 0;

  const result = await removeUserDataDir("/tmp/simulated-profile", {
    rmImpl: () => {
      attempts += 1;
      const error = new Error("ENOTEMPTY: directory not empty");
      error.code = "ENOTEMPTY";
      throw error;
    },
    retryDelaysMs: [0, 0],
    sleepImpl: async () => {},
  });

  assert.equal(result.removed, false);
  assert.equal(result.attempts, 3);
  assert.equal(result.error.code, "ENOTEMPTY");
});

test(
  "stopChrome terminates the Chrome-style process group and removes an active profile",
  { skip: process.platform === "win32" },
  async () => {
    const userDataDir = mkdtempSync(
      join(tmpdir(), "moui-sun-stop-chrome-test-"),
    );
    const writerScript = `
const { spawn } = require("node:child_process");
const fs = require("node:fs");
const dir = process.argv[1];
const cacheDir = dir + "/Default/Cache";
fs.mkdirSync(cacheDir, { recursive: true });
spawn(
  process.execPath,
  [
    "-e",
    "const fs=require('node:fs');const dir=process.argv[1];setInterval(()=>{fs.mkdirSync(dir+'/Default/Cache',{recursive:true});fs.writeFileSync(dir+'/Default/Cache/blob',String(Date.now()));},20);",
    dir
  ],
  { stdio: "ignore" }
);
setInterval(() => {
  fs.mkdirSync(cacheDir, { recursive: true });
  fs.writeFileSync(cacheDir + "/blob", String(Date.now()));
}, 20);
`;

    const child = spawn(process.execPath, ["-e", writerScript, userDataDir], {
      detached: true,
      stdio: "ignore",
    });

    try {
      assert.equal(
        await waitFor(
          () => existsSync(join(userDataDir, "Default", "Cache", "blob")),
          3000,
          20,
        ),
        true,
        "test writer did not create cache files",
      );

      const result = await stopChrome({ child, userDataDir });
      assert.deepEqual(result.warnings, []);
      assert.ok(
        child.exitCode !== null || child.signalCode !== null,
        "Chrome launcher process must exit",
      );

      await delay(200);
      assert.equal(
        existsSync(userDataDir),
        false,
        "a surviving child recreated the profile directory",
      );
    } finally {
      await stopChrome({ child, userDataDir });
    }
  },
);
