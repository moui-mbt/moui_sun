#!/usr/bin/env node

import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";
import {
  ACTION_KEYS,
  ACTION_NAME,
  BUTTON_ACTION_KEYS,
  BUTTON_NAME,
  CHECKSUM_ALGORITHM,
  CLAIM_KEYS,
  CLEANUP_ENVIRONMENT_KEYS,
  CLEAR_BOUNDARY_FLAGS,
  CLIENT_VERSION_KEYS,
  COMMAND,
  DBUS_ENVIRONMENT_KEYS,
  DBUS_WRAPPER,
  DISCOVERY_KEYS,
  EVIDENCE_BOUNDARY,
  ENVIRONMENT_KEYS,
  EVENT_GATE_TYPES,
  EVENT_KEY_KEYS,
  EVENT_LISTENER_BUS,
  EVENT_LISTENER_IMPLEMENTATION,
  EVENT_LISTENER_KEYS,
  EVENT_PAYLOAD_KEYS,
  EVENT_PROPERTY_NAMES,
  EVENT_REGISTRATION_KEYS,
  EVENT_REGISTRATION_TYPES,
  EVENT_SOURCE_KEYS,
  EVENT_SOURCE_SCOPES,
  EVENT_STATE_DETAILS,
  EVENT_TEXT_CHANGE_DETAILS,
  EVENT_TYPES,
  FLAG_KEYS,
  GET_ADDRESS_METHOD,
  LABEL_TEXT_AFTER,
  LABEL_TEXT_BEFORE,
  LEGACY_CLEAR_BOUNDARY_FLAGS,
  LEGACY_CLAIM_KEYS,
  LEGACY_EVIDENCE_BOUNDARY,
  LEGACY_OBSERVATION_KEYS,
  LEGACY_REQUIRED_BOUNDARY_FLAGS,
  NODE_KEYS,
  OBSERVATION_DBUS_KEYS,
  OBSERVATION_ENVIRONMENT_KEYS,
  OBSERVATION_KEYS,
  OBSERVATION_XVFB_KEYS,
  PROCESS_ENVIRONMENT_KEYS,
  PROCESS_SEPARATION_KEYS,
  REPORT_KEYS,
  REPORT_KIND,
  REPORT_SCHEMA_VERSION,
  REQUIRED_BOUNDARY_FLAGS,
  REQUIRED_EVENT_REGISTRATIONS,
  REQUIRED_STATES,
  RUNTIME_ENVIRONMENT_KEYS,
  SKIP_STAGES,
  STATE_CHANGE_KEYS,
  STATE_ORDER,
  TREE_KEYS,
  VERSION_KEYS,
  WINDOW_TITLE,
  XVFB_ENVIRONMENT_KEYS,
  XVFB_SCREEN,
  XVFB_WRAPPER,
  canonicalJson,
  fnv1a64Text,
} from "./report-schema.mjs";

const EXPECTED_TREE = [
  { path: "0", depth: 0, roleName: "frame", roleId: "frame" },
  { path: "0/0", depth: 1, roleName: "filler", roleId: "filler" },
  { path: "0/0/0", depth: 2, roleName: "push button", roleId: "push-button" },
  { path: "0/0/1", depth: 2, roleName: "label", roleId: "label" },
];
const BUTTON_ROLE_NAMES = ["push button", "push-button"];
const FILLER_ROLE_NAMES = ["filler", "panel", "group"];
const ROOT_BOUNDS = [0, 0, 360, 140];
const BUTTON_BOUNDS = [0, 0, 360, 34];
const LABEL_ROLE_NAMES = ["label", "static text"];
const SEMVER = /^\d+\.\d+(?:\.\d+)?$/;
const UINT64_MAX = 0xffffffffffffffffn;
const CANONICAL_UINT64 = /^(?:0|[1-9]\d*)$/;

const isRecord = value =>
  value !== null && typeof value === "object" && !Array.isArray(value);
const isNonEmptyString = value =>
  typeof value === "string" && value.trim().length > 0;
const isNonNegativeInteger = value =>
  Number.isInteger(value) && value >= 0;
const isPositiveInteger = value => Number.isInteger(value) && value > 0;
const hasValidDate = value =>
  isNonEmptyString(value) && Number.isFinite(Date.parse(value));

const exactKeys = (value, keys, path, errors) => {
  if (!isRecord(value)) {
    errors.push(`${path} must be an object`);
    return false;
  }
  for (const key of keys) {
    if (!Object.hasOwn(value, key)) {
      errors.push(`${path}.${key} is missing`);
    }
  }
  for (const key of Object.keys(value)) {
    if (!keys.includes(key)) {
      errors.push(`${path}.${key} is not part of the schema`);
    }
  }
  return true;
};

const exactArray = (value, expected, path, errors) => {
  if (!Array.isArray(value)) {
    errors.push(`${path} must be an array`);
    return false;
  }
  if (value.length !== expected.length) {
    errors.push(`${path} must contain ${expected.length} entries`);
    return false;
  }
  for (let index = 0; index < expected.length; index++) {
    if (value[index] !== expected[index]) {
      errors.push(`${path}[${index}] must be ${JSON.stringify(expected[index])}`);
    }
  }
  return true;
};

const validateStringArray = (value, path, errors, options = {}) => {
  if (!Array.isArray(value) || value.length === 0) {
    errors.push(`${path} must be a non-empty array`);
    return;
  }
  const sorted = options.sorted !== false;
  const allowed = options.allowed ?? null;
  for (let index = 0; index < value.length; index++) {
    if (!isNonEmptyString(value[index])) {
      errors.push(`${path}[${index}] must be a non-empty string`);
    }
    if (allowed && !allowed.includes(value[index])) {
      errors.push(`${path}[${index}] is not allowed: ${JSON.stringify(value[index])}`);
    }
    if (sorted && index > 0 && value[index - 1] >= value[index]) {
      errors.push(`${path} must be sorted in strictly ascending order`);
    }
  }
};

const validateStates = (states, path, errors, required, allowFocusable = false) => {
  if (!Array.isArray(states)) {
    errors.push(`${path} must be an array`);
    return false;
  }
  const positions = [];
  for (let index = 0; index < states.length; index++) {
    const state = states[index];
    const position = STATE_ORDER.indexOf(state);
    if (typeof state !== "string" || position < 0) {
      errors.push(`${path}[${index}] must be one of ${STATE_ORDER.join(", ")}`);
      continue;
    }
    positions.push(position);
    if (position > 0 && positions[index - 1] >= position) {
      errors.push(`${path} must follow the deterministic state order`);
    }
  }
  for (const state of required) {
    if (!states.includes(state)) {
      errors.push(`${path} must include ${state}`);
    }
  }
  if (!allowFocusable && states.includes("focusable")) {
    errors.push(`${path} must not claim focusable`);
  }
  return true;
};

const validateBounds = (bounds, path, errors, rootBounds, options = {}) => {
  if (!Array.isArray(bounds) || bounds.length !== 4) {
    errors.push(`${path} must be [x, y, width, height]`);
    return false;
  }
  if (!bounds.every(value => Number.isInteger(value))) {
    errors.push(`${path} entries must be integers`);
    return false;
  }
  const [x, y, width, height] = bounds;
  if (x < 0 || y < 0 || width <= 0 || height <= 0) {
    errors.push(`${path} must have non-negative x/y and positive width/height`);
  }
  if (options.exact && bounds.some((value, index) => value !== options.exact[index])) {
    errors.push(`${path} must be ${JSON.stringify(options.exact)}`);
  }
  if (rootBounds) {
    if (x + width > rootBounds[2] || y + height > rootBounds[3]) {
      errors.push(`${path} must lie within the window bounds`);
    }
  }
  return true;
};

const validateActions = (actions, path, errors, expectedButtonAction) => {
  if (!Array.isArray(actions)) {
    errors.push(`${path} must be an array`);
    return;
  }
  if (!expectedButtonAction) {
    if (actions.length !== 0) {
      errors.push(`${path} must be empty for a non-action node`);
    }
    return;
  }
  if (actions.length !== 1) {
    errors.push(`${path} must contain exactly one button action`);
  }
  for (let index = 0; index < actions.length; index++) {
    const action = actions[index];
    if (!exactKeys(action, ACTION_KEYS, `${path}[${index}]`, errors)) {
      continue;
    }
    if (action.index !== index) {
      errors.push(`${path}[${index}].index must be ${index}`);
    }
    if (action.name !== ACTION_NAME) {
      errors.push(`${path}[${index}].name must be "${ACTION_NAME}"`);
    }
    if (!isNonEmptyString(action.description)) {
      errors.push(`${path}[${index}].description must be a non-empty string`);
    }
    if (typeof action.keyBinding !== "string") {
      errors.push(`${path}[${index}].keyBinding must be a string`);
    }
  }
};

const validateNode = (node, index, errors, phase, rootBounds) => {
  const path = `report.observation.tree.${phase}[${index}]`;
  if (!exactKeys(node, NODE_KEYS, path, errors)) {
    return null;
  }
  const expected = EXPECTED_TREE[index];
  if (expected.path !== node.path || expected.depth !== node.depth) {
    errors.push(
      `${path} must be path "${expected.path}" at depth ${expected.depth}`,
    );
  }
  if (node.roleId !== expected.roleId) {
    errors.push(`${path}.roleId must be "${expected.roleId}"`);
  }
  const roleNames =
    expected.roleId === "push-button"
      ? BUTTON_ROLE_NAMES
      : expected.roleId === "filler"
        ? FILLER_ROLE_NAMES
        : expected.roleId === "label"
          ? LABEL_ROLE_NAMES
          : [expected.roleName];
  if (typeof node.roleName !== "string" || !roleNames.includes(node.roleName)) {
    errors.push(`${path}.roleName must be one of ${roleNames.join(", ")}`);
  }
  if (typeof node.name !== "string") {
    errors.push(`${path}.name must be a string`);
  }
  const requiredStates = REQUIRED_STATES;
  validateStates(
    node.states,
    `${path}.states`,
    errors,
    requiredStates,
    expected.roleId === "push-button",
  );
  let exactBounds = null;
  if (expected.roleId === "frame") {
    exactBounds = ROOT_BOUNDS;
  } else if (expected.roleId === "filler") {
    exactBounds = ROOT_BOUNDS;
  } else if (expected.roleId === "push-button") {
    exactBounds = BUTTON_BOUNDS;
  }
  validateBounds(node.bounds, `${path}.bounds`, errors, rootBounds, {
    exact: exactBounds,
  });
  validateStringArray(node.interfaces, `${path}.interfaces`, errors);
  if (!node.interfaces.includes("Accessible")) {
    errors.push(`${path}.interfaces must include Accessible`);
  }
  if (!node.interfaces.includes("Component")) {
    errors.push(`${path}.interfaces must include Component`);
  }
  if (!node.interfaces.includes("Collection")) {
    errors.push(`${path}.interfaces must include Collection`);
  }
  if (expected.roleId === "push-button" && !node.interfaces.includes("Action")) {
    errors.push(`${path}.interfaces must include Action`);
  }
  if (expected.roleId === "label" && !node.interfaces.includes("Text")) {
    errors.push(`${path}.interfaces must include Text`);
  }
  if (expected.roleId === "label") {
    if (typeof node.text !== "string") {
      errors.push(`${path}.text must be a string`);
    }
  } else if (node.text !== null) {
    errors.push(`${path}.text must be null for a non-text node`);
  }
  validateActions(
    node.actions,
    `${path}.actions`,
    errors,
    expected.roleId === "push-button",
  );
  return node;
};

const validateTree = (tree, errors) => {
  const startingErrorCount = errors.length;
  if (!exactKeys(tree, TREE_KEYS, "report.observation.tree", errors)) {
    return null;
  }
  for (const phase of TREE_KEYS) {
    if (!Array.isArray(tree[phase]) || tree[phase].length !== EXPECTED_TREE.length) {
      errors.push(
        `report.observation.tree.${phase} must contain ${EXPECTED_TREE.length} accessible nodes`,
      );
    }
  }
  if (errors.length > startingErrorCount) {
    return null;
  }
  const before = tree.before.map((node, index) =>
    validateNode(node, index, errors, "before", ROOT_BOUNDS),
  );
  const after = tree.after.map((node, index) =>
    validateNode(node, index, errors, "after", ROOT_BOUNDS),
  );
  if (before.some(node => node === null) || after.some(node => node === null)) {
    return null;
  }
  const frameBefore = before[0];
  const fillerBefore = before[1];
  const buttonBefore = before[2];
  const labelBefore = before[3];
  const frameAfter = after[0];
  const fillerAfter = after[1];
  const buttonAfter = after[2];
  const labelAfter = after[3];
  if (frameBefore.name !== WINDOW_TITLE || frameAfter.name !== WINDOW_TITLE) {
    errors.push(`root frame name must be "${WINDOW_TITLE}"`);
  }
  if (fillerBefore.name !== "" || fillerAfter.name !== "") {
    errors.push("filler accessible names must be empty");
  }
  if (buttonBefore.name !== BUTTON_NAME || buttonAfter.name !== BUTTON_NAME) {
    errors.push(`button accessible name must be "${BUTTON_NAME}"`);
  }
  if (labelBefore.name !== LABEL_TEXT_BEFORE) {
    errors.push(
      `label accessible name before action must be "${LABEL_TEXT_BEFORE}"`,
    );
  }
  if (labelAfter.name !== LABEL_TEXT_AFTER) {
    errors.push(
      `label accessible name after action must be "${LABEL_TEXT_AFTER}"`,
    );
  }
  if (labelBefore.text !== LABEL_TEXT_BEFORE) {
    errors.push(
      `label text before action must be "${LABEL_TEXT_BEFORE}"`,
    );
  }
  if (labelAfter.text !== LABEL_TEXT_AFTER) {
    errors.push(
      `label text after action must be "${LABEL_TEXT_AFTER}"`,
    );
  }
  for (const [field, index] of [
    ["bounds", 0],
    ["interfaces", 0],
  ]) {
    if (canonicalJson(before[index][field]) !== canonicalJson(after[index][field])) {
      errors.push(`tree.${field} changed unexpectedly for frame`);
    }
  }
  for (let index = 0; index < EXPECTED_TREE.length; index++) {
    for (const field of ["bounds", "interfaces", "actions"]) {
      if (
        canonicalJson(before[index][field]) !==
        canonicalJson(after[index][field])
      ) {
        errors.push(
          `report.observation.tree.${field} changed unexpectedly for node ${index}`,
        );
      }
    }
  }
  if (
    frameBefore.name !== frameAfter.name ||
    fillerBefore.name !== fillerAfter.name ||
    buttonBefore.name !== buttonAfter.name
  ) {
    errors.push("frame, filler, and button names must remain unchanged");
  }
  if (buttonBefore.actions.length !== 1) {
    return { before, after };
  }
  const click = buttonBefore.actions[0];
  if (
    !click ||
    click.name !== ACTION_NAME ||
    !isNonEmptyString(click.description) ||
    typeof click.keyBinding !== "string"
  ) {
    errors.push("button must expose the click action with description and keyBinding");
  }
  return { before, after };
};

const validateVersions = (versions, errors) => {
  const path = "report.observation.versions";
  if (!exactKeys(versions, ["app", "client"], path, errors)) {
    return null;
  }
  const app = exactKeys(versions.app, VERSION_KEYS, `${path}.app`, errors);
  const client = exactKeys(
    versions.client,
    CLIENT_VERSION_KEYS,
    `${path}.client`,
    errors,
  );
  if (!app || !client) {
    return null;
  }
  for (const [name, value] of Object.entries(versions.app)) {
    if (name === "process") {
      continue;
    }
    if (typeof value !== "string" || !isNonEmptyString(value)) {
      errors.push(`${path}.app.${name} must be a non-empty string`);
    }
  }
  for (const [name, value] of Object.entries(versions.client)) {
    if (name === "process") {
      continue;
    }
    if (typeof value !== "string" || !isNonEmptyString(value)) {
      errors.push(`${path}.client.${name} must be a non-empty string`);
    }
  }
  for (const field of [
    "toolkitVersion",
    "gtkVersion",
    "atspiVersion",
    "giVersion",
    "pythonVersion",
  ]) {
    if (typeof versions.app[field] === "string" && !SEMVER.test(versions.app[field])) {
      errors.push(`${path}.app.${field} must be a dotted numeric version`);
    }
  }
  for (const field of [
    "toolkitVersion",
    "atspiVersion",
    "giVersion",
    "pythonVersion",
  ]) {
    if (
      typeof versions.client[field] === "string" &&
      !SEMVER.test(versions.client[field])
    ) {
      errors.push(`${path}.client.${field} must be a dotted numeric version`);
    }
  }
  if (versions.app.toolkitName !== "gtk") {
    errors.push(`${path}.app.toolkitName must be "gtk"`);
  }
  if (versions.client.toolkitName !== "gtk") {
    errors.push(`${path}.client.toolkitName must be "gtk"`);
  }
  if (versions.app.gtkVersion !== versions.app.toolkitVersion) {
    errors.push(`${path}.app.gtkVersion must equal toolkitVersion`);
  }
  if (versions.client.toolkitVersion !== versions.app.toolkitVersion) {
    errors.push(`${path}.client.toolkitVersion must equal app toolkitVersion`);
  }
  for (const field of ["atspiVersion", "giVersion", "pythonVersion"]) {
    if (versions.client[field] !== versions.app[field]) {
      errors.push(`${path}.client.${field} must match app.${field}`);
    }
  }
  if (versions.app.process !== "app.py") {
    errors.push(`${path}.app.process must be "app.py"`);
  }
  if (versions.client.process !== "client.py") {
    errors.push(`${path}.client.process must be "client.py"`);
  }
  return versions;
};

const validateObservationEnvironment = (environment, errors) => {
  const path = "report.observation.environment";
  if (!exactKeys(environment, OBSERVATION_ENVIRONMENT_KEYS, path, errors)) {
    return;
  }
  if (
    exactKeys(environment.xvfb, OBSERVATION_XVFB_KEYS, `${path}.xvfb`, errors)
  ) {
    if (environment.xvfb.wrapper !== XVFB_WRAPPER) {
      errors.push(`${path}.xvfb.wrapper must be "${XVFB_WRAPPER}"`);
    }
    if (!isNonEmptyString(environment.xvfb.version)) {
      errors.push(`${path}.xvfb.version must be a non-empty string`);
    }
    if (environment.xvfb.screen !== XVFB_SCREEN) {
      errors.push(`${path}.xvfb.screen must be "${XVFB_SCREEN}"`);
    }
    if (environment.xvfb.private !== true) {
      errors.push(`${path}.xvfb.private must be true`);
    }
  }
  if (exactKeys(environment.dbus, OBSERVATION_DBUS_KEYS, `${path}.dbus`, errors)) {
    if (environment.dbus.wrapper !== DBUS_WRAPPER) {
      errors.push(`${path}.dbus.wrapper must be "${DBUS_WRAPPER}"`);
    }
    if (!isNonEmptyString(environment.dbus.version)) {
      errors.push(`${path}.dbus.version must be a non-empty string`);
    }
    if (environment.dbus.sessionBusPrivate !== true) {
      errors.push(`${path}.dbus.sessionBusPrivate must be true`);
    }
    if (environment.dbus.accessibilityBusAddressKind !== "unix:path") {
      errors.push(`${path}.dbus.accessibilityBusAddressKind must be "unix:path"`);
    }
    if (environment.dbus.accessibilityBusAddressUnderPrivateRuntimeDir !== true) {
      errors.push(
        `${path}.dbus.accessibilityBusAddressUnderPrivateRuntimeDir must be true`,
      );
    }
    if (environment.dbus.getAddressMethod !== GET_ADDRESS_METHOD) {
      errors.push(
        `${path}.dbus.getAddressMethod must be "${GET_ADDRESS_METHOD}"`,
      );
    }
    if (environment.dbus.registryActive !== true) {
      errors.push(`${path}.dbus.registryActive must be true`);
    }
  }
  if (environment.cleanupComplete !== true) {
    errors.push(`${path}.cleanupComplete must be true`);
  }
};

const validateActualEnvironment = (environment, observationEnvironment, errors) => {
  const path = "report.environment";
  if (!exactKeys(environment, ENVIRONMENT_KEYS, path, errors)) {
    return;
  }
  if (environment.platform !== "linux") {
    errors.push(`${path}.platform must be "linux"`);
  }
  if (exactKeys(environment.xvfb, XVFB_ENVIRONMENT_KEYS, `${path}.xvfb`, errors)) {
    if (environment.xvfb.wrapper !== XVFB_WRAPPER) {
      errors.push(`${path}.xvfb.wrapper must be "${XVFB_WRAPPER}"`);
    }
    if (
      !isNonEmptyString(environment.xvfb.display) ||
      !environment.xvfb.display.startsWith(":")
    ) {
      errors.push(`${path}.xvfb.display must be an X display such as ":99"`);
    }
    if (environment.xvfb.screen !== XVFB_SCREEN) {
      errors.push(`${path}.xvfb.screen must be "${XVFB_SCREEN}"`);
    }
    if (!isNonEmptyString(environment.xvfb.version)) {
      errors.push(`${path}.xvfb.version must be a non-empty string`);
    }
    if (environment.xvfb.private !== true) {
      errors.push(`${path}.xvfb.private must be true`);
    }
  }
  if (exactKeys(environment.dbus, DBUS_ENVIRONMENT_KEYS, `${path}.dbus`, errors)) {
    if (environment.dbus.wrapper !== DBUS_WRAPPER) {
      errors.push(`${path}.dbus.wrapper must be "${DBUS_WRAPPER}"`);
    }
    if (!isNonEmptyString(environment.dbus.version)) {
      errors.push(`${path}.dbus.version must be a non-empty string`);
    }
    if (
      !isNonEmptyString(environment.dbus.sessionBusAddress) ||
      !environment.dbus.sessionBusAddress.startsWith("unix:path=")
    ) {
      errors.push(`${path}.dbus.sessionBusAddress must be a unix:path address`);
    }
    if (environment.dbus.sessionBusPrivate !== true) {
      errors.push(`${path}.dbus.sessionBusPrivate must be true`);
    }
    if (
      environment.dbus.parentSessionBusAddress !== null &&
      !isNonEmptyString(environment.dbus.parentSessionBusAddress)
    ) {
      errors.push(
        `${path}.dbus.parentSessionBusAddress must be null or a non-empty string`,
      );
    }
    if (environment.dbus.childSessionBusAddressDiffersFromParent !== true) {
      errors.push(
        `${path}.dbus.childSessionBusAddressDiffersFromParent must be true`,
      );
    }
    if (
      environment.dbus.parentSessionBusAddress !== null &&
      environment.dbus.sessionBusAddress ===
        environment.dbus.parentSessionBusAddress
    ) {
      errors.push(`${path}.dbus.sessionBusAddress must differ from the parent bus`);
    }
    if (
      !isNonEmptyString(environment.dbus.accessibilityBusAddress) ||
      !environment.dbus.accessibilityBusAddress.startsWith("unix:path=")
    ) {
      errors.push(
        `${path}.dbus.accessibilityBusAddress must be a unix:path address`,
      );
    }
    if (environment.dbus.accessibilityBusAddressKind !== "unix:path") {
      errors.push(
        `${path}.dbus.accessibilityBusAddressKind must be "unix:path"`,
      );
    }
    if (
      environment.dbus.accessibilityBusAddressUnderPrivateRuntimeDir !== true
    ) {
      errors.push(
        `${path}.dbus.accessibilityBusAddressUnderPrivateRuntimeDir must be true`,
      );
    }
    if (environment.dbus.getAddressMethod !== GET_ADDRESS_METHOD) {
      errors.push(
        `${path}.dbus.getAddressMethod must be "${GET_ADDRESS_METHOD}"`,
      );
    }
    if (environment.dbus.registryActive !== true) {
      errors.push(`${path}.dbus.registryActive must be true`);
    }
  }
  if (
    exactKeys(
      environment.runtime,
      RUNTIME_ENVIRONMENT_KEYS,
      `${path}.runtime`,
      errors,
    )
  ) {
    if (!isNonEmptyString(environment.runtime.privateRuntimeDir)) {
      errors.push(`${path}.runtime.privateRuntimeDir must be a non-empty string`);
    }
    if (environment.runtime.removedAfterRun !== true) {
      errors.push(`${path}.runtime.removedAfterRun must be true`);
    }
    if (
      !Array.isArray(environment.runtime.leftoverPidsAfterExit) ||
      environment.runtime.leftoverPidsAfterExit.length !== 0
    ) {
      errors.push(`${path}.runtime.leftoverPidsAfterExit must be empty`);
    }
    const runtimeDir = environment.runtime.privateRuntimeDir;
    const accessAddress = environment.dbus?.accessibilityBusAddress;
    if (
      isNonEmptyString(runtimeDir) &&
      isNonEmptyString(accessAddress) &&
      !accessAddress.startsWith(`unix:path=${runtimeDir}/at-spi/`)
    ) {
      errors.push(
        `${path}.dbus.accessibilityBusAddress must use the private runtime directory`,
      );
    }
  }
  if (
    exactKeys(
      environment.processes,
      PROCESS_ENVIRONMENT_KEYS,
      `${path}.processes`,
      errors,
    )
  ) {
    if (!isPositiveInteger(environment.processes.appPid)) {
      errors.push(`${path}.processes.appPid must be a positive integer`);
    }
    if (!isPositiveInteger(environment.processes.clientPid)) {
      errors.push(`${path}.processes.clientPid must be a positive integer`);
    }
    if (environment.processes.appPid === environment.processes.clientPid) {
      errors.push(`${path}.processes.appPid and clientPid must differ`);
    }
    if (environment.processes.separateProcesses !== true) {
      errors.push(`${path}.processes.separateProcesses must be true`);
    }
    if (environment.processes.appStartedBeforeClient !== true) {
      errors.push(`${path}.processes.appStartedBeforeClient must be true`);
    }
  }
  if (
    exactKeys(
      environment.cleanup,
      CLEANUP_ENVIRONMENT_KEYS,
      `${path}.cleanup`,
      errors,
    )
  ) {
    if (environment.cleanup.complete !== true) {
      errors.push(`${path}.cleanup.complete must be true`);
    }
    if (
      !Array.isArray(environment.cleanup.killedPids) ||
      !environment.cleanup.killedPids.every(isNonNegativeInteger)
    ) {
      errors.push(`${path}.cleanup.killedPids must be an array of integers`);
    }
  }
  if (isRecord(observationEnvironment)) {
    if (
      observationEnvironment.xvfb?.wrapper !== environment.xvfb?.wrapper ||
      observationEnvironment.xvfb?.version !== environment.xvfb?.version ||
      observationEnvironment.xvfb?.screen !== environment.xvfb?.screen
    ) {
      errors.push(`${path}.xvfb must match observation.environment.xvfb`);
    }
    if (
      observationEnvironment.dbus?.wrapper !== environment.dbus?.wrapper ||
      observationEnvironment.dbus?.version !== environment.dbus?.version ||
      observationEnvironment.dbus?.getAddressMethod !==
        environment.dbus?.getAddressMethod
    ) {
      errors.push(`${path}.dbus must match observation.environment.dbus`);
    }
  }
};

const validateProcessSeparation = (value, errors) => {
  const path = "report.observation.processSeparation";
  if (!exactKeys(value, PROCESS_SEPARATION_KEYS, path, errors)) {
    return;
  }
  if (value.appProcess !== "app.py") {
    errors.push(`${path}.appProcess must be "app.py"`);
  }
  if (value.clientProcess !== "client.py") {
    errors.push(`${path}.clientProcess must be "client.py"`);
  }
  for (const key of [
    "appStartedBeforeClient",
    "separateProcesses",
    "appUsesGtk3",
    "clientUsesAtspi2Client",
  ]) {
    if (value[key] !== true) {
      errors.push(`${path}.${key} must be true`);
    }
  }
};

const validateDiscovery = (discovery, versions, errors) => {
  const path = "report.observation.discovery";
  if (!exactKeys(discovery, DISCOVERY_KEYS, path, errors)) {
    return;
  }
  if (!isPositiveInteger(discovery.desktopApplicationCount)) {
    errors.push(`${path}.desktopApplicationCount must be a positive integer`);
  }
  if (!isNonNegativeInteger(discovery.matchedApplicationIndex)) {
    errors.push(`${path}.matchedApplicationIndex must be a non-negative integer`);
  }
  if (!isNonNegativeInteger(discovery.matchedFrameIndex)) {
    errors.push(`${path}.matchedFrameIndex must be a non-negative integer`);
  }
  if (discovery.applicationName !== WINDOW_TITLE) {
    errors.push(`${path}.applicationName must be "${WINDOW_TITLE}"`);
  }
  if (discovery.windowTitle !== WINDOW_TITLE) {
    errors.push(`${path}.windowTitle must be "${WINDOW_TITLE}"`);
  }
  if (discovery.toolkitName !== "gtk") {
    errors.push(`${path}.toolkitName must be "gtk"`);
  }
  if (discovery.toolkitVersion !== versions?.app?.toolkitVersion) {
    errors.push(`${path}.toolkitVersion must match versions.app.toolkitVersion`);
  }
};

const validateButtonAction = (action, tree, errors) => {
  const path = "report.observation.buttonAction";
  if (!exactKeys(action, BUTTON_ACTION_KEYS, path, errors)) {
    return;
  }
  if (action.buttonPath !== "0/0/0") {
    errors.push(`${path}.buttonPath must be "0/0/0"`);
  }
  if (action.interface !== "Action") {
    errors.push(`${path}.interface must be "Action"`);
  }
  if (action.actionCount !== 1) {
    errors.push(`${path}.actionCount must be 1`);
  }
  if (action.actionIndex !== 0) {
    errors.push(`${path}.actionIndex must be 0`);
  }
  if (action.actionName !== ACTION_NAME) {
    errors.push(`${path}.actionName must be "${ACTION_NAME}"`);
  }
  if (!isNonEmptyString(action.actionDescription)) {
    errors.push(`${path}.actionDescription must be a non-empty string`);
  }
  if (typeof action.actionKeyBinding !== "string") {
    errors.push(`${path}.actionKeyBinding must be a string`);
  }
  if (!Array.isArray(action.availableActions) || action.availableActions.length !== 1) {
    errors.push(`${path}.availableActions must contain one action`);
  }
  if (tree) {
    const beforeButton = tree.before[2];
    if (
      beforeButton &&
      canonicalJson(action.availableActions) !==
        canonicalJson(beforeButton.actions)
    ) {
      errors.push(`${path}.availableActions must match the button node actions`);
    }
    if (
      beforeButton &&
      Array.isArray(action.availableActions) &&
      action.availableActions.length === 1
    ) {
      const buttonAction = action.availableActions[0];
      if (
        action.actionDescription !== buttonAction.description ||
        action.actionKeyBinding !== buttonAction.keyBinding ||
        action.actionName !== buttonAction.name
      ) {
        errors.push(`${path} fields must match availableActions[0]`);
      }
    }
  }
  if (action.invoked !== true) {
    errors.push(`${path}.invoked must be true`);
  }
  if (action.returned !== true) {
    errors.push(`${path}.returned must be true`);
  }
  if (action.clientProcessSeparateFromApp !== true) {
    errors.push(`${path}.clientProcessSeparateFromApp must be true`);
  }
};

const validateStateChange = (stateChange, tree, errors) => {
  const path = "report.observation.stateChange";
  if (!exactKeys(stateChange, STATE_CHANGE_KEYS, path, errors)) {
    return;
  }
  if (stateChange.labelPath !== "0/0/1") {
    errors.push(`${path}.labelPath must be "0/0/1"`);
  }
  for (const key of ["observed", "changed", "nameChanged", "textChanged"]) {
    if (stateChange[key] !== true) {
      errors.push(`${path}.${key} must be true`);
    }
  }
  if (stateChange.labelNameBefore !== LABEL_TEXT_BEFORE) {
    errors.push(`${path}.labelNameBefore must be "${LABEL_TEXT_BEFORE}"`);
  }
  if (stateChange.labelNameAfter !== LABEL_TEXT_AFTER) {
    errors.push(`${path}.labelNameAfter must be "${LABEL_TEXT_AFTER}"`);
  }
  if (stateChange.labelTextBefore !== LABEL_TEXT_BEFORE) {
    errors.push(`${path}.labelTextBefore must be "${LABEL_TEXT_BEFORE}"`);
  }
  if (stateChange.labelTextAfter !== LABEL_TEXT_AFTER) {
    errors.push(`${path}.labelTextAfter must be "${LABEL_TEXT_AFTER}"`);
  }
  validateStates(
    stateChange.labelStatesBefore,
    `${path}.labelStatesBefore`,
    errors,
    REQUIRED_STATES,
    false,
  );
  validateStates(
    stateChange.labelStatesAfter,
    `${path}.labelStatesAfter`,
    errors,
    REQUIRED_STATES,
    false,
  );
  validateStates(
    stateChange.buttonStatesBefore,
    `${path}.buttonStatesBefore`,
    errors,
    REQUIRED_STATES,
    true,
  );
  validateStates(
    stateChange.buttonStatesAfter,
    `${path}.buttonStatesAfter`,
    errors,
    REQUIRED_STATES,
    true,
  );
  if (tree) {
    const labelBefore = tree.before[3];
    const labelAfter = tree.after[3];
    const buttonBefore = tree.before[2];
    const buttonAfter = tree.after[2];
    if (
      canonicalJson(stateChange.labelStatesBefore) !==
        canonicalJson(labelBefore.states) ||
      canonicalJson(stateChange.labelStatesAfter) !==
        canonicalJson(labelAfter.states)
    ) {
      errors.push(`${path} label states must match the observed trees`);
    }
    if (
      canonicalJson(stateChange.buttonStatesBefore) !==
        canonicalJson(buttonBefore.states) ||
      canonicalJson(stateChange.buttonStatesAfter) !==
        canonicalJson(buttonAfter.states)
    ) {
      errors.push(`${path} button states must match the observed trees`);
    }
    if (
      stateChange.labelNameBefore !== labelBefore.name ||
      stateChange.labelNameAfter !== labelAfter.name ||
      stateChange.labelTextBefore !== labelBefore.text ||
      stateChange.labelTextAfter !== labelAfter.text
    ) {
      errors.push(`${path} name/text fields must match the observed trees`);
    }
  }
};

const isNormalizedEventValue = value =>
  value === null ||
  typeof value === "string" ||
  typeof value === "boolean" ||
  (typeof value === "number" && Number.isFinite(value));

const eventGateQualifies = entry =>
  isRecord(entry) &&
  isRecord(entry.payload) &&
  ((entry.type === "object:property-change" &&
    entry.detail === "accessible-name" &&
    entry.payload.value === LABEL_TEXT_AFTER &&
    entry.payload.accessibleName === LABEL_TEXT_AFTER &&
    entry.payload.accessibleText === LABEL_TEXT_AFTER) ||
    (entry.type === "object:text-changed" &&
      entry.detail === "insert" &&
      entry.payload.value === LABEL_TEXT_AFTER &&
      entry.payload.accessibleName === LABEL_TEXT_AFTER &&
      entry.payload.accessibleText === LABEL_TEXT_AFTER &&
      entry.payload.offset === 0 &&
      entry.payload.length === LABEL_TEXT_AFTER.length));

const validateEventEntry = (entry, path, errors, kind) => {
  if (!exactKeys(entry, EVENT_KEY_KEYS, path, errors)) {
    return null;
  }
  if (typeof entry.type !== "string" || !EVENT_TYPES.includes(entry.type)) {
    errors.push(`${path}.type must be one of ${EVENT_TYPES.join(", ")}`);
  }
  if (!isNonEmptyString(entry.detail)) {
    errors.push(`${path}.detail must be a non-empty string`);
  }
  if (typeof entry.eventType !== "string" || !isNonEmptyString(entry.eventType)) {
    errors.push(`${path}.eventType must be a non-empty string`);
  }
  if (
    typeof entry.type === "string" &&
    EVENT_TYPES.includes(entry.type) &&
    isNonEmptyString(entry.detail) &&
    entry.eventType !== `${entry.type}:${entry.detail}`
  ) {
    errors.push(`${path}.eventType must equal type plus detail`);
  }

  if (entry.type === "object:property-change") {
    if (
      typeof entry.detail !== "string" ||
      !EVENT_PROPERTY_NAMES.includes(entry.detail)
    ) {
      errors.push(`${path}.detail must be one of ${EVENT_PROPERTY_NAMES.join(", ")}`);
    }
    if (entry.propertyName !== entry.detail) {
      errors.push(`${path}.propertyName must equal detail for property changes`);
    }
  } else if (entry.propertyName !== null) {
    errors.push(`${path}.propertyName must be null for non-property events`);
  }

  if (
    entry.type === "object:text-changed" &&
    !EVENT_TEXT_CHANGE_DETAILS.includes(entry.detail)
  ) {
    errors.push(
      `${path}.detail must be one of ${EVENT_TEXT_CHANGE_DETAILS.join(", ")}`,
    );
  }
  if (
    entry.type === "object:state-changed" &&
    !EVENT_STATE_DETAILS.includes(entry.detail)
  ) {
    errors.push(`${path}.detail must be one of ${EVENT_STATE_DETAILS.join(", ")}`);
  }

  if (
    !exactKeys(entry.source, EVENT_SOURCE_KEYS, `${path}.source`, errors) ||
    !exactKeys(entry.payload, EVENT_PAYLOAD_KEYS, `${path}.payload`, errors)
  ) {
    return entry;
  }
  const source = entry.source;
  const payload = entry.payload;
  if (
    typeof source.scope !== "string" ||
    !EVENT_SOURCE_SCOPES.includes(source.scope)
  ) {
    errors.push(`${path}.source.scope must be one of ${EVENT_SOURCE_SCOPES.join(", ")}`);
  }
  if (
    source.roleId !== null &&
    !isNonEmptyString(source.roleId)
  ) {
    errors.push(`${path}.source.roleId must be null or a non-empty string`);
  }
  if (kind === "label") {
    if (source.scope !== "probe-label") {
      errors.push(`${path}.source.scope must be "probe-label" for delivered label events`);
    }
    if (source.accessibleRoot !== "0" || source.treePath !== "0/0/1") {
      errors.push(`${path}.source must identify the observed label at 0/0/1`);
    }
    if (source.roleId !== "label") {
      errors.push(`${path}.source.roleId must be "label"`);
    }
    if (
      payload.accessibleName !== LABEL_TEXT_AFTER ||
      payload.accessibleText !== LABEL_TEXT_AFTER
    ) {
      errors.push(`${path}.payload must match the post-action label name and text`);
    }
    if (entry.type === "object:property-change" && entry.detail === "accessible-name") {
      if (payload.value !== LABEL_TEXT_AFTER) {
        errors.push(`${path}.payload.value must equal the delivered accessible name`);
      }
    } else if (entry.type === "object:text-changed" && entry.detail === "insert") {
      if (
        payload.value !== LABEL_TEXT_AFTER ||
        payload.offset !== 0 ||
        payload.length !== LABEL_TEXT_AFTER.length
      ) {
        errors.push(`${path}.payload must match the delivered inserted label text`);
      }
    } else if (entry.type === "object:text-changed" && entry.detail === "delete") {
      if (
        payload.value !== LABEL_TEXT_BEFORE ||
        payload.offset !== 0 ||
        payload.length !== LABEL_TEXT_BEFORE.length
      ) {
        errors.push(`${path}.payload must match the delivered deleted label text`);
      }
    }
  } else {
    if (source.scope === "probe-label") {
      errors.push(`${path}.source.scope must not be "probe-label" for unrelated events`);
    }
    const expectedPaths = EXPECTED_TREE.map(node => node.path);
    if (source.scope === "probe-app-unrelated") {
      if (source.accessibleRoot !== "0") {
        errors.push(`${path}.source.accessibleRoot must be "0" for probe-app-unrelated events`);
      }
      if (
        source.treePath !== null &&
        !expectedPaths.includes(source.treePath)
      ) {
        errors.push(`${path}.source.treePath must be null or an observed tree path`);
      }
    } else if (
      source.accessibleRoot !== null ||
      source.treePath !== null
    ) {
      errors.push(`${path}.source root/path must be null outside the probe application`);
    }
    if (payload.accessibleName !== null && typeof payload.accessibleName !== "string") {
      errors.push(`${path}.payload.accessibleName must be null or a string`);
    }
    if (payload.accessibleText !== null) {
      errors.push(`${path}.payload.accessibleText must be null for unrelated events`);
    }
  }

  if (!isNormalizedEventValue(payload.value)) {
    errors.push(`${path}.payload.value must be a normalized scalar value`);
  }
  if (payload.changeKind !== entry.detail) {
    errors.push(`${path}.payload.changeKind must equal detail`);
  }
  if (entry.type === "object:text-changed") {
    if (!isNonNegativeInteger(payload.offset) || !isPositiveInteger(payload.length)) {
      errors.push(`${path}.payload offset must be non-negative and length positive`);
    }
  } else if (payload.offset !== null || payload.length !== null) {
    errors.push(`${path}.payload.offset and length must be null for non-text events`);
  }
  return entry;
};

const validateEventArray = (entries, path, errors, kind) => {
  if (!Array.isArray(entries)) {
    errors.push(`${path} must be an array`);
    return [];
  }
  if (!entries.every(isRecord)) {
    errors.push(`${path} entries must be objects`);
  }
  let previousCanonical = null;
  const canonicalSet = new Set();
  for (let index = 0; index < entries.length; index++) {
    validateEventEntry(entries[index], `${path}[${index}]`, errors, kind);
    let canonical;
    try {
      canonical = canonicalJson(entries[index]);
    } catch {
      canonical = null;
    }
    if (canonical !== null) {
      if (canonicalSet.has(canonical)) {
        errors.push(`${path} must not contain duplicate normalized event entries`);
      }
      canonicalSet.add(canonical);
      if (previousCanonical !== null && previousCanonical >= canonical) {
        errors.push(`${path} must be ordered by strictly ascending canonical event entries`);
      }
      previousCanonical = canonical;
    }
  }
  return entries;
};

const validateEventListener = (
  listener,
  events,
  qualifyingEvents,
  unrelatedEvents,
  errors,
) => {
  const path = "report.observation.eventListener";
  if (!exactKeys(listener, EVENT_LISTENER_KEYS, path, errors)) {
    return;
  }
  if (listener.implementation !== EVENT_LISTENER_IMPLEMENTATION) {
    errors.push(`${path}.implementation must be "${EVENT_LISTENER_IMPLEMENTATION}"`);
  }
  if (listener.registeredBeforeAction !== true) {
    errors.push(`${path}.registeredBeforeAction must be true`);
  }
  if (listener.listenerBus !== EVENT_LISTENER_BUS) {
    errors.push(`${path}.listenerBus must be "${EVENT_LISTENER_BUS}"`);
  }
  if (listener.listenerBusVerified !== true) {
    errors.push(`${path}.listenerBusVerified must be true`);
  }
  if (listener.pollingInferenceUsed !== false) {
    errors.push(`${path}.pollingInferenceUsed must be false`);
  }
  exactArray(
    listener.requiredEventTypes,
    REQUIRED_EVENT_REGISTRATIONS,
    `${path}.requiredEventTypes`,
    errors,
  );
  if (!Array.isArray(listener.registrationStatus)) {
    errors.push(`${path}.registrationStatus must be an array`);
  } else if (
    listener.registrationStatus.length !== EVENT_REGISTRATION_TYPES.length
  ) {
    errors.push(
      `${path}.registrationStatus must contain ${EVENT_REGISTRATION_TYPES.length} entries`,
    );
  } else {
    const accepted = new Map();
    for (let index = 0; index < EVENT_REGISTRATION_TYPES.length; index++) {
      const registration = listener.registrationStatus[index];
      const registrationPath = `${path}.registrationStatus[${index}]`;
      if (!exactKeys(registration, EVENT_REGISTRATION_KEYS, registrationPath, errors)) {
        continue;
      }
      if (registration.eventType !== EVENT_REGISTRATION_TYPES[index]) {
        errors.push(
          `${registrationPath}.eventType must be "${EVENT_REGISTRATION_TYPES[index]}"`,
        );
      }
      if (typeof registration.registered !== "boolean") {
        errors.push(`${registrationPath}.registered must be a boolean`);
      }
      accepted.set(registration.eventType, registration.registered === true);
    }
    const requiredAccepted = REQUIRED_EVENT_REGISTRATIONS.every(
      eventType => accepted.get(eventType) === true,
    );
    if (listener.allRequiredRegistrationsAccepted !== requiredAccepted) {
      errors.push(
        `${path}.allRequiredRegistrationsAccepted must match required registration status`,
      );
    }
  }
  if (listener.allRequiredRegistrationsAccepted !== true) {
    errors.push(`${path}.allRequiredRegistrationsAccepted must be true`);
  }
  if (
    !isPositiveInteger(listener.rawEventCount) ||
    listener.rawEventCount !== events.length + unrelatedEvents.length
  ) {
    errors.push(
      `${path}.rawEventCount must equal scopedEventCount plus unrelatedEventCount`,
    );
  }
  if (listener.scopedEventCount !== events.length) {
    errors.push(`${path}.scopedEventCount must match the normalized events list`);
  }
  if (listener.unrelatedEventCount !== unrelatedEvents.length) {
    errors.push(`${path}.unrelatedEventCount must match unrelatedEvents`);
  }
  if (listener.callbackErrorCount !== 0) {
    errors.push(`${path}.callbackErrorCount must be 0 for accepted event evidence`);
  }
  const qualifyingTypes = [...new Set(qualifyingEvents.map(entry => entry.eventType))]
    .filter(isNonEmptyString)
    .sort();
  if (listener.gateSatisfied !== true) {
    errors.push(`${path}.gateSatisfied must be true`);
  }
  if (
    listener.gateEventCount !== qualifyingEvents.length ||
    !isPositiveInteger(listener.gateEventCount)
  ) {
    errors.push(`${path}.gateEventCount must match qualifying delivered label events`);
  }
  if (!Array.isArray(listener.matchingEventTypes)) {
    errors.push(`${path}.matchingEventTypes must be an array`);
  } else if (
    listener.matchingEventTypes.length !== qualifyingTypes.length ||
    listener.matchingEventTypes.some(
      (eventType, index) => eventType !== qualifyingTypes[index],
    )
  ) {
    errors.push(`${path}.matchingEventTypes must list sorted qualifying event types`);
  }
};

const validateEventObservation = (
  events,
  unrelatedEvents,
  listener,
  eventObservationUsed,
  errors,
) => {
  const normalizedEvents = validateEventArray(
    events,
    "report.observation.events",
    errors,
    "label",
  );
  const normalizedUnrelated = validateEventArray(
    unrelatedEvents,
    "report.observation.unrelatedEvents",
    errors,
    "unrelated",
  );
  if (normalizedEvents.length === 0) {
    errors.push(
      "report.observation.events must contain delivered probe-label events",
    );
  }
  const qualifyingEvents = normalizedEvents.filter(eventGateQualifies);
  if (qualifyingEvents.length === 0) {
    errors.push(
      "report.observation.events must include a delivered event causally matching the accessible name/text change",
    );
  }
  if (
    qualifyingEvents.some(
      entry => !EVENT_GATE_TYPES.includes(`${entry.type}:${entry.detail}`),
    )
  ) {
    errors.push("gate events must be property-change accessible-name or text-changed insert");
  }
  validateEventListener(
    listener,
    normalizedEvents,
    qualifyingEvents,
    normalizedUnrelated,
    errors,
  );
  if (eventObservationUsed !== true) {
    errors.push("report.observation.eventObservationUsed must be true");
  }
};

const validateFlags = (flags, path, errors, expected, allowedKeys) => {
  if (!exactKeys(flags, allowedKeys, path, errors)) {
    return;
  }
  for (const key of allowedKeys) {
    if (flags[key] !== expected[key]) {
      errors.push(`${path}.${key} must be ${JSON.stringify(expected[key])}`);
    }
  }
};

const validateChecksum = (report, observation, errors) => {
  if (report.checksumAlgorithm !== CHECKSUM_ALGORITHM) {
    errors.push(
      `report.checksumAlgorithm must be "${CHECKSUM_ALGORITHM}"`,
    );
  }
  if (
    typeof report.checksum !== "string" ||
    !CANONICAL_UINT64.test(report.checksum)
  ) {
    errors.push("report.checksum must be a canonical unsigned 64-bit decimal string");
    return;
  }
  let numeric;
  try {
    numeric = BigInt(report.checksum);
  } catch {
    errors.push("report.checksum must parse as an unsigned 64-bit integer");
    return;
  }
  if (numeric > UINT64_MAX) {
    errors.push("report.checksum must fit in an unsigned 64-bit integer");
    return;
  }
  let expected;
  try {
    expected = fnv1a64Text(canonicalJson(observation));
  } catch (error) {
    errors.push(`report.observation cannot be canonicalized: ${error.message}`);
    return;
  }
  if (report.checksum !== expected) {
    errors.push(
      `report.checksum ${report.checksum} does not equal FNV-1a64 of normalized observation fields (${expected})`,
    );
  }
};

const validateRoundtripObservationCore = (observation, actualEnvironment, errors) => {
  const versions = validateVersions(observation.versions, errors);
  validateObservationEnvironment(observation.environment, errors);
  validateProcessSeparation(observation.processSeparation, errors);
  if (versions) {
    validateDiscovery(observation.discovery, versions, errors);
  }
  const tree = validateTree(observation.tree, errors);
  validateButtonAction(observation.buttonAction, tree, errors);
  validateStateChange(observation.stateChange, tree, errors);
  validateActualEnvironment(actualEnvironment, observation.environment, errors);
  return observation;
};

const validateLegacyPassedObservation = (observation, actualEnvironment, errors) => {
  if (!exactKeys(observation, LEGACY_OBSERVATION_KEYS, "report.observation", errors)) {
    return null;
  }
  validateRoundtripObservationCore(observation, actualEnvironment, errors);
  if (!Array.isArray(observation.events) || observation.events.length !== 0) {
    errors.push(
      "report.observation.events must be an empty array when no event listener was used",
    );
  }
  if (observation.eventObservationUsed !== false) {
    errors.push("report.observation.eventObservationUsed must be false");
  }
  validateFlags(
    observation.flags,
    "report.observation.flags",
    errors,
    LEGACY_REQUIRED_BOUNDARY_FLAGS,
    LEGACY_CLAIM_KEYS,
  );
  return observation;
};

const validateLiveEventPassedObservation = (observation, actualEnvironment, errors) => {
  if (!exactKeys(observation, OBSERVATION_KEYS, "report.observation", errors)) {
    return null;
  }
  validateRoundtripObservationCore(observation, actualEnvironment, errors);
  validateEventObservation(
    observation.events,
    observation.unrelatedEvents,
    observation.eventListener,
    observation.eventObservationUsed,
    errors,
  );
  validateFlags(
    observation.flags,
    "report.observation.flags",
    errors,
    REQUIRED_BOUNDARY_FLAGS,
    CLAIM_KEYS,
  );
  return observation;
};

export function validateAtspiRoundtripReport(report) {
  const errors = [];
  if (!exactKeys(report, REPORT_KEYS, "report", errors)) {
    return { valid: false, status: null, errors };
  }
  if (report.schemaVersion !== REPORT_SCHEMA_VERSION) {
    errors.push(`report.schemaVersion must be ${REPORT_SCHEMA_VERSION}`);
  }
  if (report.kind !== REPORT_KIND) {
    errors.push(`report.kind must be "${REPORT_KIND}"`);
  }
  if (!["passed", "skipped", "failed"].includes(report.status)) {
    errors.push('report.status must be "passed", "skipped", or "failed"');
  }
  if (!hasValidDate(report.generatedAt)) {
    errors.push("report.generatedAt must be an ISO-8601 timestamp");
  }
  if (!["run-1", "run-2"].includes(report.runId)) {
    errors.push('report.runId must be "run-1" or "run-2"');
  }
  if (report.command !== COMMAND) {
    errors.push(`report.command must be "${COMMAND}"`);
  }
  if (!isNonEmptyString(report.reason)) {
    errors.push("report.reason must be a non-empty string");
  }

  if (report.status === "passed") {
    if (report.stage !== null) {
      errors.push("report.stage must be null for a passed round trip");
    }
    const eventMode = report.evidenceBoundary === EVIDENCE_BOUNDARY;
    const legacyMode = report.evidenceBoundary === LEGACY_EVIDENCE_BOUNDARY;
    if (!eventMode && !legacyMode) {
      errors.push(
        `report.evidenceBoundary must be "${EVIDENCE_BOUNDARY}" for delivered events or "${LEGACY_EVIDENCE_BOUNDARY}" for legacy round-trip-only evidence`,
      );
      return { valid: false, status: report.status, errors };
    }
    if (!exactKeys(report.environment, ENVIRONMENT_KEYS, "report.environment", errors)) {
      return { valid: false, status: report.status, errors };
    }
    validateObservationEnvironment(report.observation?.environment, errors);
    validateActualEnvironment(report.environment, report.observation?.environment, errors);
    validateChecksum(report, report.observation, errors);
    if (eventMode) {
      validateFlags(
        report.claims,
        "report.claims",
        errors,
        REQUIRED_BOUNDARY_FLAGS,
        CLAIM_KEYS,
      );
    } else {
      validateFlags(
        report.claims,
        "report.claims",
        errors,
        LEGACY_REQUIRED_BOUNDARY_FLAGS,
        LEGACY_CLAIM_KEYS,
      );
    }
    if (
      report.observation &&
      isRecord(report.observation.flags) &&
      canonicalJson(report.claims) !== canonicalJson(report.observation.flags)
    ) {
      errors.push("report.claims must equal report.observation.flags");
    }
    if (eventMode) {
      validateLiveEventPassedObservation(
        report.observation,
        report.environment,
        errors,
      );
    } else {
      validateLegacyPassedObservation(
        report.observation,
        report.environment,
        errors,
      );
    }
    return {
      valid: errors.length === 0,
      status: report.status,
      errors,
    };
  }

  if (report.status === "skipped") {
    if (report.evidenceBoundary !== LEGACY_EVIDENCE_BOUNDARY) {
      errors.push(
        `report.evidenceBoundary must be "${LEGACY_EVIDENCE_BOUNDARY}" for an explicit skip`,
      );
    }
    if (!SKIP_STAGES.includes(report.stage)) {
      errors.push(
        `report.stage must be one of ${SKIP_STAGES.join(", ")} for an explicit skip`,
      );
    }
    if (!report.reason.startsWith("SKIP:")) {
      errors.push("report.reason must start with SKIP: for an explicit skip");
    }
    if (report.observation === null) {
      if (report.checksum !== null) {
        errors.push("report.checksum must be null for an explicit skip without round-trip evidence");
      }
      if (report.environment !== null && !isRecord(report.environment)) {
        errors.push("report.environment must be null or an object for a skip");
      }
      validateFlags(
        report.claims,
        "report.claims",
        errors,
        LEGACY_CLEAR_BOUNDARY_FLAGS,
        LEGACY_CLAIM_KEYS,
      );
    } else {
      if (report.stage !== "event-delivery") {
        errors.push(
          "report.stage must be event-delivery when a skip preserves partial round-trip evidence",
        );
      }
      if (!exactKeys(report.environment, ENVIRONMENT_KEYS, "report.environment", errors)) {
        return { valid: false, status: report.status, errors };
      }
      validateObservationEnvironment(report.observation?.environment, errors);
      validateChecksum(report, report.observation, errors);
      validateFlags(
        report.claims,
        "report.claims",
        errors,
        LEGACY_REQUIRED_BOUNDARY_FLAGS,
        LEGACY_CLAIM_KEYS,
      );
      if (
        isRecord(report.observation.flags) &&
        isRecord(report.claims) &&
        canonicalJson(report.claims) !== canonicalJson(report.observation.flags)
      ) {
        errors.push("report.claims must equal report.observation.flags");
      }
      validateLegacyPassedObservation(
        report.observation,
        report.environment,
        errors,
      );
    }
    return {
      valid: errors.length === 0,
      status: report.status,
      errors,
    };
  }

  if (report.evidenceBoundary !== LEGACY_EVIDENCE_BOUNDARY) {
    errors.push(
      `report.evidenceBoundary must be "${LEGACY_EVIDENCE_BOUNDARY}" for a failed report`,
    );
  }
  if (report.observation !== null || report.checksum !== null) {
    errors.push("failed report must not carry observation or checksum evidence");
  }
  validateFlags(
    report.claims,
    "report.claims",
    errors,
    LEGACY_CLEAR_BOUNDARY_FLAGS,
    LEGACY_CLAIM_KEYS,
  );
  errors.push("failed AT-SPI2 round-trip reports are not accepted as evidence");
  return {
    valid: false,
    status: report.status,
    errors,
  };
}

export function compareAtspiRoundtripReports(first, second) {
  const errors = [];
  const firstResult = validateAtspiRoundtripReport(first);
  const secondResult = validateAtspiRoundtripReport(second);
  for (const error of firstResult.errors) {
    errors.push(`first: ${error}`);
  }
  for (const error of secondResult.errors) {
    errors.push(`second: ${error}`);
  }
  if (firstResult.errors.length > 0 || secondResult.errors.length > 0) {
    return {
      valid: false,
      status: null,
      repeatStable: false,
      observationsIdentical: false,
      checksumsEqual: false,
      errors,
    };
  }
  if (first.status !== second.status) {
    errors.push(`repeat statuses differ: ${first.status} vs ${second.status}`);
    return {
      valid: false,
      status: "failed",
      repeatStable: false,
      observationsIdentical: false,
      checksumsEqual: false,
      errors,
    };
  }
  if (first.status === "skipped") {
    if (first.stage !== second.stage) {
      errors.push(`skipped stages differ: ${first.stage} vs ${second.stage}`);
      return {
        valid: false,
        status: "failed",
        repeatStable: false,
        observationsIdentical: false,
        checksumsEqual: false,
        errors,
      };
    }
    const firstPartial = first.observation !== null;
    const secondPartial = second.observation !== null;
    if (firstPartial !== secondPartial) {
      errors.push("skipped reports must either both preserve partial round-trip evidence or both omit it");
      return {
        valid: false,
        status: "failed",
        repeatStable: false,
        observationsIdentical: false,
        checksumsEqual: false,
        errors,
      };
    }
    if (firstPartial) {
      if (first.runId === second.runId) {
        errors.push("repeat reports must use different runId values");
      }
      if (
        first.environment.runtime.privateRuntimeDir ===
        second.environment.runtime.privateRuntimeDir
      ) {
        errors.push("repeat runs must use separate private runtime directories");
      }
      if (
        first.environment.dbus.sessionBusAddress ===
        second.environment.dbus.sessionBusAddress
      ) {
        errors.push("repeat runs must use separate private session bus addresses");
      }
      if (
        first.environment.dbus.accessibilityBusAddress ===
        second.environment.dbus.accessibilityBusAddress
      ) {
        errors.push("repeat runs must use separate private accessibility bus addresses");
      }
      if (first.checksum !== second.checksum) {
        errors.push(`repeat checksums differ: ${first.checksum} vs ${second.checksum}`);
      }
      let observationsIdentical = false;
      try {
        observationsIdentical =
          canonicalJson(first.observation) === canonicalJson(second.observation);
      } catch (error) {
        errors.push(`repeat observations cannot be canonicalized: ${error.message}`);
      }
      if (!observationsIdentical) {
        errors.push("repeat observations differ");
      }
      const checksumsEqual = first.checksum === second.checksum;
      const repeatStable =
        firstResult.valid &&
        secondResult.valid &&
        checksumsEqual &&
        observationsIdentical &&
        errors.length === 0;
      return {
        valid: errors.length === 0,
        status: errors.length === 0 ? "skipped" : "failed",
        repeatStable,
        observationsIdentical,
        checksumsEqual,
        errors,
      };
    }
    return {
      valid: errors.length === 0,
      status: "skipped",
      repeatStable: false,
      observationsIdentical: false,
      checksumsEqual: false,
      errors,
    };
  }
  if (first.runId === second.runId) {
    errors.push("repeat reports must use different runId values");
  }
  if (
    first.environment.runtime.privateRuntimeDir ===
    second.environment.runtime.privateRuntimeDir
  ) {
    errors.push("repeat runs must use separate private runtime directories");
  }
  if (
    first.environment.dbus.accessibilityBusAddress ===
    second.environment.dbus.accessibilityBusAddress
  ) {
    errors.push("repeat runs must use separate private accessibility bus addresses");
  }
  if (
    first.environment.dbus.sessionBusAddress ===
    second.environment.dbus.sessionBusAddress
  ) {
    errors.push("repeat runs must use separate private session bus addresses");
  }
  if (first.checksum !== second.checksum) {
    errors.push(`repeat checksums differ: ${first.checksum} vs ${second.checksum}`);
  }
  let observationsIdentical = false;
  try {
    observationsIdentical =
      canonicalJson(first.observation) === canonicalJson(second.observation);
  } catch (error) {
    errors.push(`repeat observations cannot be canonicalized: ${error.message}`);
  }
  if (!observationsIdentical) {
    errors.push("repeat observations differ");
  }
  const checksumsEqual = first.checksum === second.checksum;
  const repeatStable =
    firstResult.valid &&
    secondResult.valid &&
    checksumsEqual &&
    observationsIdentical &&
    errors.length === 0;
  return {
    valid: errors.length === 0,
    status: repeatStable ? "passed" : "failed",
    repeatStable,
    observationsIdentical,
    checksumsEqual,
    errors,
  };
}

function readJson(file) {
  const text = readFileSync(resolve(file), "utf8");
  return JSON.parse(text.charCodeAt(0) === 0xfeff ? text.slice(1) : text);
}

function runCli(argv) {
  let firstPath = null;
  let repeatPath = null;
  for (let index = 0; index < argv.length; index++) {
    const arg = argv[index];
    if (arg === "--repeat" || arg === "--repeat-report") {
      repeatPath = argv[++index];
      if (!repeatPath) {
        console.error("--repeat requires a report path");
        return 2;
      }
    } else if (arg.startsWith("-")) {
      console.error(`unknown argument ${arg}`);
      return 2;
    } else if (firstPath === null) {
      firstPath = arg;
    } else {
      console.error("only one primary report path is supported; use --repeat");
      return 2;
    }
  }
  if (firstPath === null) {
    console.error(
      "usage: node scripts/accessibility-atspi/validate-report.mjs <report.json> [--repeat <repeat-report.json>]",
    );
    return 2;
  }
  let first;
  let second = null;
  try {
    first = readJson(firstPath);
    if (repeatPath !== null) {
      second = readJson(repeatPath);
    }
  } catch (error) {
    console.error(`invalid accessibility AT-SPI2 report: ${error.message}`);
    return 1;
  }
  const result =
    second === null
      ? validateAtspiRoundtripReport(first)
      : compareAtspiRoundtripReports(first, second);
  if (!result.valid) {
    console.error(`invalid accessibility AT-SPI2 report: ${firstPath}`);
    for (const error of result.errors) {
      console.error(`  - ${error}`);
    }
    return 1;
  }
  if (second === null) {
    console.log(
      `valid accessibility AT-SPI2 report: ${firstPath} (${result.status})`,
    );
  } else {
    console.log(
      `valid accessibility AT-SPI2 repeat pair: ${firstPath} + ${repeatPath} (${result.status}, repeatStable=${result.repeatStable})`,
    );
  }
  return 0;
}

const invokedPath = process.argv[1] ? resolve(process.argv[1]) : undefined;
const modulePath = fileURLToPath(import.meta.url);
if (invokedPath === modulePath) {
  process.exitCode = runCli(process.argv.slice(2));
}
