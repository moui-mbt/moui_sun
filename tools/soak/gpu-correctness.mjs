#!/usr/bin/env node
// Fail-closed validator for short GPU offscreen workload correctness runs.
//
// This checks protocol lines and native adapter/checksum disclosure only. It
// is explicitly NOT soak evidence: bounded-soak evidence must use the
// real-process runner with a window of at least 60 seconds.

import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { parseGpuOffscreenWorkloadDisclosure } from "./bounded.mjs";
import { parseWorkloadProtocol } from "./protocol.mjs";
import {
  SOAK_GPU_CORRECTNESS_CHECK_BOUNDARY,
  SOAK_GPU_OFFSCREEN_FRAME_TIMING_SCOPE,
  SOAK_GPU_OFFSCREEN_SCALE_FACTOR,
  SOAK_GPU_OFFSCREEN_SCENE_HEIGHT,
  SOAK_GPU_OFFSCREEN_SCENE_WIDTH,
} from "./report_schema.mjs";

export function validateGpuCorrectnessCheck({ stdout, stderr }) {
  const errors = [];
  const protocol = parseWorkloadProtocol(stdout);
  errors.push(...protocol.errors);
  if (protocol.events.length > 0) {
    errors.push(
      `GPU offscreen correctness check saw ${protocol.events.length} crash/lifecycle event(s)`,
    );
  }
  if (protocol.frames.length === 0) {
    errors.push("GPU offscreen correctness check saw no real frame samples");
  }
  if (protocol.memorySamples.length < 2) {
    errors.push(
      "GPU offscreen correctness check requires start and end RSS memory samples",
    );
  }
  const disclosure = parseGpuOffscreenWorkloadDisclosure(stderr);
  if (disclosure === null) {
    errors.push(
      "GPU offscreen correctness check requires real adapter and workload summary stderr disclosure",
    );
  } else {
    const adapter = disclosure.adapter;
    if (!adapter.deviceName.toLowerCase().includes("llvmpipe")) {
      errors.push(
        "GPU offscreen correctness check requires the llvmpipe software Vulkan adapter",
      );
    }
    if (adapter.deviceType !== "cpu") {
      errors.push(
        "GPU offscreen correctness check requires adapter type cpu",
      );
    }
    for (const key of [
      "deviceName",
      "driverVersion",
      "apiVersion",
      "deviceType",
    ]) {
      if (!adapter[key].trim()) {
        errors.push(
          `GPU offscreen correctness check requires non-empty adapter ${key}`,
        );
      }
    }
    if (disclosure.frameCount !== protocol.frames.length) {
      errors.push(
        `workload summary frameCount ${disclosure.frameCount} must equal parsed frame count ${protocol.frames.length}`,
      );
    }
    if (!/^\d+$/.test(disclosure.checksum)) {
      errors.push("workload summary checksum must be a decimal FNV-1a64 value");
    }
    if (disclosure.frameTimingScope !== SOAK_GPU_OFFSCREEN_FRAME_TIMING_SCOPE) {
      errors.push(
        `frameTimingScope must be "${SOAK_GPU_OFFSCREEN_FRAME_TIMING_SCOPE}"`,
      );
    }
    if (disclosure.scene.width !== SOAK_GPU_OFFSCREEN_SCENE_WIDTH ||
        disclosure.scene.height !== SOAK_GPU_OFFSCREEN_SCENE_HEIGHT) {
      errors.push(
        `scene must be ${SOAK_GPU_OFFSCREEN_SCENE_WIDTH}x${SOAK_GPU_OFFSCREEN_SCENE_HEIGHT}`,
      );
    }
    if (disclosure.scaleFactor !== SOAK_GPU_OFFSCREEN_SCALE_FACTOR) {
      errors.push(
        `scaleFactor must be ${SOAK_GPU_OFFSCREEN_SCALE_FACTOR}`,
      );
    }
  }
  return {
    errors,
    boundary: SOAK_GPU_CORRECTNESS_CHECK_BOUNDARY,
    protocol,
    disclosure,
    frameCount: protocol.frames.length,
    memorySampleCount: protocol.memorySamples.length,
  };
}

if (
  process.argv[1] &&
  resolve(process.argv[1]) === fileURLToPath(import.meta.url)
) {
  const args = process.argv.slice(2);
  if (args.length !== 2) {
    console.error(
      "FAIL: usage: node tools/soak/gpu-correctness.mjs <workload.stdout.jsonl> <workload.stderr.log>",
    );
    process.exit(2);
  }
  let result;
  try {
    result = validateGpuCorrectnessCheck({
      stdout: readFileSync(args[0], "utf8"),
      stderr: readFileSync(args[1], "utf8"),
    });
  } catch (error) {
    console.error(`FAIL: cannot read workload correctness logs: ${error.message}`);
    process.exit(2);
  }
  if (result.errors.length > 0) {
    for (const error of result.errors) {
      console.error(`FAIL: GPU offscreen correctness check: ${error}`);
    }
    process.exit(1);
  }
  console.log("PASS: GPU offscreen workload correctness check");
  console.log(`boundary=${result.boundary}`);
  console.log(`frames=${result.frameCount}`);
  console.log(`memorySamples=${result.memorySampleCount}`);
  console.log(`checksum=${result.disclosure.checksum}`);
  console.log(`frameTimingScope=${result.disclosure.frameTimingScope}`);
  console.log(`adapter.deviceName=${result.disclosure.adapter.deviceName}`);
  console.log(`adapter.driverVersion=${result.disclosure.adapter.driverVersion}`);
  console.log(`adapter.apiVersion=${result.disclosure.adapter.apiVersion}`);
  console.log(`adapter.deviceType=${result.disclosure.adapter.deviceType}`);
  console.log(`scene=${result.disclosure.scene.width}x${result.disclosure.scene.height}`);
  console.log(`scaleFactor=${result.disclosure.scaleFactor}`);
}
