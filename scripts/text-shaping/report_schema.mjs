import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";

export const REPORT_SCHEMA_VERSION = 1;
export const REPORT_KIND = "moui-sun-text-shaping-proof";
export const STATUSES = ["passed", "skipped", "compile-only", "incomplete"];
export const PLATFORMS = ["linux", "macos", "windows"];
export const BACKENDS = ["harfbuzz", "coretext", "directwrite"];
export const EVIDENCE_BOUNDARY =
  "host-local-system-font-runtime-observation; not cross-platform identical glyph ids and not physical-desktop L3";

const ALLOWED_FLAGS = new Set([
  "ligature",
  "mark",
  "contextual",
  "substitute",
]);

const REQUIRED_SYSTEM_LIBRARIES = {
  harfbuzz: ["harfbuzz"],
  coretext: ["CoreText", "CoreFoundation", "AppKit"],
  directwrite: ["DWrite", "OleAut32", "User32"],
};

export function canonicalJson(value) {
  if (value === null) {
    return "null";
  }
  if (typeof value === "number") {
    if (!Number.isFinite(value)) {
      throw new Error("canonical JSON cannot encode a non-finite number");
    }
    return Object.is(value, -0) ? "0" : JSON.stringify(value);
  }
  if (typeof value === "boolean") {
    return value ? "true" : "false";
  }
  if (typeof value === "string") {
    return JSON.stringify(value);
  }
  if (Array.isArray(value)) {
    return `[${value.map(canonicalJson).join(",")}]`;
  }
  if (typeof value === "object") {
    const keys = Object.keys(value).sort();
    return `{${keys
      .map(key => `${JSON.stringify(key)}:${canonicalJson(value[key])}`)
      .join(",")}}`;
  }
  throw new Error(`canonical JSON cannot encode ${typeof value}`);
}

function sha256(text) {
  return crypto.createHash("sha256").update(text, "utf8").digest("hex");
}

export function caseChecksum(caseRecord) {
  const copy = { ...caseRecord };
  delete copy.checksum;
  return sha256(canonicalJson(copy));
}

export function reportChecksum(report) {
  const copy = { ...report };
  delete copy.checksum;
  return sha256(canonicalJson(copy));
}

export function computeCaseProperties(caseRecord) {
  const glyphs = caseRecord.glyphs ?? [];
  const glyphCount = glyphs.length;
  const advanceCount = glyphs.filter(glyph => glyph.xAdvance > 0).length;
  let sumAdvance = 0;
  for (const glyph of glyphs) {
    sumAdvance += glyph.xAdvance;
  }
  const clusters = glyphs.map(glyph => glyph.clusterOffset);
  let clusterMonotonic = true;
  for (let index = 1; index < clusters.length; index++) {
    if (caseRecord.direction === "rtl") {
      if (clusters[index] > clusters[index - 1]) {
        clusterMonotonic = false;
      }
    } else if (clusters[index] < clusters[index - 1]) {
      clusterMonotonic = false;
    }
  }
  const uniqueClusters = new Set(clusters).size;
  const collapseObserved =
    glyphCount > 0 &&
    uniqueClusters < String(caseRecord.text ?? "").length;
  const markOffsetObserved = glyphs.some(
    glyph =>
      Array.isArray(glyph.flags) &&
      glyph.flags.includes("mark") &&
      (glyph.xOffset !== 0 || glyph.yOffset !== 0),
  );
  return {
    glyphCount,
    advanceCount,
    widthConsistent:
      Number.isFinite(caseRecord.totalAdvance) &&
      Math.abs(caseRecord.totalAdvance - sumAdvance) <= 0.01,
    clusterMonotonic,
    collapseObserved,
    markOffsetObserved,
  };
}

function require(condition, message) {
  if (!condition) {
    throw new Error(message);
  }
}

function nonEmptyString(value) {
  return typeof value === "string" && value.trim().length > 0;
}

function finiteNumber(value) {
  return typeof value === "number" && Number.isFinite(value);
}

function validateMetrics(metrics, label) {
  require(metrics && typeof metrics === "object", `${label}: metrics missing`);
  if (metrics.status === "present") {
    require(
      finiteNumber(metrics.ascent) && metrics.ascent >= 0,
      `${label}: metric ascent must be finite and non-negative`,
    );
    require(
      finiteNumber(metrics.descent) && metrics.descent >= 0,
      `${label}: metric descent must be finite and non-negative`,
    );
  } else if (metrics.status === "absent") {
    require(nonEmptyString(metrics.reason), `${label}: absent metric reason missing`);
  } else {
    throw new Error(`${label}: metrics.status must be present or absent`);
  }
}

function validateCompile(compile, backend, label) {
  require(compile && typeof compile === "object", `${label}: compile missing`);
  require(
    ["passed", "skipped", "compile-only", "incomplete", "failed"].includes(
      compile.status,
    ),
    `${label}: compile.status invalid`,
  );
  require(typeof compile.compiled === "boolean", `${label}: compiled must be boolean`);
  require(typeof compile.linked === "boolean", `${label}: linked must be boolean`);
  require(
    Array.isArray(compile.systemLibraries),
    `${label}: systemLibraries must be an array`,
  );
  if (compile.status === "passed") {
    require(compile.compiled === true, `${label}: passed compile must have compiled=true`);
    require(compile.linked === true, `${label}: passed compile must have linked=true`);
    require(nonEmptyString(compile.archive), `${label}: archive is empty`);
    const required = REQUIRED_SYSTEM_LIBRARIES[backend];
    for (const library of required) {
      require(
        compile.systemLibraries.some(entry =>
          String(entry).toLowerCase().includes(library.toLowerCase()),
        ),
        `${label}: systemLibraries is missing ${library}`,
      );
    }
  }
}

function validateFont(font, label) {
  require(font && typeof font === "object", `${label}: font entry missing`);
  require(nonEmptyString(font.id), `${label}: font id is empty`);
  require(nonEmptyString(font.path), `${label}: font path is empty`);
  require(
    /^[a-f0-9]{64}$/.test(String(font.sha256)),
    `${label}: font sha256 must be 64 lowercase hex characters`,
  );
  require(
    Number.isInteger(font.bytes) && font.bytes > 0,
    `${label}: font bytes must be a positive integer`,
  );
}

function validateCase(caseRecord, fontsById, label) {
  require(caseRecord && typeof caseRecord === "object", `${label}: case missing`);
  require(nonEmptyString(caseRecord.id), `${label}: case id is empty`);
  require(typeof caseRecord.text === "string", `${label}: case text must be a string`);
  require(
    /^[A-Za-z]{4}$/.test(String(caseRecord.script)),
    `${label}: script must be four ASCII letters`,
  );
  require(
    typeof caseRecord.language === "string" &&
      caseRecord.language.length <= 64 &&
      /^[A-Za-z0-9_-]*$/.test(caseRecord.language),
    `${label}: language must be a bounded BCP47 ASCII tag`,
  );
  require(
    ["ltr", "rtl"].includes(caseRecord.direction),
    `${label}: direction must be ltr or rtl`,
  );
  require(
    finiteNumber(caseRecord.pointSize) &&
      caseRecord.pointSize > 0 &&
      caseRecord.pointSize <= 1024,
    `${label}: pointSize is outside 0..1024`,
  );
  require(
    nonEmptyString(caseRecord.fontId) && fontsById.has(caseRecord.fontId),
    `${label}: fontId does not reference a recorded font`,
  );
  require(
    Number.isInteger(caseRecord.glyphCount) &&
      caseRecord.glyphCount >= 0 &&
      caseRecord.glyphCount <= 4096,
    `${label}: glyphCount must be an integer within 0..4096`,
  );
  require(
    Number.isInteger(caseRecord.advanceCount) &&
      caseRecord.advanceCount >= 0,
    `${label}: advanceCount must be a non-negative integer`,
  );
  require(
    finiteNumber(caseRecord.totalAdvance) && caseRecord.totalAdvance >= 0,
    `${label}: totalAdvance must be finite and non-negative`,
  );
  validateMetrics(caseRecord.metrics, label);
  require(Array.isArray(caseRecord.glyphs), `${label}: glyphs must be an array`);
  require(
    caseRecord.glyphs.length === caseRecord.glyphCount,
    `${label}: glyphCount does not match glyphs.length`,
  );
  for (let index = 0; index < caseRecord.glyphs.length; index++) {
    const glyph = caseRecord.glyphs[index];
    const glyphLabel = `${label} glyph ${index}`;
    require(glyph && typeof glyph === "object", `${glyphLabel}: missing`);
    require(
      Number.isInteger(glyph.glyphId) && glyph.glyphId >= 0,
      `${glyphLabel}: glyphId invalid`,
    );
    require(
      Number.isInteger(glyph.clusterOffset) &&
        glyph.clusterOffset >= 0 &&
        glyph.clusterOffset <= caseRecord.text.length,
      `${glyphLabel}: clusterOffset outside source text`,
    );
    for (const key of ["xAdvance", "yAdvance", "xOffset", "yOffset"]) {
      require(finiteNumber(glyph[key]), `${glyphLabel}: ${key} is not finite`);
    }
    require(
      Array.isArray(glyph.flags) &&
        new Set(glyph.flags).size === glyph.flags.length &&
        glyph.flags.every(flag => ALLOWED_FLAGS.has(flag)),
      `${glyphLabel}: flags must contain unique ligature/mark/contextual/substitute values`,
    );
  }
  const computed = computeCaseProperties(caseRecord);
  require(
    computed.glyphCount === caseRecord.glyphCount,
    `${label}: computed glyph count mismatch`,
  );
  require(
    computed.advanceCount === caseRecord.advanceCount,
    `${label}: advanceCount does not match nonzero glyph advances`,
  );
  require(
    computed.widthConsistent && caseRecord.widthConsistent === true,
    `${label}: glyph advances do not sum to totalAdvance`,
  );
  require(
    computed.clusterMonotonic && caseRecord.clusterMonotonic === true,
    `${label}: cluster offsets are not monotonic for direction`,
  );
  require(
    computed.collapseObserved === caseRecord.collapseObserved,
    `${label}: collapseObserved does not match observable cluster collapse`,
  );
  require(
    computed.markOffsetObserved === caseRecord.markOffsetObserved,
    `${label}: markOffsetObserved does not match glyph offsets`,
  );
  require(
    /^[a-f0-9]{64}$/.test(String(caseRecord.checksum)) &&
      caseRecord.checksum === caseChecksum(caseRecord),
    `${label}: case checksum mismatch`,
  );
  if (caseRecord.id === "empty_text") {
    require(
      caseRecord.glyphCount === 0 && caseRecord.totalAdvance === 0,
      `${label}: empty text must have no glyphs or advance`,
    );
  } else {
    require(
      caseRecord.glyphCount > 0 && caseRecord.totalAdvance > 0,
      `${label}: non-empty proof case must observe glyphs and positive width`,
    );
  }
  if (caseRecord.id === "latin_ligature") {
    require(
      caseRecord.collapseObserved === true,
      `${label}: supported Latin ligature proof must observe cluster collapse`,
    );
  }
  if (
    caseRecord.id === "arabic_contextual" ||
    caseRecord.id === "arabic_mark"
  ) {
    const hasContextualEvidence = caseRecord.glyphs.some(glyph =>
      glyph.flags.some(flag =>
        ["ligature", "contextual", "substitute"].includes(flag),
      ),
    );
    require(
      hasContextualEvidence || caseRecord.collapseObserved === true,
      `${label}: Arabic proof did not observe contextual shaping evidence`,
    );
  }
  if (caseRecord.id === "arabic_mark") {
    require(
      caseRecord.glyphs.some(glyph => glyph.flags.includes("mark")),
      `${label}: Arabic mark proof must observe a mark flag`,
    );
  }
  if (
    caseRecord.id === "devanagari_cluster" ||
    caseRecord.id === "devanagari_combining_mark"
  ) {
    require(
      caseRecord.collapseObserved || caseRecord.markOffsetObserved,
      `${label}: Devanagari proof did not observe cluster collapse or mark placement`,
    );
  }
}

function verifyFontFiles(font, label) {
  require(
    fs.existsSync(font.path) && fs.statSync(font.path).isFile(),
    `${label}: recorded font file does not exist at ${font.path}`,
  );
  const bytes = fs.readFileSync(font.path);
  require(
    bytes.length === font.bytes,
    `${label}: recorded font byte size ${font.bytes} does not match ${bytes.length}`,
  );
  const digest = crypto.createHash("sha256").update(bytes).digest("hex");
  require(
    digest === font.sha256,
    `${label}: recorded font SHA-256 does not match ${font.path}`,
  );
}

function verifyArtifact(filePath, label) {
  if (filePath === "" || filePath === undefined) {
    return;
  }
  require(
    fs.existsSync(filePath) && fs.statSync(filePath).isFile(),
    `${label}: artifact file missing at ${filePath}`,
  );
}

export function assertValidReport(report, options = {}) {
  const label = options.label ?? "report";
  const verifyFiles = options.verifyFiles !== false;
  require(report && typeof report === "object" && !Array.isArray(report),
    `${label}: report must be a JSON object`);
  require(
    report.schemaVersion === REPORT_SCHEMA_VERSION,
    `${label}: schemaVersion must be 1`,
  );
  require(report.kind === REPORT_KIND, `${label}: unexpected kind ${report.kind}`);
  require(
    PLATFORMS.includes(report.platform),
    `${label}: platform must be linux, macos, or windows`,
  );
  require(
    BACKENDS.includes(report.backend),
    `${label}: backend must be harfbuzz, coretext, or directwrite`,
  );
  if (options.expectedPlatform) {
    require(
      report.platform === options.expectedPlatform,
      `${label}: expected platform ${options.expectedPlatform}, observed ${report.platform}`,
    );
  }
  if (options.expectedBackend) {
    require(
      report.backend === options.expectedBackend,
      `${label}: expected backend ${options.expectedBackend}, observed ${report.backend}`,
    );
  }
  require(
    STATUSES.includes(report.status),
    `${label}: status must be passed, skipped, compile-only, or incomplete`,
  );
  require(nonEmptyString(report.route), `${label}: route is empty`);
  require(
    nonEmptyString(report.evidenceBoundary) &&
      report.evidenceBoundary.includes("host-local") &&
      report.evidenceBoundary.includes("not cross-platform"),
    `${label}: evidenceBoundary must state host-local and not cross-platform`,
  );
  require(
    report.capabilities &&
      report.capabilities.TextShaping === "partial" &&
      report.capabilities.EmojiText === "partial",
    `${label}: capabilities must remain TextShaping=partial and EmojiText=partial`,
  );
  require(
    Array.isArray(report.promotions) && report.promotions.length === 0,
    `${label}: promotions must be empty; evidence does not justify capability promotion`,
  );
  require(
    report.physicalDesktopL3 === false,
    `${label}: report must not claim physical-desktop L3`,
  );
  require(
    report.crossPlatformGlyphIdentity === false,
    `${label}: report must not claim cross-platform glyph identity`,
  );
  require(
    report.colorEmojiObserved === false,
    `${label}: report must not fabricate color-emoji observation`,
  );
  require(
    typeof report.runtimeObserved === "boolean",
    `${label}: runtimeObserved must be boolean`,
  );
  require(
    typeof report.compileOnly === "boolean",
    `${label}: compileOnly must be boolean`,
  );
  require(
    typeof report.repeatByteIdentical === "boolean",
    `${label}: repeatByteIdentical must be boolean`,
  );
  validateCompile(report.compile, report.backend, label);
  if (verifyFiles && report.compile.status === "passed") {
    verifyArtifact(report.compile.archive, `${label}.compile.archive`);
    verifyArtifact(report.compile.sharedLibrary, `${label}.compile.sharedLibrary`);
  }
  require(Array.isArray(report.fonts), `${label}: fonts must be an array`);
  require(Array.isArray(report.cases), `${label}: cases must be an array`);
  require(
    Array.isArray(report.skippedCases),
    `${label}: skippedCases must be an array`,
  );
  for (const skipped of report.skippedCases) {
    require(
      skipped && nonEmptyString(skipped.id) && nonEmptyString(skipped.reason),
      `${label}: skippedCases entries need id and reason`,
    );
    require(
      skipped.reason.startsWith("SKIP:"),
      `${label}: skippedCases reason must begin with SKIP:`,
    );
  }

  if (report.status === "passed") {
    require(report.runtimeObserved === true, `${label}: passed report must observe runtime`);
    require(report.compileOnly === false, `${label}: passed report must not be compile-only`);
    require(report.repeatByteIdentical === true, `${label}: passed proof must be byte-identical on repeat`);
    require(report.compile.status === "passed", `${label}: passed report needs passed compile/link`);
    require(nonEmptyString(report.backendVersion), `${label}: backendVersion is empty`);
    require(nonEmptyString(report.platformVersion), `${label}: platformVersion is empty`);
    require(nonEmptyString(report.toolchainVersion), `${label}: toolchainVersion is empty`);
    require(report.fonts.length > 0, `${label}: passed report needs a recorded system font`);
    require(report.cases.length > 0, `${label}: passed report needs runtime cases`);
    const fontIds = new Set();
    for (const font of report.fonts) {
      validateFont(font, `${label}.fonts`);
      require(!fontIds.has(font.id), `${label}: duplicate font id ${font.id}`);
      fontIds.add(font.id);
      if (verifyFiles) {
        verifyFontFiles(font, `${label}.font ${font.id}`);
      }
    }
    const fontsById = new Map(report.fonts.map(font => [font.id, font]));
    const caseIds = new Set();
    for (const caseRecord of report.cases) {
      require(!caseIds.has(caseRecord.id), `${label}: duplicate case id ${caseRecord.id}`);
      caseIds.add(caseRecord.id);
      validateCase(caseRecord, fontsById, `${label}.case ${caseRecord.id}`);
    }
    const totals = report.totals;
    require(totals && typeof totals === "object", `${label}: totals missing`);
    require(
      totals.cases === report.cases.length &&
        totals.glyphs ===
          report.cases.reduce((sum, entry) => sum + entry.glyphCount, 0) &&
        totals.advances ===
          report.cases.reduce((sum, entry) => sum + entry.advanceCount, 0) &&
        totals.skippedCases === report.skippedCases.length,
      `${label}: totals do not match recorded cases`,
    );
    require(
      /^[a-f0-9]{64}$/.test(String(report.checksum)) &&
        report.checksum === reportChecksum(report),
      `${label}: report checksum mismatch`,
    );
  } else {
    require(report.runtimeObserved === false, `${label}: non-passed report must not claim runtime observation`);
    require(report.backendVersion === "", `${label}: non-passed report must not record backend runtime version`);
    require(report.fonts.length === 0, `${label}: non-passed report must not record runtime fonts`);
    require(report.cases.length === 0, `${label}: non-passed report must not record runtime cases`);
    require(report.checksum === "", `${label}: non-passed report must have empty checksum`);
    const totals = report.totals;
    require(totals && totals.cases === 0 && totals.glyphs === 0 &&
      totals.advances === 0 && totals.skippedCases === report.skippedCases.length,
      `${label}: non-passed totals must be zero except skippedCases`);
    if (report.status === "skipped") {
      require(report.compileOnly === false, `${label}: skipped report must not be compile-only`);
      require(nonEmptyString(report.reason) && report.reason.startsWith("SKIP:"),
        `${label}: skipped report needs an explicit SKIP: reason`);
      require(report.compile.compiled === false && report.compile.linked === false,
        `${label}: skipped report must not claim compile/link`);
    } else if (report.status === "compile-only") {
      require(report.compileOnly === true, `${label}: compile-only status must set compileOnly=true`);
      require(nonEmptyString(report.reason) && report.reason.startsWith("compile-only:"),
        `${label}: compile-only report needs a compile-only: reason`);
      require(report.compile.status === "passed" && report.compile.compiled === true &&
        report.compile.linked === true,
        `${label}: compile-only report must record real compile/link`);
      require(nonEmptyString(report.toolchainVersion),
        `${label}: compile-only report needs toolchain version`);
    } else {
      require(report.compileOnly === false, `${label}: incomplete report must not be compile-only`);
      require(nonEmptyString(report.reason) && report.reason.startsWith("incomplete:"),
        `${label}: incomplete report needs an incomplete: reason`);
    }
  }
}
