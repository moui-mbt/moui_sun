#!/usr/bin/env node

// The lab intentionally depends on a sibling MoUI checkout. Fail with an
// actionable message before MoonBit produces a cryptic module-resolution error.
import { existsSync, readFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const PINNED_MOUI_SHA = "47f71a7416b986ee7f5413a82f92ee6c88c28a1b";
const repoRoot = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const sibling = resolve(repoRoot, "../MoUI");
const requirePinned = process.argv.includes("--require-pinned");
const required = [
  "moui/moon.mod",
  "moui_skia/moon.mod",
  "moui_skia_renderer/moon.mod",
  "examples/showcase/moon.mod",
  "examples/chrome_demo/moon.mod",
  "examples/excel/moon.mod",
];

const missing = required.filter(path => !existsSync(join(sibling, path)));
if (missing.length > 0) {
  console.error("MoUI sibling checkout is missing or incomplete.");
  console.error(`Expected exactly this relative path: ${sibling}`);
  console.error("Missing:");
  for (const path of missing) console.error(`  - ${path}`);
  console.error("");
  console.error("Set it up from the MoUI-Sun clone's parent directory:");
  console.error("  git clone https://github.com/wzzc-dev/MoUI.git MoUI");
  console.error(`  git -C MoUI checkout ${PINNED_MOUI_SHA}`);
  process.exit(1);
}

const moon = join(sibling, "moon.mod");
if (existsSync(moon)) {
  const text = readFileSync(moon, "utf8");
  const name = text.match(/^name\s*=\s*"([^"]+)"/m)?.[1];
  if (name !== "wzzc-dev/moui") {
    console.error(`Sibling module name is ${name ?? "<missing>"}, expected wzzc-dev/moui`);
    process.exit(1);
  }
}

const head = spawnSync("git", ["-C", sibling, "rev-parse", "HEAD"], {
  encoding: "utf8",
});
if (head.error) {
  console.error(`Cannot read the sibling MoUI commit: ${head.error.message}`);
  process.exit(1);
}
const sha = head.stdout.trim();
console.log(`MoUI sibling: ${sibling}`);
console.log(`MoUI commit:  ${sha}`);
if (sha !== PINNED_MOUI_SHA) {
  const message =
    `MoUI commit ${sha} differs from the pinned Stage 2 base ${PINNED_MOUI_SHA}`;
  if (requirePinned) {
    console.error(`${message}.`);
    console.error("Check out the pinned commit before running blocking lab checks.");
    process.exit(1);
  }
  console.warn(`${message}; continuing because --require-pinned was not requested.`);
}
