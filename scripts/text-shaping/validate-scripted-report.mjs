#!/usr/bin/env node
import fs from "node:fs";
import process from "node:process";

import { assertValidScriptedReport } from "./report_schema.mjs";

const reportPath = process.argv[2];
if (!reportPath) {
  console.error("usage: validate-scripted-report.mjs <scripted-report.json>");
  process.exit(2);
}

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
  assertValidScriptedReport(report);
  console.log(
    `${reportPath}: valid scripted-contract report (${report.totals.cases} cases, ${report.totals.passed} passed, runtimeObserved=false)`,
  );
} catch (error) {
  console.error(`${reportPath}: ${error.message}`);
  process.exit(1);
}
