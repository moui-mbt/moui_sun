#!/usr/bin/env node
import fs from "node:fs";
import path from "node:path";
import process from "node:process";

import { PLATFORMS, assertValidReport } from "./report_schema.mjs";

const args = process.argv.slice(2);
let expectedPlatform = "";
const reportPaths = [];
for (let index = 0; index < args.length; index += 1) {
  if (args[index] === "--platform") {
    expectedPlatform = args[++index] ?? "";
  } else {
    reportPaths.push(args[index]);
  }
}
if (reportPaths.length === 0) {
  console.error(
    "usage: validate-report.mjs <report.json> [...] [--platform linux|macos|windows]",
  );
  process.exit(2);
}
if (expectedPlatform && !PLATFORMS.includes(expectedPlatform)) {
  console.error("--platform must be linux, macos, or windows");
  process.exit(2);
}

let failures = 0;
for (const reportPath of reportPaths) {
  try {
    if (!fs.existsSync(reportPath) || !fs.statSync(reportPath).isFile()) {
      throw new Error(`report file is missing: ${reportPath}`);
    }
    let text = fs.readFileSync(reportPath, "utf8");
    if (text.charCodeAt(0) === 0xfeff) {
      text = text.slice(1);
    }
    let report;
    try {
      report = JSON.parse(text);
    } catch (error) {
      throw new Error(`malformed JSON in ${reportPath}: ${error.message}`);
    }
    assertValidReport(report, {
      label: path.resolve(reportPath),
      reportPath: path.resolve(reportPath),
      expectedPlatform: expectedPlatform || undefined,
      verifyFiles: true,
    });
    console.log(
      `${reportPath}: valid ${report.platform}/${report.arch} ${report.status} report`,
    );
  } catch (error) {
    failures += 1;
    console.error(`${reportPath}: ${error.message}`);
  }
}
if (failures > 0) {
  process.exit(1);
}
