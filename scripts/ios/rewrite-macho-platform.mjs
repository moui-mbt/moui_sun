#!/usr/bin/env node

// Rewrite the deployment-platform load command of thin 64-bit Mach-O object
// files so a Darwin-native object can be linked into an iOS or iOS-simulator
// binary. MoonBit's native backend has a Darwin target but no public iOS target
// triple, so the build compiles the shared raster/object code once for Darwin
// and retags only the Mach-O platform metadata here. The adapter itself is
// compiled directly with the iOS SDK by build.sh.
//
// Usage:
//   node rewrite-macho-platform.mjs <platform> <minos> <sdk> <object>...
//
// platform: ios | ios-simulator
// minos/sdk: dotted versions, for example 15.0 or 17.2

import { readFileSync, writeFileSync } from "node:fs";

const LC_BUILD_VERSION = 0x32;
const LC_VERSION_MIN_MACOSX = 0x24;
const LC_VERSION_MIN_IPHONEOS = 0x25;

const PLATFORM_IDS = new Map([
  ["ios", 2],
  ["ios-simulator", 7],
]);

const usage = () => {
  console.error(
    "Usage: node scripts/ios/rewrite-macho-platform.mjs <ios|ios-simulator> <minos> <sdk> <object>...",
  );
  process.exit(2);
};

const encodeVersion = value => {
  const match = String(value).match(/^(\d+)(?:\.(\d+))?(?:\.(\d+))?$/);
  if (!match) {
    throw new Error(`invalid dotted version: ${value}`);
  }
  const major = Number(match[1]);
  const minor = Number(match[2] ?? 0);
  const patch = Number(match[3] ?? 0);
  if (major > 0xffff || minor > 0xff || patch > 0xff) {
    throw new Error(`version component out of range: ${value}`);
  }
  return (major << 16) | (minor << 8) | patch;
};

const readMachHeader = bytes => {
  if (bytes.length < 32) {
    throw new Error("file is too small to be a Mach-O object");
  }
  const magicLE = bytes.readUInt32LE(0);
  if (magicLE === 0xfeedfacf) {
    return { is64: true, headerSize: 32 };
  }
  if (magicLE === 0xfeedface) {
    return { is64: false, headerSize: 28 };
  }
  throw new Error(
    `not a little-endian Mach-O object (magic 0x${magicLE.toString(16)})`,
  );
};

const rewriteObject = (file, platform, minos, sdk) => {
  const bytes = Buffer.from(readFileSync(file));
  const { is64, headerSize } = readMachHeader(bytes);
  const ncmds = bytes.readUInt32LE(16);
  const sizeofcmds = bytes.readUInt32LE(20);
  const end = headerSize + sizeofcmds;
  if (end > bytes.length) {
    throw new Error(`${file}: load commands extend past end of file`);
  }

  let offset = headerSize;
  let patchedBuildVersion = 0;
  let patchedVersionMin = 0;
  let sawPlatformCommand = false;

  for (let index = 0; index < ncmds; index += 1) {
    if (offset + 8 > end) {
      throw new Error(`${file}: truncated load command at ${offset}`);
    }
    const cmd = bytes.readUInt32LE(offset);
    const size = bytes.readUInt32LE(offset + 4);
    if (size < 8 || offset + size > end) {
      throw new Error(`${file}: invalid load command size at ${offset}`);
    }
    if (cmd === LC_BUILD_VERSION) {
      if (size < 24) {
        throw new Error(`${file}: truncated LC_BUILD_VERSION`);
      }
      bytes.writeUInt32LE(platform, offset + 8);
      bytes.writeUInt32LE(minos, offset + 12);
      bytes.writeUInt32LE(sdk, offset + 16);
      patchedBuildVersion += 1;
      sawPlatformCommand = true;
    } else if (cmd === LC_VERSION_MIN_MACOSX) {
      if (size < 16) {
        throw new Error(`${file}: truncated LC_VERSION_MIN_MACOSX`);
      }
      bytes.writeUInt32LE(LC_VERSION_MIN_IPHONEOS, offset);
      bytes.writeUInt32LE(minos, offset + 8);
      bytes.writeUInt32LE(sdk, offset + 12);
      patchedVersionMin += 1;
      sawPlatformCommand = true;
    } else if (cmd === LC_VERSION_MIN_IPHONEOS || cmd === LC_BUILD_VERSION) {
      sawPlatformCommand = true;
    }
    offset += size;
  }

  if (!sawPlatformCommand) {
    throw new Error(`${file}: no Mach-O platform load command found`);
  }
  // Fat binaries are rejected by readMachHeader, and 32-bit objects are not
  // produced by MoonBit's Darwin backend. Keep the check explicit so a future
  // object format cannot silently pass through untagged.
  if (!is64) {
    throw new Error(`${file}: 32-bit Mach-O objects are not supported`);
  }

  writeFileSync(file, bytes);
  return { file, patchedBuildVersion, patchedVersionMin };
};

const [platformName, minosText, sdkText, ...files] = process.argv.slice(2);
if (!platformName || !minosText || !sdkText || files.length === 0) {
  usage();
}
const platform = PLATFORM_IDS.get(platformName);
if (platform === undefined) {
  usage();
}
const minos = encodeVersion(minosText);
const sdk = encodeVersion(sdkText);

for (const file of files) {
  const result = rewriteObject(file, platform, minos, sdk);
  console.log(
    `rewrote ${result.file}: build-version=${result.patchedBuildVersion} version-min=${result.patchedVersionMin}`,
  );
}
