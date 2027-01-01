import {
  ACTION_NAME,
  CHECKSUM_ALGORITHM,
  COMMAND,
  DBUS_WRAPPER,
  EVIDENCE_BOUNDARY,
  EVENT_LISTENER_BUS,
  EVENT_LISTENER_IMPLEMENTATION,
  GET_ADDRESS_METHOD,
  LABEL_TEXT_AFTER,
  LABEL_TEXT_BEFORE,
  LEGACY_CLEAR_BOUNDARY_FLAGS,
  LEGACY_EVIDENCE_BOUNDARY,
  LEGACY_REQUIRED_BOUNDARY_FLAGS,
  REPORT_KIND,
  REPORT_SCHEMA_VERSION,
  REQUIRED_BOUNDARY_FLAGS,
  REQUIRED_EVENT_REGISTRATIONS,
  XVFB_SCREEN,
  XVFB_WRAPPER,
  observationChecksum,
} from "../../scripts/accessibility-atspi/report-schema.mjs";

const clone = value => structuredClone(value);

const labelSource = {
  scope: "probe-label",
  accessibleRoot: "0",
  treePath: "0/0/1",
  roleId: "label",
};

function deliveredEvents() {
  return [
    {
      type: "object:property-change",
      eventType: "object:property-change:accessible-name",
      detail: "accessible-name",
      propertyName: "accessible-name",
      source: clone(labelSource),
      payload: {
        value: LABEL_TEXT_AFTER,
        accessibleName: LABEL_TEXT_AFTER,
        accessibleText: LABEL_TEXT_AFTER,
        changeKind: "accessible-name",
        offset: null,
        length: null,
      },
    },
    {
      type: "object:text-changed",
      eventType: "object:text-changed:delete",
      detail: "delete",
      propertyName: null,
      source: clone(labelSource),
      payload: {
        value: LABEL_TEXT_BEFORE,
        accessibleName: LABEL_TEXT_AFTER,
        accessibleText: LABEL_TEXT_AFTER,
        changeKind: "delete",
        offset: 0,
        length: LABEL_TEXT_BEFORE.length,
      },
    },
    {
      type: "object:text-changed",
      eventType: "object:text-changed:insert",
      detail: "insert",
      propertyName: null,
      source: clone(labelSource),
      payload: {
        value: LABEL_TEXT_AFTER,
        accessibleName: LABEL_TEXT_AFTER,
        accessibleText: LABEL_TEXT_AFTER,
        changeKind: "insert",
        offset: 0,
        length: LABEL_TEXT_AFTER.length,
      },
    },
  ];
}

function eventListenerObservation() {
  return {
    implementation: EVENT_LISTENER_IMPLEMENTATION,
    registeredBeforeAction: true,
    registrationStatus: [
      {
        eventType: "object:property-change:accessible-name",
        registered: true,
      },
      { eventType: "object:state-changed", registered: true },
      { eventType: "object:text-changed", registered: true },
    ],
    requiredEventTypes: [...REQUIRED_EVENT_REGISTRATIONS],
    allRequiredRegistrationsAccepted: true,
    listenerBus: EVENT_LISTENER_BUS,
    listenerBusVerified: true,
    pollingInferenceUsed: false,
    rawEventCount: 3,
    scopedEventCount: 3,
    unrelatedEventCount: 0,
    callbackErrorCount: 0,
    gateSatisfied: true,
    gateEventCount: 2,
    matchingEventTypes: [
      "object:property-change:accessible-name",
      "object:text-changed:insert",
    ],
  };
}

export function makeObservation() {
  const node = overrides => ({
    actions: [],
    bounds: [0, 0, 360, 140],
    depth: 0,
    interfaces: ["Accessible", "Collection", "Component"],
    name: "",
    path: "0",
    roleId: "frame",
    roleName: "frame",
    states: ["enabled", "sensitive", "visible", "showing"],
    text: null,
    ...overrides,
  });
  const label = overrides =>
    node({
      bounds: [0, 42, 360, 17],
      depth: 2,
      interfaces: ["Accessible", "Collection", "Component", "Hypertext", "Text"],
      name: LABEL_TEXT_BEFORE,
      path: "0/0/1",
      roleId: "label",
      roleName: "label",
      text: LABEL_TEXT_BEFORE,
      ...overrides,
    });
  const button = node({
    actions: [
      {
        description: "Clicks the button",
        index: 0,
        keyBinding: "",
        name: ACTION_NAME,
      },
    ],
    bounds: [0, 0, 360, 34],
    depth: 2,
    interfaces: ["Accessible", "Action", "Collection", "Component", "Image"],
    name: "Activate probe",
    path: "0/0/0",
    roleId: "push-button",
    roleName: "push button",
    states: ["enabled", "sensitive", "visible", "showing", "focusable"],
  });
  const filler = node({
    bounds: [0, 0, 360, 140],
    depth: 1,
    path: "0/0",
    roleId: "filler",
    roleName: "filler",
  });
  const frame = node({
    name: "MoUI Sun AT-SPI Probe",
  });
  const observations = {
    versions: {
      app: {
        atspiVersion: "2.52.0",
        giVersion: "3.48.2",
        gtkVersion: "3.24.41",
        process: "app.py",
        pythonVersion: "3.12.3",
        toolkitName: "gtk",
        toolkitVersion: "3.24.41",
      },
      client: {
        atspiVersion: "2.52.0",
        giVersion: "3.48.2",
        process: "client.py",
        pythonVersion: "3.12.3",
        toolkitName: "gtk",
        toolkitVersion: "3.24.41",
      },
    },
    environment: {
      xvfb: {
        wrapper: XVFB_WRAPPER,
        version: "2:21.1.12-1ubuntu1.9",
        screen: XVFB_SCREEN,
        private: true,
      },
      dbus: {
        wrapper: DBUS_WRAPPER,
        version: "1.14.10",
        sessionBusPrivate: true,
        accessibilityBusAddressKind: "unix:path",
        accessibilityBusAddressUnderPrivateRuntimeDir: true,
        getAddressMethod: GET_ADDRESS_METHOD,
        registryActive: true,
      },
      cleanupComplete: true,
    },
    processSeparation: {
      appProcess: "app.py",
      clientProcess: "client.py",
      appStartedBeforeClient: true,
      separateProcesses: true,
      appUsesGtk3: true,
      clientUsesAtspi2Client: true,
    },
    discovery: {
      desktopApplicationCount: 1,
      matchedApplicationIndex: 0,
      matchedFrameIndex: 0,
      applicationName: "MoUI Sun AT-SPI Probe",
      windowTitle: "MoUI Sun AT-SPI Probe",
      toolkitName: "gtk",
      toolkitVersion: "3.24.41",
    },
    tree: {
      before: [frame, filler, button, label()],
      after: [
        clone(frame),
        clone(filler),
        clone(button),
        label({ name: LABEL_TEXT_AFTER, text: LABEL_TEXT_AFTER }),
      ],
    },
    buttonAction: {
      buttonPath: "0/0/0",
      interface: "Action",
      actionCount: 1,
      actionIndex: 0,
      actionName: ACTION_NAME,
      actionDescription: "Clicks the button",
      actionKeyBinding: "",
      availableActions: [
        {
          description: "Clicks the button",
          index: 0,
          keyBinding: "",
          name: ACTION_NAME,
        },
      ],
      invoked: true,
      returned: true,
      clientProcessSeparateFromApp: true,
    },
    stateChange: {
      observed: true,
      changed: true,
      nameChanged: true,
      textChanged: true,
      labelPath: "0/0/1",
      labelNameBefore: LABEL_TEXT_BEFORE,
      labelNameAfter: LABEL_TEXT_AFTER,
      labelTextBefore: LABEL_TEXT_BEFORE,
      labelTextAfter: LABEL_TEXT_AFTER,
      labelStatesBefore: ["enabled", "sensitive", "visible", "showing"],
      labelStatesAfter: ["enabled", "sensitive", "visible", "showing"],
      buttonStatesBefore: [
        "enabled",
        "sensitive",
        "visible",
        "showing",
        "focusable",
      ],
      buttonStatesAfter: [
        "enabled",
        "sensitive",
        "visible",
        "showing",
        "focusable",
      ],
    },
    events: deliveredEvents(),
    unrelatedEvents: [],
    eventListener: eventListenerObservation(),
    eventObservationUsed: true,
    flags: clone(REQUIRED_BOUNDARY_FLAGS),
  };
  return observations;
}

export function makeLegacyObservation() {
  const observation = makeObservation();
  delete observation.unrelatedEvents;
  delete observation.eventListener;
  observation.events = [];
  observation.eventObservationUsed = false;
  observation.flags = clone(LEGACY_REQUIRED_BOUNDARY_FLAGS);
  return observation;
}

export function makeSessionResult({
  runtimeDir = "/tmp/moui-atspi-fixture",
  display = ":101",
  appPid = 900101,
  clientPid = 900102,
  observation = makeObservation(),
  cleanupComplete = true,
  status = "passed",
  stage = null,
  reason = "observed AT-SPI2 query, button click action, label accessible name/text change, and live delivered accessibility events from a separate client process",
} = {}) {
  const sessionBusAddress = `unix:path=/tmp/dbus-fixture-${display.slice(1)}`;
  return {
    schemaVersion: 1,
    status,
    stage,
    reason,
    display,
    runtimeDir,
    observation:
      status === "passed" ||
      (status === "skipped" && stage === "event-delivery")
        ? clone(observation)
        : null,
    sessionEnvironment: {
      display,
      sessionBusAddress,
      parentSessionBusAddress: "unix:path=/run/user/1000/bus",
      sessionBusPrivate: true,
      childSessionBusAddressDiffersFromParent: true,
      accessibilityBusAddress: `unix:path=${runtimeDir}/at-spi/bus_${display.slice(1)}`,
      accessibilityBusAddressKind: "unix:path",
      accessibilityBusAddressUnderPrivateRuntimeDir: true,
      getAddressMethod: GET_ADDRESS_METHOD,
      registryActive: true,
    },
    processes: {
      appPid,
      clientPid,
      separateProcesses: appPid !== clientPid,
      appStartedBeforeClient: true,
    },
    cleanup: {
      complete: cleanupComplete,
      killedPids: [appPid],
    },
  };
}

export function makePassedReport({
  runtimeDir = "/tmp/moui-atspi-fixture",
  display = ":101",
  appPid = 900101,
  clientPid = 900102,
  observation = makeObservation(),
  runId = "run-1",
  generatedAt = "2026-12-30T00:00:00.000Z",
} = {}) {
  const sessionBusAddress = `unix:path=/tmp/dbus-fixture-${display.slice(1)}`;
  const accessibilityBusAddress = `unix:path=${runtimeDir}/at-spi/bus_${display.slice(1)}`;
  const reportObservation = clone(observation);
  reportObservation.environment.xvfb = {
    wrapper: XVFB_WRAPPER,
    version: "2:21.1.12-1ubuntu1.9",
    screen: XVFB_SCREEN,
    private: true,
  };
  reportObservation.environment.dbus = {
    wrapper: DBUS_WRAPPER,
    version: "1.14.10",
    sessionBusPrivate: true,
    accessibilityBusAddressKind: "unix:path",
    accessibilityBusAddressUnderPrivateRuntimeDir: true,
    getAddressMethod: GET_ADDRESS_METHOD,
    registryActive: true,
  };
  reportObservation.environment.cleanupComplete = true;
  reportObservation.flags = clone(REQUIRED_BOUNDARY_FLAGS);
  return {
    schemaVersion: REPORT_SCHEMA_VERSION,
    kind: REPORT_KIND,
    status: "passed",
    evidenceBoundary: EVIDENCE_BOUNDARY,
    generatedAt,
    runId,
    stage: null,
    reason:
      "observed AT-SPI2 query, button click action, label accessible name/text change, and live delivered accessibility events from a separate client process",
    command: COMMAND,
    environment: {
      platform: "linux",
      xvfb: {
        wrapper: XVFB_WRAPPER,
        display,
        screen: XVFB_SCREEN,
        version: "2:21.1.12-1ubuntu1.9",
        private: true,
      },
      dbus: {
        wrapper: DBUS_WRAPPER,
        version: "1.14.10",
        sessionBusAddress,
        sessionBusPrivate: true,
        parentSessionBusAddress: "unix:path=/run/user/1000/bus",
        childSessionBusAddressDiffersFromParent: true,
        accessibilityBusAddress,
        accessibilityBusAddressKind: "unix:path",
        accessibilityBusAddressUnderPrivateRuntimeDir: true,
        getAddressMethod: GET_ADDRESS_METHOD,
        registryActive: true,
      },
      runtime: {
        privateRuntimeDir: runtimeDir,
        removedAfterRun: true,
        leftoverPidsAfterExit: [],
      },
      processes: {
        appPid,
        clientPid,
        separateProcesses: appPid !== clientPid,
        appStartedBeforeClient: true,
      },
      cleanup: {
        complete: true,
        killedPids: [appPid, clientPid],
      },
    },
    observation: reportObservation,
    checksumAlgorithm: CHECKSUM_ALGORITHM,
    checksum: observationChecksum(reportObservation),
    claims: clone(REQUIRED_BOUNDARY_FLAGS),
  };
}

export function makeLegacyPassedReport(options = {}) {
  const report = makePassedReport({
    ...options,
    observation: options.observation ?? makeLegacyObservation(),
  });
  report.observation.flags = clone(LEGACY_REQUIRED_BOUNDARY_FLAGS);
  report.evidenceBoundary = LEGACY_EVIDENCE_BOUNDARY;
  report.claims = clone(LEGACY_REQUIRED_BOUNDARY_FLAGS);
  report.checksum = observationChecksum(report.observation);
  return report;
}

export function makePartialEventSkippedReport(options = {}) {
  const report = makeLegacyPassedReport(options);
  report.status = "skipped";
  report.stage = "event-delivery";
  report.reason =
    options.reason ??
    "SKIP: live AT-SPI2 event delivery blocked: no delivered probe-label event causally matched the idle-to-activated accessible name/text change";
  return report;
}

export function makeSkippedReport({
  stage = "display",
  reason = "SKIP: Xvfb display could not be started or opened under xvfb-run",
  runId = "run-1",
  generatedAt = "2026-12-30T00:00:00.000Z",
} = {}) {
  return {
    schemaVersion: REPORT_SCHEMA_VERSION,
    kind: REPORT_KIND,
    status: "skipped",
    evidenceBoundary: LEGACY_EVIDENCE_BOUNDARY,
    generatedAt,
    runId,
    stage,
    reason,
    command: COMMAND,
    environment: null,
    observation: null,
    checksumAlgorithm: CHECKSUM_ALGORITHM,
    checksum: null,
    claims: clone(LEGACY_CLEAR_BOUNDARY_FLAGS),
  };
}
