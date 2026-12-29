#!/usr/bin/env node

// A POSIX process-tree fixture: the child stays alive until the runner's
// SIGTERM, while a grandchild ignores SIGTERM and holds inherited stdio open.
import { spawn } from "node:child_process";
import process from "node:process";

const grandchild = spawn(
  process.execPath,
  [
    "-e",
    [
      'process.on("SIGTERM", () => {});',
      'process.stdout.write("HANG_FIXTURE_GRANDCHILD_READY\\n");',
      'process.stderr.write("HANG_FIXTURE_GRANDCHILD_STDERR\\n");',
      "setInterval(() => {}, 1000);",
    ].join(" "),
  ],
  { stdio: ["ignore", "inherit", "inherit"] },
);

process.stdout.write(`HANG_FIXTURE_CHILD_PID=${process.pid}\n`);
process.stdout.write(`HANG_FIXTURE_GRANDCHILD_PID=${grandchild.pid}\n`);
process.stdout.write("PARTIAL_FIXTURE_OUTPUT\n");
process.stderr.write("HANG_FIXTURE_STDERR_HELD_OPEN\n");
setInterval(() => {}, 1000);
