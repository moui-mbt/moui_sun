#!/usr/bin/env node
import fs from "node:fs";
import process from "node:process";

const opts = {
  platform: "",
  backend: "",
  status: "",
  reason: "",
  route: "",
  backendVersion: "",
  platformVersion: "",
  toolchainVersion: "",
  repeatByteIdentical: false,
  compileStatus: "skipped",
  compiled: false,
  linked: false,
  archive: "",
  sharedLibrary: "",
  compileLog: "",
  systemLibraries: [],
  fallbackProbe: null,
  runs: [],
  skippedCases: [],
  out: "",
};

const args = process.argv.slice(2);
for (let index = 0; index < args.length; index++) {
  const flag = args[index];
  const value = args[index + 1] ?? "";
  switch (flag) {
  case "--platform":
    opts.platform = value;
    index++;
    break;
  case "--backend":
    opts.backend = value;
    index++;
    break;
  case "--status":
    opts.status = value;
    index++;
    break;
  case "--reason":
    opts.reason = value;
    index++;
    break;
  case "--route":
    opts.route = value;
    index++;
    break;
  case "--backend-version":
    opts.backendVersion = value;
    index++;
    break;
  case "--platform-version":
    opts.platformVersion = value;
    index++;
    break;
  case "--toolchain-version":
    opts.toolchainVersion = value;
    index++;
    break;
  case "--repeat-byte-identical":
    opts.repeatByteIdentical = value === "true";
    index++;
    break;
  case "--compile-status":
    opts.compileStatus = value;
    index++;
    break;
  case "--compiled":
    opts.compiled = value === "true";
    index++;
    break;
  case "--linked":
    opts.linked = value === "true";
    index++;
    break;
  case "--archive":
    opts.archive = value;
    index++;
    break;
  case "--shared-library":
    opts.sharedLibrary = value;
    index++;
    break;
  case "--compile-log":
    opts.compileLog = value;
    index++;
    break;
  case "--system-lib":
    if (value !== "") {
      opts.systemLibraries.push(value);
    }
    index++;
    break;
  case "--fallback-probe":
    opts.fallbackProbe = JSON.parse(value);
    index++;
    break;
  case "--run":
    opts.runs.push({ path: value });
    index++;
    break;
  case "--skip-case": {
    const separator = value.indexOf("=");
    if (separator <= 0) {
      throw new Error(`--skip-case needs id=reason: ${value}`);
    }
    opts.skippedCases.push({
      id: value.slice(0, separator),
      reason: value.slice(separator + 1),
    });
    index++;
    break;
  }
  case "--out":
    opts.out = value;
    index++;
    break;
  default:
    throw new Error(`unknown flag: ${flag}`);
  }
}
if (!opts.out || !opts.platform || !opts.backend || !opts.status || !opts.route) {
  throw new Error("manifest needs --out --platform --backend --status --route");
}

const compile = {
  status: opts.compileStatus,
  compiled: opts.compiled,
  linked: opts.linked,
  archive: opts.archive,
  systemLibraries: opts.systemLibraries,
  log: opts.compileLog,
};
if (opts.sharedLibrary) {
  compile.sharedLibrary = opts.sharedLibrary;
}
if (opts.fallbackProbe) {
  compile.fallbackProbe = opts.fallbackProbe;
}
const manifest = {
  schemaVersion: 1,
  platform: opts.platform,
  backend: opts.backend,
  status: opts.status,
  reason: opts.reason,
  route: opts.route,
  repeatByteIdentical: opts.repeatByteIdentical,
  backendVersion: opts.backendVersion,
  platformVersion: opts.platformVersion,
  toolchainVersion: opts.toolchainVersion,
  compile,
  runs: opts.runs,
  skippedCases: opts.skippedCases,
};
fs.writeFileSync(opts.out, `${JSON.stringify(manifest, null, 2)}\n`, "utf8");
