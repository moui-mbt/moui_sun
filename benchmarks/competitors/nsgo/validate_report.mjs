import { readFileSync } from "node:fs";
import { resolve } from "node:path";

const expectedIds = [
  "rect",
  "rounded",
  "gradient",
  "shadow-cards-only",
  "text",
  "image",
  "clip",
  "transform",
  "layer",
];
const supportedByCompetitorSchema = new Set([
  "rect", "rounded", "gradient", "shadow", "text", "image", "clip", "transform", "layer",
]);

function fail(message) {
  console.error(`nsgo bench report invalid: ${message}`);
  process.exit(1);
}

function isFiniteNumber(value) {
  return typeof value === "number" && Number.isFinite(value);
}

function requireString(value, field) {
  if (typeof value !== "string" || value.length === 0) fail(`${field} must be a non-empty string`);
  return value;
}

const args = process.argv.slice(2);
if (args.length < 1) fail("usage: node benchmarks/competitors/nsgo/validate_report.mjs <report.json> [report.md] [--expect-all]");
const jsonPath = resolve(args[0]);
const mdPath = args[1] && args[1] !== "--expect-all" ? resolve(args[1]) : null;
const expectAll = args.includes("--expect-all");

let report;
try {
  report = JSON.parse(readFileSync(jsonPath, "utf8"));
} catch (error) {
  fail(`cannot read or parse ${jsonPath}: ${error.message}`);
}

if (report.schemaVersion !== 1) fail("schemaVersion must be 1");
if (report.kind !== "moui-sun-competitive-bench-report") fail("kind must be moui-sun-competitive-bench-report");
if (report.workloadClass !== "headless-cairo-drawing") fail("workloadClass must be headless-cairo-drawing");
if (!/^\d{4}-\d{2}-\d{2}$/.test(report.observedAt || "")) fail("observedAt must be an ISO date");
requireString(report.timezone, "timezone");
if (!report.framework || typeof report.framework !== "object") fail("framework must be an object");
if (report.framework.id !== "nsgo" || report.framework.name !== "NSGo") fail("framework must be nsgo/NSGo");
if (report.framework.version !== "v0.7.1-nightly.20261227") fail("framework.version must be the pinned nightly tag");
if (report.framework.commit !== "06aaa171e966189e5dfdf5729cbfae9d06911d65") fail("framework.commit must be the pinned tag commit");
if (!report.hardware || typeof report.hardware !== "object") fail("hardware must be an object");
for (const field of ["os", "arch", "cpu", "gpu", "powerMode"]) requireString(report.hardware[field], `hardware.${field}`);
if (!report.methodology || typeof report.methodology !== "object") fail("methodology must be an object");
const m = report.methodology;
if (m.sceneWidth !== 512 || m.sceneHeight !== 512) fail("methodology must stay fixed at 512x512");
if (m.scaleFactor !== 1) fail("methodology.scaleFactor must stay fixed at 1");
if (!Number.isInteger(m.warmup) || m.warmup < 1) fail("methodology.warmup must be an integer >= 1");
if (!Number.isInteger(m.samples) || m.samples < 5) fail("methodology.samples must be an integer >= 5");
if (m.iterations !== 1) fail("methodology.iterations must be 1");
if (typeof m.buildMode !== "string" || !["release", "debug"].includes(m.buildMode.toLowerCase())) fail("methodology.buildMode must be release or debug");
if (!m.entryPoint?.includes("nsgotest.Render")) fail("methodology.entryPoint must name nsgotest.Render");
if (!/^[0-9a-f]{64}$/.test(m.fontSha256 || "")) fail("methodology.fontSha256 must be a 64-char hex digest");
requireString(m.fontPath, "methodology.fontPath");
if (!Array.isArray(report.scenes) || report.scenes.length === 0) fail("scenes must be a non-empty array");
if (expectAll && report.scenes.length !== expectedIds.length) fail(`--expect-all requires all ${expectedIds.length} scenes`);

const seen = new Set();
for (const scene of report.scenes) {
  const id = requireString(scene.id, "scene.id");
  if (seen.has(id)) fail(`duplicate scene ${id}`);
  seen.add(id);
  if (!expectedIds.includes(id)) fail(`unexpected scene ${id}`);
  requireString(scene.description, `${id}.description`);
  if (!scene.size || scene.size.width !== 512 || scene.size.height !== 512) fail(`${id} size must be 512x512`);
  if (scene.iterations !== 1) fail(`${id} iterations must be 1`);
  if (scene.sampleCount !== m.samples) fail(`${id} sampleCount must match methodology.samples`);
  if (!scene.checksum?.startsWith("fnv1a32:")) fail(`${id} checksum must use fnv1a32 prefix`);
  if (scene.repeatChecksum !== scene.checksum) fail(`${id} repeatChecksum must equal checksum`);
  if (!/^[0-9a-f]{64}$/.test(scene.pngSha256 || "")) fail(`${id} pngSha256 must be a 64-char hex digest`);
  if (!Number.isInteger(scene.pngBytes) || scene.pngBytes <= 0) fail(`${id} pngBytes must be positive`);
  if (!Number.isInteger(scene.nonzeroPixels) || scene.nonzeroPixels <= 0) fail(`${id} nonzeroPixels must be positive`);
  if (!Number.isInteger(scene.opaquePixels) || scene.opaquePixels <= 0) fail(`${id} opaquePixels must be positive`);
  if (!Number.isInteger(scene.distinctPixels) || scene.distinctPixels < 2) fail(`${id} distinctPixels must be at least 2`);
  if (scene.unsupportedCommands !== 0) fail(`${id} unsupportedCommands must be 0`);
  if (!scene.correctness || scene.correctness.gate !== "passed") fail(`${id} correctness gate must be passed`);
  requireString(scene.correctness.reference, `${id}.correctness.reference`);
  const s = scene.statistics;
  if (!s || typeof s !== "object") fail(`${id} statistics must be an object`);
  for (const field of ["medianMs", "p95Ms", "minMs", "maxMs", "meanMs"]) {
    if (!isFiniteNumber(s[field]) || s[field] <= 0) fail(`${id} statistics.${field} must be positive and finite`);
  }
  if (!(s.minMs <= s.medianMs && s.medianMs <= s.maxMs && s.p95Ms >= s.medianMs)) fail(`${id} timing statistics are inconsistent`);
  if (!Array.isArray(s.samplesMs) || s.samplesMs.length !== scene.sampleCount) fail(`${id} samplesMs must contain sampleCount samples`);
  for (const sample of s.samplesMs) if (!isFiniteNumber(sample) || sample <= 0) fail(`${id} samplesMs entries must be positive and finite`);
}
if (expectAll) for (const id of expectedIds) if (!seen.has(id)) fail(`missing scene ${id}`);

if (!Array.isArray(report.unsupported) || report.unsupported.length === 0) fail("unsupported must be a non-empty array");
const unsupportedIds = new Set(report.unsupported.map(u => requireString(u?.id, "unsupported.id")));
if (!unsupportedIds.has("shadow")) fail("unsupported must record the full shadow scene boundary");
for (const entry of report.unsupported) {
  requireString(entry.reason, `unsupported.${entry.id}.reason`);
  requireString(entry.boundary, `unsupported.${entry.id}.boundary`);
}
if (!Array.isArray(report.notes) || !report.notes.some(n => /headless Cairo/i.test(n) && /not a GTK4/i.test(n))) {
  fail("notes must state headless Cairo only, not a GTK4 measurement");
}
if (mdPath) {
  let markdown;
  try {
    markdown = readFileSync(mdPath, "utf8");
  } catch (error) {
    fail(`cannot read ${mdPath}: ${error.message}`);
  }
  if (markdown.includes("NaN")) fail("Markdown report contains NaN");
  for (const id of seen) if (!markdown.includes(`| ${id} |`)) fail(`Markdown report is missing ${id}`);
  if (!/headless Cairo/i.test(markdown)) fail("Markdown report must state the headless Cairo workload class");
}
console.log(`nsgo bench report ok: ${report.scenes.length} scenes, 512x512, ${report.methodology.samples} samples`);
