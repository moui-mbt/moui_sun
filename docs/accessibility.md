# Sun accessibility core

Sun accessibility is currently **partial**. The repository contains a portable
semantic-tree core, action and announcement policy, an immutable structural
diff, and a revisioned host-bridge contract. On top of that core it now carries
checked-in desktop adapters for macOS NSAccessibility, Windows UI Automation
(UIA), and Linux AT-SPI2, backed by one shared pure-C host engine. Each adapter
has a native shim, a portable unavailable fallback, typed availability probes,
and deterministic host tests. Historical merged-main CI run `50534867927` at commit
`f3d0b75` observed the host-engine checks, bridge seams, deterministic proofs,
and bounded runtime availability probes. An iOS UIKit accessibility seam
(`moui_sun_renderer/accessibility/ios`) now bridges the same shared engine to
`UIAccessibilityElement` in the simulator proof app and carries a bounded
in-process UIKit runtime query/action observation. On 2026-12-30, a bounded local Linux AT-SPI2query and action round trip was observed under Xvfb and a private D-Bus session
with a Python GI GTK3 probe app and a separate Atspi client process. The
observation carries the exact boundary
`xvfb-private-dbus-atspi2-round-trip-not-physical-desktop-not-screen-reader-certification`;
also on 2026-12-30, the macOS CI job observed a bounded in-process
NSAccessibilityElement runtime query and AXPress action round trip on macOS
`26.7.3` (`Version 26.7.3 (Build 25G342)`) with AppKit `com.apple.AppKit`
`2685.70.102` (`6.9`). That observation carries the exact boundary
`macos-nsaccessibility-in-process-query-action-not-external-inspector-not-screen-reader-not-physical-desktop-L3`
and FNV-1a64 checksum `7673848980333538187` with repeat identity; its
announcement was posted only and its focus notification was not posted because
no key window was available. It is not external-inspector, screen-reader,
delivered-notification, OS-focus, or physical-desktop L3 evidence. Also on
2026-12-30, the Windows CI job observed a bounded in-process Windows UI
Automation COM provider property, fragment-navigation, typed-pattern, and
shared-engine action-queue round trip on Windows Server 2022 Datacenter
(`10.0.20348`, build `20348.6019`) with `UIAutomationCore.dll` file version
`7.2.20348.3692`. That observation carries the exact boundary
`windows-uia-provider-in-process-query-invoke-not-uia-client-not-inspector-not-screen-reader-not-physical-desktop-L3`
and FNV-1a64 checksum `13073673111437357295` with repeat identity; the host raw
element provider remained `null` and OS focus requests were rejected. None of
these bounded observations promotes `accessibility` above **partial**; no
dedicated accessibility-inspector app, screen-reader certification, or
physical-desktop L3 observation exists. Those gaps are listed at the end of
this document.

On 2027-01-01, the standalone macOS NSAccessibility delivered-events probe
compiled and linked the shared pure-C host engine, the checked-in macOS
accessibility shim, and its Objective-C++ observer harness on the hosted macOS
runner. The adapter's bounded priority fix maps announcement priorities to the
public AppKit constants `NSAccessibilityPriorityHigh` (`90`) and
`NSAccessibilityPriorityMedium` (`50`). In first-head PR #178 CI run
`53137350639` (macOS job `164547108800`), the build/link step passed and both
runtime probe runs exited 0 with an explicit `SKIP:` at `window-session`
because `NSApplication` could not establish a visible key `NSWindow`
(`app.keyWindow match=false`, `window.isKeyWindow=false`,
`window.isVisible=true`) within the bounded activation budget. The report
carries skip boundary
`macos-nsaccessibility-adapter-delivered-events-not-observed-on-host`, null
observation/checksum/event fields, and no observer registrations or callback
errors; adapter, engine, and observer were not created, the window was created
and closed, and retained-element counts were zero. This is honest compile/link
and environment-skip evidence only; no delivered announcement/focus
notification, payload, element provenance, or observer callback was observed.

Continuation head `2e8025d7a41c705a4d84ca826498bef33ff72a22` (task
`task_4b0b0faac182`, dispatch `ctx_5017c8f8b0c1`, base
`acc9bb467b2064b569204d518ddd2aa26f5c18e0`) ports the hosted-runner activation
pattern to the #178 probe: Regular activation policy with original/after
capture and cleanup restore, a centered on-screen `320x180` frame derived from
the main/available `NSScreen visibleFrame` with a 40 px margin,
`alphaValue = 1.0`, `NSRunningApplication activateWithOptions:(AllWindows |
IgnoringOtherApps)`, `[app activateIgnoringOtherApps:YES]`,
`[window orderFrontRegardless]`, and `[window makeKeyAndOrderFront:nil]`,
followed by a bounded `[app run]` monitor/deadline pump that reports readiness
only when `window.isVisible && window.isKeyWindow && app.keyWindow == window`
is observed and rechecks the same predicate before announcement/focus actions.
PR CI run `53179760009` (run 557, attempt 1, `pull_request`, created
`2027-01-01T18:21:13Z`, completed `2027-01-01T18:41:07Z`) passed all six jobs:
macOS Sun lab `164680543081` `18:21:15Z–18:24:21Z`, HarmonyOS
`164680543388` `18:21:15Z–18:22:33Z`, Windows `164680543404`
`18:21:15Z–18:24:45Z`, Linux `164680543408` `18:21:15Z–18:25:56Z`, iOS
simulator `164680543432` `18:31:16Z–18:34:12Z`, and Android `164680543449`
`18:21:15Z–18:41:06Z`; macOS step 18 build/run succeeded
`18:22:48Z–18:23:07Z` and step 33 upload succeeded `18:24:12Z–18:24:13Z`.
Artifact `moui-sun-macos-accessibility-events-evidence` (`18418270512`,
234656 bytes, API digest
`sha256:e058d93ebb44c3e12c2b13cb7f70299bffb2cf5bcad7a37658adffc3bc2bd238`)
matched size and SHA-256 on download, and build status was `passed`.
Activation telemetry observed `activationPolicyOriginal=prohibited`,
`activationPolicyAfter=regular`, `windowOnScreen=true`, `windowAlphaOne=true`,
`attemptCount=1`, `elapsedMs=400/349`, `diagnosticsEmitted=1`,
`diagnosticsSuppressed=0`, `diagnosticsCap=12`, `budgetExhausted=false`,
`activationFailed=false`, `keyWindowReadyObserved=true`, and pre-action
recheck `attemptCount=1`, `keyWindowRecheckElapsedMs=2/4`,
`keyWindowRecheckReady=true`. Both runs still exited 0 with raw probe code `2`
and normalized status `skipped` at stage `delivered-events-unobserved` with
the exact reason `SKIP: In-process self-pid AXObserver callbacks did not
observe any delivered Sun announcement/focus notification within the bounded
CFRunLoop pump; posted notifications were not delivered to the registered
observer on this runner`. The normalized reports carry observed skip boundary
`macos-nsaccessibility-adapter-delivered-events-not-observed-on-host`,
`observation=null`, `checksum=null`, `failureEvidence=null`, and all claim
flags false; cleanup reached observer setup with adapter/engine/observer
created and disposed, observer notifications and run-loop source removed,
observer released, bridge detach verified, window created and closed,
activation policy restored, activation monitor invalidated, and retained
elements before/after dispose `3` and `0`. The summary records
`repeatStable=true`, `repeatChecksum=null`, `repeatMismatch=null`, and
`exitCode=0`; canonical activation/skip facts were equal across runs while
run-local `runId`, `generatedAt`, and elapsed telemetry differed. The declared
pass boundary was not achieved, and no delivered announcement/focus callback,
observer notification name, callback-error count, payload, or provenance is
claimed.

A bounded repair continuation at head `f89ad7064af5c6ffa879396715a36e3d860063ab`
(task item 610, base `acc9bb467b2064b569204d518ddd2aa26f5c18e0`) fixes the
observer callback-context defect: both `AXObserverAddNotification`
registrations now pass the stable `&callbackContext` pointer declared before
observer creation and held through registration, the `CFRunLoop` pump, and
cleanup instead of `NULL`; the callback's null-refcon guard therefore cannot
reach a delivered-event success path. The focus payload contract also requires
a present empty info dictionary (no raw keys, message, or priority). PR CI run
`53201889242` (attempt 3, `pull_request`, all six jobs success; macOS job
`164765572278`, step 18 delivered-events build/run twice
`22:10:22Z–22:10:29Z`, step 33 upload `22:11:07Z–22:11:08Z`) produced artifact
`moui-sun-macos-accessibility-events-evidence` (`18427789265`, 241111 bytes,
GitHub digest
`sha256:029f58934c2746b6b94190dc7d489d8db35ab2938dd9b624e9d62babe49fb9bf`,
created `2027-01-01T22:11:08Z`), whose downloaded ZIP SHA-256 matched exactly.
On macOS `26.7.3` build `25G342` arm64 with AppKit `com.apple.AppKit`
`2685.70.102` (`6.9`) and an available WindowServer session, both runs passed
with observer registrations `AXAnnouncementRequested` and
`AXFocusedUIElementChanged` succeeding on the application element,
`callbackCount=2`, `callbackErrorCount=0`, order `AXAnnouncementRequested`
then `AXFocusedUIElementChanged`, and the exact boundary
`macos-hosted-runner-sun-nsaccessibility-adapter-delivered-announcement-focus-notifications-not-voiceover-not-inspector-not-os-focus-not-physical-desktop-L3`.
The announcement callback carried message `Status ready`, priority `50`
(medium), raw keys `AXAnnouncementKey`/`AXPriorityKey`, and self-pid
`AXApplication` provenance; the focus callback carried a present empty info
dictionary, no message/priority, and retained self-pid `AXButton` provenance
`Save`/`Save changes`/`AXFocused=true`. Cleanup removed notifications and the
run-loop source, released the observer, verified bridge detach, restored
activation policy, invalidated the monitor, and retained elements went `3` to
`0` with `root`/`button`/`status` handles all not retained. Summary observation
checksum and repeat checksum are the same SHA-256
`8f550d4bd90ecde9cd555fd372c83e15ba6c6a9490f359e060cc2266a905b6db`,
`repeatStable=true`, `repeatMismatch=null`, `exitCode=0`; no explicit SKIP
appears in the reports or logs. The earlier skip and null-evidence paragraphs
remain historical facts for preceding heads and do not describe this observed
head. `accessibility` remains **partial**; no VoiceOver or screen-reader
delivery, Accessibility Inspector/XCTest observation, OS keyboard focus,
physical-desktop L3, accessibility parity, timing, hardware GPU, quiet host,
gate pass, competitor superiority, promotion, or release approval is claimed.

In PR CI run `52857493344` (head `ec8d70718503a7325719175d4266c4bd37a06295`,
base `a4d4b54b67596e12d1780b47b03153780e8ffaa6`), the iOS job
`163630514625` (runner `1000005690`) observed a bounded in-process UIKit runtime query and activation
round trip on simulator runtime `iOS 26.2` with device `iPhone 16e`, Xcode
`26.6`, and SDK `iphonesimulator 26.5`. The passed report carries the exact
boundary
`ios-simulator-uikit-runtime-query-action-not-voiceover-not-inspector-not-screen-reader-not-physical-device-L3`
and repeat digest `fnv1a64:16308198662497086047`; the two raw launches and
finalized report are byte-identical. The observation is limited to the in-process
simulator UIKit element and action callback route, not VoiceOver delivery,
Accessibility Inspector/XCTest UI automation, screen-reader behavior,
physical-device L3, or mobile route parity.

## Core model

The implementation lives in `moui_sun_renderer/accessibility`. It is part of the
existing `wzzc-dev/moui_sun` module, so no root `moon.work` member is needed.
The package reuses MoUI's `@core.Rect`, `@core.Point`, and the exact registry
dependency `wzzc-dev/moui@0.11.3` instead of introducing a parallel geometry or
UI model.

`AccessibilityNodeSpec` is the builder input. It carries:

- a stable string `id` and a `parent_id` (`None` only for the root);
- one role from the bounded `AccessibilityRole` set;
- a label, description, and value;
- `@core.Rect` bounds;
- enabled, visible, focused, selected, checked, expanded, busy, and live-region
  state; and
- the actions the node supports.

The role set is `Button`, `Checkbox`, `Radio`, `Toggle`, `TextField`,
`StaticText`, `Slider`, `List`, `ListItem`, `Dialog`, `Image`, `Link`,
`Progress`, `Group`, `ScrollArea`, and `Custom`. Custom controls start with an
empty action set so their application owns the exact contract.

The built `AccessibilityTree` contains immutable nodes in deterministic
pre-order. Each node exposes its parent and ordered children, state, bounds,
and actions. `AccessibilityRole::default_actions()` supplies the default
action sets for the standard roles.

## Builder limits and rejection

`AccessibilityTree::build(root_id, specs, limits)` is bounded by
`AccessibilityLimits`. The defaults are:

| Limit | Default |
| --- | ---: |
| Nodes | 512 |
| Depth | 16 |
| Children per node | 64 |
| Label length | 128 characters |
| Value length | 256 characters |
| Description length | 512 characters |

The builder returns typed `AccessibilityBuildError` values instead of
accepting a malformed tree. It rejects:

- too many nodes, empty ids, and duplicate ids;
- a missing root, a root with a parent, and multiple parentless roots;
- missing parents, self-parents, cycles, and nodes unreachable from the root;
- depth or child-count overflow;
- non-finite or non-positive bounds;
- label, value, or description overflow;
- more than one focused node.

No host callback is made until a tree has passed these checks.

## Traversal and hit testing

Traversal is deterministic:

- `pre_order()` returns the stable node order used by the builder and diff.
- `focus_order()` keeps enabled, visible nodes that support `Focus`, in
  pre-order.
- `focus_next()` and `focus_previous()` wrap at the ends. With no current
  focus, they start at the first or last focusable node, respectively.
- `hit_test(point)` returns the deepest visible node whose bounds contain the
  point. Equal-depth overlap resolves to the later node in pre-order, matching
  paint order.

## Actions

The action enum is `Press`, `Focus`, `Toggle`, `SetValue`, `Increment`,
`Decrement`, `Scroll`, `ShowMenu`, and `Dismiss`. Dispatch returns a
deterministic `AccessibilityActionOutcome` such as `Pressed(id)`,
`Focused(id)`, `Toggled(id, checked)`, or `ValueSet(id, value)`.

Dispatch rejects:

- an unknown node with `InvalidNode`;
- a disabled node with `DisabledNode`;
- an action not present on the node with `UnsupportedAction`;
- `SetValue` without a value with `MissingActionValue`; and
- `Toggle` on a node without a checked state with `NotCheckable`.

The core does not silently coerce unsupported or disabled actions.

## Announcements and live regions

A node's `live_region` policy is `Off`, `Polite`, or `Assertive`.
`live_region_announcement()` builds a host-facing announcement only when the
policy is not `Off`. It returns `SilentLiveRegion` for `Off` and
`EmptyMessage` for an empty message. `AccessibilityBridge::announce()` allows
an explicit polite or assertive announcement that is not tied to a node.

## Structural diff

`AccessibilityDiff::between(previous, next, previous_revision,
next_revision)` compares immutable tree snapshots and emits:

- `Added` for ids present only in the next tree;
- `Updated` for changed role, label, description, value, bounds, parent,
  state, or actions;
- `Removed` for ids present only in the previous tree;
- `Reordered` when a node's ordered children change; and
- `FocusChanged` when the focused id changes.

Each `AccessibilityDiffEntry` records the kind, node id, previous node id when
applicable, and the stable changed-field names. The diff does not mutate either
tree.

## Host bridge contract

`AccessibilityHost` is the host-facing seam:

- publish or update a tree at a revision;
- announce a message with polite or assertive priority;
- request focus for a node at the current revision;
- surface a platform node action request to the application; and
- report whether the host is available.

`AccessibilityBridge[H]` owns the current revision and published tree. Each
successful publish increments the revision. Focus and platform-action requests
carry a revision, and the bridge validates it before dispatch.

Host failures are typed as `AccessibilityHostError`:

- `UnsupportedHost` when the host reports that it is unavailable;
- `StaleRevision(current, requested)` when a platform request targets an old
  tree;
- `InvalidNode` when a node is absent;
- the same disabled, unsupported-action, missing-value, not-checkable,
  silent-live-region, and empty-message errors as the portable core; and
- `HostRejected(host, reason)` for an adapter-owned rejection.

`MockAccessibilityHost` is a deterministic in-memory implementation. It records
published revisions and trees, announcements, focus requests, and action
requests. It is test and proof infrastructure only; it is not a platform
accessibility API.

## Desktop host adapters

The desktop adapters live under `moui_sun_renderer/accessibility/<platform>` and
implement `AccessibilityHost` on top of `AccessibilityBridge[H]`. They use only
platform system APIs and SDK headers: AppKit/Foundation/Objective-C on macOS,
the Windows SDK `UIAutomationCore.h`/`UIAutomationCore.dll` COM provider on
Windows, and system AT-SPI2/GLib/D-Bus headers and libraries on Linux. No
vendored SDK, downloaded binary, third-party UI or accessibility wrapper, or
new root `moon.work` member is introduced.

| Platform | Package | Native route | Portable fallback | Status |
| --- | --- | --- | --- | --- |
| macOS | `moui_sun_renderer/accessibility/macos` | Objective-C++ `NSAccessibilityElement`-style shim mapped to the bounded roles, states, bounds, labels/values, children, focus, and press-class actions | `native/sun_macos_accessibility_unavailable.c` reports typed `UnsupportedHost`/unavailable probes off macOS | Historical merged-main CI run `50534867927` observed compile/link and runtime probe available (`code 1`); PR CI run `52658097883` observed a bounded in-process NSAccessibilityElement query and AXPress action round trip on macOS `26.7.3` / AppKit `2685.70.102` (checksum `7673848980333538187`, repeat-stable, posted-only announcement, no inspector or screen reader, no physical-desktop L3); **partial** |
| Windows | `moui_sun_renderer/accessibility/windows` | C++ COM `IRawElementProviderSimple`/`IRawElementProviderFragment`/`IRawElementProviderFragmentRoot` implementation with typed patterns and actions | `native/sun_windows_accessibility_unavailable.c` reports typed unavailable probes off Windows | Historical merged-main CI run `50534867927` observed compile/link and runtime probe available (`code 1`); PR CI run `52679872413` observed a bounded in-process UIA COM provider property, fragment-navigation, Invoke/Toggle/Value pattern, and shared-engine action-queue round trip on Windows Server 2022 Datacenter `10.0.20348` build `20348.6019` (checksum `13073673111437357295`, repeat-stable; host raw provider `null`, OS focus rejected; no UIA client, inspector, screen reader, host HWND, or physical-desktop L3); **partial** |
| Linux | `moui_sun_renderer/accessibility/linux` | System AT-SPI2 D-Bus object adapter through `libatspi`/GLib/D-Bus mapping roles, states, extents, actions, text/value, announcements, and focus | `native/sun_linux_accessibility_unavailable.c` reports typed unavailable probes when the AT-SPI runtime is absent | Historical merged-main CI run `50534867927` observed compile/link and runtime probe unavailable (`code 2`, `atspi_init returned 2`); local 2026-12-30 Xvfb/private-DBus GI GTK3/Atspi query and button-action round trip observed (checksum `8842732024795042871`); no dedicated inspector app, screen-reader certification, or physical-desktop L3; **partial** |
| iOS | `moui_sun_renderer/accessibility/ios` | Objective-C++ `UIAccessibilityElement` subclass mapped to the bounded roles (16 traits), states, bounds, labels/values, children, focus, and press-class actions, linked into the simulator proof app | `native/sun_ios_accessibility_unavailable.c` reports typed `UnsupportedHost`/unavailable probes off the iPhone simulator SDK | Simulator build route checked in (`scripts/accessibility-ios/build-simulator.sh`); deterministic host proof 20/20 for iOS (80/80 across four platforms); PR CI run `52857493344` observed bounded in-process UIKit runtime element query and activation round trip on simulator `iOS 26.2` / Xcode `26.6` / SDK `iphonesimulator 26.5` (repeat digest `fnv1a64:16308198662497086047`, repeat-stable; posted notifications only; no VoiceOver, inspector, screen reader, or physical-device L3); **partial** |
The shared deterministic engine is
`moui_sun_renderer/accessibility/host_engine/native/accessibility_engine.c`. It owns
bounded role/state/action mapping, publish/create/retain/prune snapshots,
announcement priorities, focus requests, and platform-action queues without
requiring a UI session. The MoonBit wrapper exposes the same state to all
four adapter packages (platform code 4 is iOS). The native shims call this
engine for semantic state and mapping while their platform callbacks attempt
the corresponding native route:

- `publish(revision, tree)` validates through `AccessibilityBridge`, updates
  the deterministic node registry, and lets the native shim create/retain
  native nodes, apply role/label/value/bounds/state, and prune removed nodes.
  The seam checks publish revisions, stale-revision rejection, live node
  counts, created/retained/pruned counts, and pruning.
- `announce(message, priority)` and live-region announcements call the native
  route where available. macOS posts an NSAccessibility notification, Windows
  uses the UIA notification event, Linux emits AT-SPI object events, and iOS
  posts a `UIAccessibilityAnnouncementNotification` when a `UIApplication`
  instance exists (priority is preserved in the engine queue only); when a
  native route cannot be used the adapter returns a typed `HostRejected` or
  unavailable error rather than claiming success.
- `focus(revision, node_id)` queues the validated request and attempts native
  focus where the platform bridge is attached. macOS requires an application
  and key window, Windows reports `HostRejected` when no host HWND is
  attached, Linux emits an AT-SPI state/focus event, and iOS requires an
  attached container view and posts a `UIAccessibilityScreenChangedNotification`;
  none of these is a fabricated OS-focus success claim.
- `action(request)` validates the revisioned platform action through the
  bridge and surfaces it into the application callback/queue without mutating
  the portable tree.

No adapter has a portable-fallback pass masquerading as native support. The
fallbacks exist so all four packages compile and run deterministic seams on
Linux, macOS, Windows, and non-iOS hosts; the build scripts emit an explicit
`SKIP:` JSON reason when the required SDK, headers, compiler, or runtime probe
is absent.

## Executable evidence

The focused unit suite is `tests/accessibility`:

```sh
moon test moui_sun_renderer/accessibility --target native
moon test tests/accessibility --target native
```

The deterministic proof command is:

```sh
moon run tests/accessibility_proof --target native -- --out artifacts/accessibility
moon run tests/accessibility_proof --target native -- --out artifacts/accessibility-repeat
cmp artifacts/accessibility/report.json artifacts/accessibility-repeat/report.json
```

The report is a versioned JSON document. Its nine checks exercise:

| Check | Observed result |
| --- | --- |
| `tree-preorder` | `root>title>status>settings>item-c>item-a>item-b>help>reduce-motion>display-name>save` |
| `focus-order` | `root>item-c>item-a>item-b>help>reduce-motion>display-name>save` |
| `focus-next-wrap` | `root` after the last focusable node |
| `focus-previous-wrap` | `root` before the first focusable node |
| `hit-test-deepest` | `item-a` at `(40, 80)` |
| `press-action` | `pressed(save)` |
| `set-value-action` | `value_set(display-name,Ada Lovelace)` |
| `live-region-announcement` | `status:polite:Preferences saved` |
| `diff-kinds` | `added:1,updated:4,removed:1,reordered:2,focus_changed:1` |

The diff between revisions 41 and 42 reports:

- reordered `root` and `settings`;
- updated `status`, `item-a`, `reduce-motion`, and `save`;
- added `help`;
- removed `legacy-help`; and
- focus changed from `save` to `item-a`.

The proof depends only on deterministic in-memory data. It does not require a
GUI session, a host-installed screen reader, network access, or wall-clock
timing. CI runs the same package tests and requires two proof runs to be
byte-identical.

The desktop host seams add a second deterministic proof:

```sh
moon test moui_sun_renderer/accessibility/host_engine \
  moui_sun_renderer/accessibility/macos \
  moui_sun_renderer/accessibility/windows \
  moui_sun_renderer/accessibility/linux \
  moui_sun_renderer/accessibility/ios \
  tests/accessibility_hosts --target native
moon run tests/accessibility_hosts_proof --target native -- \
  --out artifacts/accessibility-hosts
moon run tests/accessibility_hosts_proof --target native -- \
  --out artifacts/accessibility-hosts-repeat
cmp artifacts/accessibility-hosts/report.json \
  artifacts/accessibility-hosts-repeat/report.json
node scripts/accessibility-desktop/validate-report.mjs \
  artifacts/accessibility-hosts/report.json
```

That proof performs 20 checks per platform (80 total: macOS, Windows, Linux,
iOS) through
`AccessibilityBridge`: publish revision increments, stale-revision rejection,
create/retain/prune stats, polite/assertive/live-region announcements, enabled
and disabled focus, press and SetValue action round trips with platform queues,
stale action rejection, unsupported/disabled errors, and idempotent disposal.
Its report is schema-versioned JSON with
`evidenceBoundary: deterministic-host-engine-seam-not-native-runtime-inspector-or-screen-reader`.
The focused MoonBit host suite covers the shared bridge contract and
per-adapter dispose/idempotence paths.

The iOS UIKit seam adds a gated simulator-only runtime proof inside the existing
iOS proof app (`tests/ios_proof/ios_a11y_proof.mbt`, driven by
`scripts/ios/run-simulator-proof.sh`). It publishes a fixed six-node tree and
attaches the proof `UIView` as the accessibility container. After publish, it
reads the container's `accessibilityElements` and queries the six retained
`UIAccessibilityElement` objects through their UIKit properties:
`accessibilityLabel`, `accessibilityTraits`, `accessibilityFrame`,
`accessibilityValue`, `accessibilityContainer`, `accessibilityElements`, and
`accessibilityElementIsFocused`. The proof verifies the root's five children and
the bounded `save`, `status`, `field`, `checkbox`, and `disabled` values and
traits. It invokes the real `save.accessibilityActivate` callback and requires
`YES`, one queued `Press` action for `save` (queue `0 -> 1`), and an unchanged
portable tree (revision `1`, six live nodes, identical FNV-1a64 snapshot hash
`4089891722668871522`). It records two posted announcement notifications and
one posted focus notification, with delivery explicitly unobserved. Disposing
the bridge and detaching the container leaves zero retained runtime objects and
no leaked process.

The proof writes `Documents/ios-a11y.json` with the exact boundary
`ios-simulator-uikit-runtime-query-action-not-voiceover-not-inspector-not-screen-reader-not-physical-device-L3`.
The report carries deterministic UIKit query fields, focus state, activation
result, queue delta, tree revision/hash, notification-posting boundary, cleanup,
and repeat digest `fnv1a64:16308198662497086047`. If the UIKit runtime class or
container is genuinely unavailable, the report is an explicit `skipped` report
with an `SKIP:` reason and the same boundary; any expectation failure after the
simulator is reached, or any missing/malformed/non-pass report, stays `failed`
with a nonzero exit. The standalone build route is:

```sh
bash scripts/accessibility-ios/build-simulator.sh
node scripts/accessibility-ios/validate-report.mjs \
  artifacts/accessibility-ios/ios-build.json --platform ios
```

On non-macOS hosts the build script emits an explicit `SKIP:` JSON report and
exits 0; the Objective-C++ shim compiles and links only on the macOS CI iOS job.

Desktop build routes are checked in as:

```sh
bash scripts/accessibility-desktop/build-linux.sh
bash scripts/accessibility-desktop/build-macos.sh
pwsh -File scripts/accessibility-desktop/build-windows.ps1
node scripts/accessibility-desktop/validate-report.mjs \
  artifacts/accessibility-hosts/<platform>-build.json --platform <platform>
```

`scripts/accessibility-desktop/build.sh` dispatches by host. The Linux script
compiles and links the AT-SPI2 shim against system `atspi-2`, `glib-2.0`, and
`dbus-1` libraries, the macOS script compiles the Objective-C++ shim with
`-framework AppKit -framework Foundation -lobjc` plus the system `libc++`/
`libc++abi` runtime, and the Windows script
compiles the C++ UIA COM shim and the bounded
`windows-uia-roundtrip-probe.exe` runtime harness against the Windows SDK and
links `UIAutomationCore.lib`, `OleAut32.lib`, `Ole32.lib`, `User32.lib`,
`Kernel32.lib`, `Version.lib`, and `Advapi32.lib`. Each script also
compiles and runs `scripts/accessibility-desktop/host_engine_test.c` (209
deterministic checks) and writes build, host-engine, and native runtime-probe
reports under `artifacts/accessibility-hosts/`.

Historical merged-main CI run `50534867927` at commit `f3d0b75` observed compile/link and
runtime-probe reports for all three desktop routes: Linux unavailable (`code 2`,
`atspi_init returned 2`), macOS available (`code 1`), and Windows available
(`code 1`). The pure-C host-engine test reported `183/183` checks, the bridge
seams reported `14/14`, and the deterministic host proof reported `60/60` checks
on each of two byte-identical runs. An earlier local Linux worker observation
recorded GCC compile/link and runtime probe code `1` (AT-SPI accessibility bus
reachable) on that host; both results are availability-probe observations only.
Any missing SDK/header/runtime produces an explicit `SKIP:` reason and is
accepted by the report validator, never a fabricated pass. A compile/link
result or runtime probe availability is not inspector or screen-reader
evidence.

Current checked-in evidence (this branch, verified on Linux): the pure-C
host-engine test reports `209/209` checks for each of macOS, Windows, Linux,
and iOS (the iOS role-trait table, platform actions, and announcement
notification names included), the deterministic host proof reports `80/80`
checks on two byte-identical runs, and `moon check --target native` completes
with 0 errors. The iOS UIKit shim is compiled and linked by the macOS CI iOS
job; local Linux runs emit explicit `SKIP:` reports for both the accessibility
build route and the simulator proof app build. The bounded simulator UIKit
query/action observation is recorded above; no VoiceOver delivery, inspector, or
screen-reader behavior has been observed for iOS.

### macOS NSAccessibility in-process query and action round trip

The macOS build route compiles an Objective-C++ runtime harness
(`scripts/accessibility-desktop/macos_runtime_probe.mm`) against the shared
engine and the retained-element export in the macOS shim. The harness creates
the shared engine with a deterministic three-node tree, publishes revision `1`
through the bridge, and queries the retained `NSAccessibilityElement` objects
directly through their AppKit accessibility attribute methods. The Node runner
(`scripts/accessibility-desktop/macos-runtime-probe.mjs`) executes the compiled
harness twice per invocation, validates each report against
`scripts/accessibility-desktop/macos-runtime-schema.mjs`, and writes a summary
with repeat identity. The strict validator
(`scripts/accessibility-desktop/macos-runtime-validate.mjs`) accepts only a
complete bounded observation or an explicit schema-valid `SKIP`, and always
requires zero inspector/screen-reader/delivery/L3/gate/timing/superiority flags.

The deterministic tree and observed NSAccessibilityElement attributes are:

| Node | Role | AXLabel / description | AXFrame | AXChildren | AXEnabled | AXActions |
| --- | --- | --- | --- | --- | --- | --- |
| `window` | `AXWindow` | `MoUI Sun AX Probe` / empty | `[0, 0, 320, 240]` | `save`, `status` (object identity preserved) | `true` | none |
| `save` | `AXButton` | `Save` / `Save changes` | `[10, 10, 80, 30]` | none | `true` | `AXPress`, `AXFocus` |
| `status` | `AXStaticText` | `Status` / empty | `[10, 50, 180, 24]` | none | `true` | `AXFocus` |

All three elements were retained `NSAccessibilityElement` instances with
`isAccessibilityElement=true`, and the root children returned the exact
retained button and label objects. The probe invoked
`accessibilityPerformAction:@"AXPress"` on the retained button element. The
shared engine action queue changed from `0` to `1` records (delta `1`), and the
single queued record was revision `1`, node `save`, action code `0`, action
name `press`, `hasValue=false`, value `null`. The portable tree stayed
unchanged at revision `1` with `3` nodes before and after.

Optional notification posting used `NSApplication` and a bounded window; the
announcement notification was posted (`announcementPosted=true`) and the focus
notification was not posted (`focusNotificationPosted=false`) because
`NSApplication` had no key window. Delivery was not observed
(`deliveryObserved=false`) under boundary
`notification-posted-only-not-delivered-not-screen-reader-observed`.

Two independent double-run invocations in PR CI run `52658097883` (macOS job
attempt 1 `162959349523`, head
`d71367d6659e34091f59012dcc783a5188f9ec2c`, base
`22c4c3ef486182ad3ecf7b01fcb6294492bc8572`) produced four passed reports with
identical normalized observations and checksum `7673848980333538187`; the
probe step ran from `2026-12-30T01:53:39Z` to `2026-12-30T01:53:40Z`. The
run's artifacts were `macos-runtime-ci` and `macos-runtime-ci-repeat`. Checked-in
evidence is
`tests/accessibility_desktop/evidence/2026-12-30-ci-run1.json` and
`tests/accessibility_desktop/evidence/2026-12-30-ci-run2.json`, which validate
as a repeat-stable pair with:

```sh
node scripts/accessibility-desktop/macos-runtime-validate.mjs \
  tests/accessibility_desktop/evidence/2026-12-30-ci-run1.json \
  --repeat tests/accessibility_desktop/evidence/2026-12-30-ci-run2.json
```

Job attempt 1's accessibility build, seam, probe, and artifact-upload steps all
passed; the job later failed in the unrelated `Run macOS Sun host smokes` drag
step (`exit=143`, timeout, missing recorded frames). This section records only
the passed accessibility steps and artifact evidence; it does not claim the
attempt-1 job or whole CI run was green.

The CI macOS job runs the probe twice (two independent double-run pairs),
validates each pair, requires repeat-identical normalized observations,
checksums, and stable explicit `SKIP` values, and uploads the evidence under
the `moui-sun-macos-accessibility-evidence` artifact. A host without the
macOS/AppKit runtime emits an explicit concrete `SKIP` and never a fabricated
pass; missing classes, publish rejection, missing attributes/actions, an
unqueued action, or tree mutation fail closed with a real `FAILED` report.
This evidence is bounded to in-process AppKit query/action behavior only; it
does not claim an external accessibility inspector, screen-reader
certification or interaction, delivered announcement/focus, OS focus delivery,
physical-desktop L3, mobile bridges, timing, gate pass, or superiority.

### macOS NSAccessibility delivered announcement/focus notification probe

A separate bounded probe route lives under
`scripts/macos-accessibility-events/`. Its Objective-C++ harness
(`macos_accessibility_events_probe.mm`) is compiled and linked by
`build-macos.sh` against the shared pure-C host engine and the checked-in
`moui_sun_renderer/accessibility/macos/native/macos_accessibility.mm` shim,
rather than duplicating the adapter. The harness attempts to establish an
`NSApplication` and a visible key `NSWindow` in the runner's GUI session,
creates the shared host engine for macOS, attaches the shim's exported C ABI,
publishes a bounded revision-1 tree (root, enabled focusable button, and
polite live-region status), and retains the elements. Before the actions, it
registers a public self-process `AXObserver` created with
`AXObserverCreateWithInfoCallback` on the application element and retained
elements, covering `AXAnnouncementRequested` and
`AXFocusedUIElementChanged`; it then performs the live-region announcement
with an exact deterministic message and bounded priority and the revision-1
focus request, pumps `CFRunLoop` within a bounded timeout, and records observer
registration outcomes, callback notification names, exposed message/priority
payload fields, element/application provenance, and callback errors. Missing
GUI session, key window, accessibility trust, or denied observer registration
must produce an explicit `SKIP:` with null event fields; mismatched or
callback-error delivery fails closed.

The adapter announcement priority userInfo values were corrected to
`NSNumber` values of the public constants `NSAccessibilityPriorityHigh`
(`90`) and `NSAccessibilityPriorityMedium` (`50`) instead of legacy floating
values `1.0` and `0.5`; the focused regression
`tests/macos_accessibility_events/adapter-priority.test.mjs` verifies the
checked-in mapping.

The probe's pass boundary is
`macos-hosted-runner-sun-nsaccessibility-adapter-delivered-announcement-focus-notifications-not-voiceover-not-inspector-not-os-focus-not-physical-desktop-L3`.
On the first exact-head run of this PR (CI run `53137350639`, macOS job
`164547108800`, head `4bf772618c51f02566fe9cfae7fa0852a11473ba`, base
`acc9bb467b2064b569204d518ddd2aa26f5c18e0`), artifact
`moui-sun-macos-accessibility-events-evidence` (`18399898755`, 205224 bytes,
GitHub digest `sha256:d731ddc9783570ad01a7ce5063157b5ff0db630b1e89d4953a93a4f1add4f66d`)
recorded build status `passed`: compile and link succeeded for the engine,
checked-in shim, and probe with AppKit, Foundation, ApplicationServices,
CoreGraphics, Objective-C, C++, and C++ ABI libraries. Both probe runs exited
0 with raw probe code `2` and normalized status `skipped` at stage
`window-session`, with the exact reason
`SKIP: NSApplication could not establish a visible key NSWindow (app.keyWindow match=false, window.isKeyWindow=false, window.isVisible=true) in the macOS GUI session/WindowServer context within the bounded activation budget`.
The normalized report and repeat report both carry skip boundary
`macos-nsaccessibility-adapter-delivered-events-not-observed-on-host`, null
observation, null checksum, null failure evidence, and all claim flags false.
The summary recorded repeat stability over identical normalized skip facts with
null checksum and no mismatch. Because execution stopped before adapter and
observer setup, observer registrations, callback errors, delivered event
entries, announcement message/priority payload, and focus element provenance
are all **not observed** and remain null; cleanup records the window as created
and closed, adapter/engine/observer as not created, and retained-element
counts zero.

This route does not convert the skip into a pass, does not weaken observer
scope, and does not accept unrelated system notifications as Sun evidence. It
proves compile/link of the checked-in adapter probe on the hosted macOS runner
only at this head; observer-delivered announcement/focus notifications, the
exact message/priority payload, retained button-element provenance, observer
registration facts, and clean post-delivery cleanup remain unobserved until a
repeat-identical passed pair from the macOS CI job is recorded. It is not
VoiceOver or any other screen-reader delivery/certification, not
Accessibility Inspector/XCTest observation, not OS keyboard focus, not
physical-desktop L3, not accessibility parity, and not timing, gate-pass, or
superiority evidence.

At continuation head `2e8025d7a41c705a4d84ca826498bef33ff72a22` (task
`task_4b0b0faac182`, dispatch `ctx_5017c8f8b0c1`, base
`acc9bb467b2064b569204d518ddd2aa26f5c18e0`), window setup moved from the
off-screen `(-10000, -10000)` Accessory-policy zero-alpha window to a centered
`320x180` frame inside the main/available `NSScreen visibleFrame` with a 40 px
margin, Regular activation policy (`activationPolicyOriginal=prohibited`,
`activationPolicyAfter=regular`), and `alphaValue = 1.0`. Activation explicitly
uses `NSRunningApplication activateWithOptions:(AllWindows |
IgnoringOtherApps)`, `[app activateIgnoringOtherApps:YES]`,
`[window orderFrontRegardless]`, and `[window makeKeyAndOrderFront:nil]`,
followed by a bounded `[app run]` timer/deadline pump with
`pumpMaxMs=10000`, `monitorIntervalMs=150`, `maxAttempts=128`, and
`diagnosticsCap=12`. The pump records `attemptCount`, `elapsedMs`,
`diagnosticsEmitted`, `diagnosticsSuppressed`, `budgetExhausted`,
`activationFailed`, `timerMonitorScheduled`, `deadlineTimerScheduled`,
`appRunExecuted`, and `keyWindowReadyObserved`; readiness is reported only
when `window.isVisible && window.isKeyWindow && app.keyWindow == window` is
observed. A bounded pre-action recheck records
`keyWindowRecheckAttemptCount`, `keyWindowRecheckElapsedMs`,
`keyWindowRecheckBudgetExhausted`, and `keyWindowRecheckReady`. Cleanup is
idempotent, restores the original activation policy, and invalidates the
activation monitor.

In PR CI run `53179760009` (macOS job `164680543081`, head
`2e8025d7a41c705a4d84ca826498bef33ff72a22`), artifact
`moui-sun-macos-accessibility-events-evidence` (`18418270512`, 234656 bytes,
API digest
`sha256:e058d93ebb44c3e12c2b13cb7f70299bffb2cf5bcad7a37658adffc3bc2bd238`)
contained `build/build-status.json` `passed`: compile and link succeeded for
`accessibility_engine.c`, `macos_accessibility.mm`, and the probe with AppKit,
Foundation, ApplicationServices, CoreGraphics, objc, c++, and c++abi. The build
log records the macOS 14 `NSApplicationActivateIgnoringOtherApps` deprecation
warning at probe line 1664 and the duplicate `-lc++` linker warning. Both runs
observed `windowOnScreen=true`, `windowAlphaOne=true`,
`keyWindowReadyObserved=true`, `attemptCount=1`, `elapsedMs=400`/`349`,
`diagnosticsEmitted=1`, `diagnosticsSuppressed=0`,
`diagnosticsCap=12`, `budgetExhausted=false`, `activationFailed=false`,
`timerMonitorScheduled=true`, `deadlineTimerScheduled=true`,
`appRunExecuted=true`, and pre-action recheck
`keyWindowRecheckAttemptCount=1`, `keyWindowRecheckElapsedMs=2`/`4`,
`keyWindowRecheckBudgetExhausted=false`, `keyWindowRecheckReady=true`. The
initial diagnostic recorded `windowVisible=true`, `windowKey=false`,
`keyWindowMatches=false`, `ready=false` at `elapsedMs=153`/`127` before the
pump observed readiness.

Both runs exited 0 with raw probe code `2` and normalized status `skipped` at
stage `delivered-events-unobserved`, with exact reason
`SKIP: In-process self-pid AXObserver callbacks did not observe any delivered
Sun announcement/focus notification within the bounded CFRunLoop pump; posted
notifications were not delivered to the registered observer on this runner`.
The reports carry observed skip boundary
`macos-nsaccessibility-adapter-delivered-events-not-observed-on-host`,
`observation=null`, `checksum=null`, `failureEvidence=null`, and all claims
false. No delivered announcement/focus callback, observer notification name,
callback-error count, announcement message/priority payload, or focus element
provenance was observed. Cleanup records adapter/engine/observer created and
disposed, observer notifications removed, run-loop source removed, observer
released, bridge detach verified, window created and closed, activation policy
restored, activation monitor invalidated, retained elements before/after
dispose `3` and `0`, and retained handles `root`, `button`, and `status` all
not retained. Extracted SHA-256 values are `report.json`
`a236361a15f67fb3cd34b91b001de1143a6bc26cd3911fbbaa3706c7fe3ea916`,
`repeat-report.json`
`2f858b9f9d416b7db7682929209c50787c3b38023a7f5e0d6253daf7e4ca4a50`,
`summary.json`
`d557adccaff644d163f2a08a8136d8aa1cf6aebc4ababf8b30b5a51e55fc56c8`,
`build/build-status.json`
`3c2a359cafed91ecbefe10ca57a887a4301dff0a885b74b1c2996e557cd3a691`,
`build/build.log`
`7e0f946e1012b8abd554c98ac2158841b24124233f1d1163f009070910934879`,
`run-1.log`
`14fbd7910376ae28ea39e22c1b5bbb58aa5f594e8aec57dee7aab80f81e264f5`, and
`run-2.log`
`64d180bbe9761ede0ef8b3d07d069e20682b7480943abb08f335fe5675d14a99`.
The summary records `repeatStable=true`, `repeatChecksum=null`,
`repeatMismatch=null`, and `exitCode=0`; the canonical activation and skip
facts repeat identically while run-local `runId`, `generatedAt`, and elapsed
telemetry differ. The declared pass boundary was not achieved, this remains an
honest environment skip rather than delivery evidence, and `accessibility`
remains `partial`.

A bounded repair continuation at head `f89ad7064af5c6ffa879396715a36e3d860063ab`
(task item 610, base `acc9bb467b2064b569204d518ddd2aa26f5c18e0`) fixes the
concrete registration defect and records delivered observer evidence without
changing notification names, payload expectations, ordering, provenance, or
validator fields. `observerCallback` already rejects null `refcon`; the two
`AXObserverAddNotification` calls now pass the stable
`&callbackContext` pointer rather than `NULL`. `callbackContext` is declared
before observer creation and remains alive through registration, the bounded
`CFRunLoop` pump, validation, and cleanup, so the callback context can be
reached while AppKit delivers notifications. The announcement adapter still
posts on the application element, the focus adapter still posts on the
retained focused button element, and the self observer registers both
notification names on the application element. Source-shape regressions prove
non-null refcon registration, null guard ordering, context lifetime, and
those posting/registration semantics; validator regressions cover the focused
present-empty info dictionary contract. No callback or event record is
fabricated.

PR CI run `53201889242` (attempt 3, `pull_request`, conclusion success) at
head `f89ad7064af5c6ffa879396715a36e3d860063ab` passed all six jobs; macOS Sun
lab job `164765572278` (runner `GitHub Actions 1000006572`) ran
`2027-01-01T22:09:40Z–22:11:14Z`. Steps 8 formatting
`22:09:56Z–22:09:58Z`, 9 core tests `22:09:58Z–22:10:11Z`, 14 macOS
NSAccessibility bridge build `22:10:16Z–22:10:18Z`, 15 build report
`22:10:18Z`, 16 seam tests/proof twice `22:10:18Z–22:10:21Z`, 17 runtime
query/action twice `22:10:21Z–22:10:22Z`, 18 delivered-events build/run twice
`22:10:22Z–22:10:29Z`, and 33 upload `22:11:07Z–22:11:08Z` all succeeded.
Artifact `moui-sun-macos-accessibility-events-evidence` (`18427789265`, 241111
bytes, GitHub digest
`sha256:029f58934c2746b6b94190dc7d489d8db35ab2938dd9b624e9d62babe49fb9bf`)
matched on downloaded ZIP SHA-256 and extracted `report.json`
`4aecd071db2e995d9361af4cf526c518b0e89e43eb83771108ac5b1f20fa5f35`,
`repeat-report.json`
`347a714f6d022ff4c7d9894b17a5c9e21349c377127d07fe08b9dc4854214941`,
`summary.json`
`408bdfd93f4e26c872fd99e5d8dfee1330cc3e4232e48e02ed6a1b932e3f620e`,
`build/build-status.json`
`3c2a359cafed91ecbefe10ca57a887a4301dff0a885b74b1c2996e557cd3a691`,
`run-1.log`
`10cc04f7836184c979eca767bb121d7f5133f4c3445aeb1f60b8cbc3106f301c`,
and `run-2.log`
`ae8c6867df8499430fd9c78c6f903c758b17a8e5b80df73f62590759ddf50760`.

The runtime host was macOS `26.7.3` build `25G342` arm64, AppKit
`com.apple.AppKit` `2685.70.102` (`6.9`), with WindowServer session available
and `AXIsProcessTrusted=true`. Activation telemetry repeated
`activationPolicyOriginal=prohibited`, `activationPolicyAfter=regular`,
`windowOnScreen=true`, `windowAlphaOne=true`, `windowVisible=true`,
`windowKey=true`, `windowKeyMatches=true`, `keyWindowReadyObserved=true`,
`keyWindowRecheckReady=true`, `attemptCount=1`, `elapsedMs=343`/`340`,
`diagnosticsEmitted=1`, `diagnosticsSuppressed=0`,
`budgetExhausted=false`, and `activationFailed=false`. The self observer was
created with `AXObserverCreateWithInfoCallback`, its target pid matched the
process, the observer and application element were created, and the run-loop
source was added before the bounded pump (`pumpMaxMs=6000`, settle `1000`,
`settleCompleted=true`, `timedOut=false`, `overflowed=false`). Both
registrations on the application element succeeded (`kAXErrorSuccess`) for
`AXAnnouncementRequested` and `AXFocusedUIElementChanged`. Both runs passed
with `callbackCount=2`, `callbackErrorCount=0`, and event order announcement
then focus. The announcement payload had a present info dictionary with raw
keys `AXAnnouncementKey` and `AXPriorityKey`, message `Status ready`, priority
`50` as a number (medium), affected element self pid, and observed
`AXUIElementGetPid`/`AXRole` queries reporting `AXApplication`. The focus
payload had a present info dictionary with empty raw keys, no message or
priority (both null), affected element self pid, and observed
`AXUIElementGetPid`, `AXRole`, `AXTitle`, `AXDescription`, and `AXFocused`
queries reporting `AXButton`, `Save`, `Save changes`, and `AXFocused=true`.
Cleanup records adapter/engine/observer created and disposed, notification and
run-loop removal, observer release, bridge detach verified with reason
`macOS bridge handle not attached`, window closed, activation policy restored,
monitor invalidated, retained elements `3` to `0`, and all retained handles
`root`/`button`/`status` false; adapter published revision-1
root/button/status with publish, announce, and focus statuses `0` accepted.

Build status was `passed` with compile+link, the shared engine, checked-in
macOS shim, and probe, linking AppKit, Foundation, ApplicationServices,
CoreGraphics, objc, c++, and c++abi. The build log records the macOS 14
`NSApplicationActivateIgnoringOtherApps` deprecation warning at probe line
1665 and the duplicate `-lc++` linker warning. The build report carries
`deliveredEventsObserved=false` as its build-only boundary and probe status
`not-run-by-build-script`; it is not a runtime observation or runtime SKIP.
Both runtime reports validate as `valid` with status `passed`; neither reports
or logs contain an explicit SKIP. Summary records `runs=2`,
`checksumAlgorithm=sha256`, checksum and repeat checksum
`8f550d4bd90ecde9cd555fd372c83e15ba6c6a9490f359e060cc2266a905b6db`,
`repeatStable=true`, `repeatMismatch=null`, and `exitCode=0`. The bounded pass
boundary was achieved: delivered announcement and focus callbacks were
observed with correct payload/provenance, repeat-identical checksums,
zero-retention cleanup, and validator success, under
`macos-hosted-runner-sun-nsaccessibility-adapter-delivered-announcement-focus-notifications-not-voiceover-not-inspector-not-os-focus-not-physical-desktop-L3`.
This is not VoiceOver or another screen reader, not Accessibility
Inspector/XCTest observation, not OS keyboard focus, not physical-desktop L3,
not accessibility parity, not timing, hardware GPU, quiet-host, ADR 0084 gate
pass, competitor superiority, promotion, or release approval. `accessibility`
remains `partial`.

### Windows UI Automation in-process provider query/invoke round trip

The Windows build route compiles a C++ runtime harness
(`scripts/accessibility-desktop/windows_runtime_probe.cpp`) against the shared
host engine and the retained-provider export header
(`scripts/accessibility-desktop/windows_probe_exports.h`) from the Windows UIA
COM shim. The harness initializes COM in an STA, creates the shared engine with
a deterministic four-node tree (`root` dialog with `button.invoke`,
`node.toggle`, and `node.value` children), publishes revision `1` through the
bridge, obtains real provider objects for the root, button, toggle, and value
nodes, queries provider properties and fragment navigation, asks for typed
patterns, calls pattern actions, observes the shared engine action queue and
portable tree, and checks that host raw-provider and OS focus claims are not
fabricated. The Node runner
(`scripts/accessibility-desktop/windows-uia-runtime-probe.mjs`) executes the
compiled `windows-uia-roundtrip-probe.exe` twice per invocation, validates each
report against `scripts/accessibility-desktop/windows-uia-report-schema.mjs` and
the strict validator, and writes a summary with repeat identity. CI runs the
probe twice (four reports total), requires repeat-identical normalized
observations and checksums, and uploads the evidence under the
`moui-sun-windows-uia-roundtrip-evidence` artifact.

Observed runtime identities were Windows Server 2022 Datacenter
(DisplayVersion `21H2`, version `10.0.20348`, build `20348.6019`, architecture
`x64`), COM initialized `true` in apartment `STA` with `CoInitializeEx` result
`S_OK`, `OleAut32.dll` loadable with file version `6.2.20348.5866` at
`C:\Windows\System32\OLEAUT32.dll`, and `UIAutomationCore.dll` loadable with
file version `7.2.20348.3692`, product version `10.0.20348.3692` at
`C:\Windows\SYSTEM32\UIAutomationCore.dll`.

All `GetPropertyValue` queries and bounding-rectangle queries returned `S_OK`
through the real provider objects:

| Node (engine role) | AutomationId | Name | ControlType | Enabled / focusable | Bounds |
| --- | --- | --- | --- | --- | --- |
| root (`dialog`) | `root` | `MoUI Sun UIA Probe` | `50032` | `true` / `true` | `[0,0,360,140]` |
| button (`button`) | `button.invoke` | `Activate probe` | `50000` | `true` / `true` | `[0,0,360,34]` |
| toggle (`toggle`) | `node.toggle` | `Probe toggle` | `50000` | `true` / `true` | `[0,40,360,28]` |
| value (`text_field`) | `node.value` | `Probe value` | `50004` | `true` / `true` | `[0,72,360,28]` |

`QueryInterface` returned `S_OK` for the root's fragment-root, fragment, and
simple interfaces; `E_NOINTERFACE` for the button's fragment-root interface,
plus `S_OK` for button fragment, simple, and `IInvokeProvider`; `S_OK` for
toggle `IToggleProvider`; and `S_OK` for value `IValueProvider`. Fragment
navigation returned `S_OK` with root first child `button.invoke`, button next
sibling `node.toggle`, toggle next sibling `node.value`, toggle parent `root`,
button/value fragment root `root`, and value next sibling `null` (automationId
`null`).

Pattern availability and typed actions were observed as follows:

| Pattern | Id | Availability | HRESULTs | Observed result |
| --- | --- | --- | --- | --- |
| Invoke | `10000` | available on button, provider returned | `GetPatternProvider S_OK`, `Invoke S_OK` | invoked `true`; action queued |
| Toggle | `10015` | available on toggle, provider returned | `GetPatternProvider S_OK`, `Toggle S_OK`, state queries `S_OK` | toggled `true`; state `Off` -> `Off`; action queued |
| Value | `10002` | available on value, provider returned | `GetPatternProvider S_OK`, `SetValue S_OK`, value queries `S_OK` | `SetValue("updated")` called; value `initial` -> `initial`; action queued |
| Invoke on root | `10000` | unavailable, provider `null` | `GetPatternProvider S_OK` | no provider returned |

The shared engine action queue changed from `0` records before invocation to
`1` after Invoke, `2` after Toggle, and `3` after SetValue, with final delta
`3` and focus-request delta `0`. The queued records were revision `1`, index
`0`, node `button.invoke`, action code `0`, action name `invoke`; revision `1`,
index `1`, node `node.toggle`, action code `2`, action name `toggle`; and
revision `1`, index `2`, node `node.value`, action code `3`, action name
`setValue` with `hasValue=true`, value `updated`. The portable tree stayed
unchanged: revision `1` -> `1`, publish count `1` -> `1`, node count `4` -> `4`,
and before/after node snapshots were identical. The typed pattern calls
therefore produced queued engine actions without mutating the portable tree;
the unchanged Toggle/value state fields are not a claimed OS or tree-state
change.

Host-boundary checks kept attachment absent: root and button
`get_HostRawElementProvider` returned `S_OK` with `null`; the host focus request
returned code `10`, was rejected, and reported the exact reason
`focus request was validated, but this bounded UIA provider has no attached host HWND and does not fabricate OS keyboard focus`.
No focus request was enqueued (`focusRequestsEnqueued=0`, `focusRequestDelta=0`);
`hostHwndAttached=false` and `osFocusDelivered=false`.

Two independent double-run invocations in PR CI run `52679872413` (Windows Sun
lab job `163031105159`, head
`7eac8e903becd112b6bd9556b8578ae094930fc4`, base
`880de9fe0e1360e1be3cc4cc961d453b81406e75`, CI checkout test merge
`36fb4196083725dfd49a34f0f6da6dc61f94b23b`) produced four passed reports with
identical normalized observations and FNV-1a64 checksum
`13073673111437357295`. The probe step ran from `2026-12-30T04:36:23Z` to
`2026-12-30T04:36:24Z`; the Windows job completed `success`, and the full run
completed `success` (iOS job `163031104941` also `success`). The run's
artifacts were `moui-sun-windows-uia-roundtrip-evidence` (`18211775845`) and
`moui-sun-windows-accessibility-evidence` (`18211161988`), the latter carrying
the build report, `18/18` accessibility seam tests, `209/209` host-engine
checks, and `80/80` host-proof checks. Checked-in evidence is
`tests/accessibility_desktop/evidence/2026-12-30-windows-ci-run1.json`,
`tests/accessibility_desktop/evidence/2026-12-30-windows-ci-run2.json`, and
`tests/accessibility_desktop/evidence/2026-12-30-windows-repeat.md`, which
validate as a repeat-stable pair with:

```sh
node scripts/accessibility-desktop/validate-windows-uia-report.mjs \
  tests/accessibility_desktop/evidence/2026-12-30-windows-ci-run1.json \
  --repeat tests/accessibility_desktop/evidence/2026-12-30-windows-ci-run2.json
```

The strict validator accepts only a bounded passed observation, explicit
unavailable `SKIP` with a concrete reason, or fail-closed `FAILED` report; a
missing COM/UIAutomationCore library, publish rejection, missing
property/pattern, unqueued action, tree mutation, or unreported HRESULT emits a
real failure, never a fabricated pass. The bounded Windows report records
`platformAccessibilityRoundtripObserved=true`; `uiaClientObserved=false`,
`screenReaderObserved=false`, `inspectorObserved=false`,
`hostHwndAttached=false`, `osFocusDelivered=false`,
`physicalDesktopL3Observed=false`, `timingClaimed=false`,
`gatePassClaimed=false`, and `superiorityClaimed=false`. Evidence boundary:
`windows-uia-provider-in-process-query-invoke-not-uia-client-not-inspector-not-screen-reader-not-physical-desktop-L3`.
This is bounded in-process COM provider query/invoke evidence only; it does not
claim a separate UIA client, accessibility-inspector app, screen-reader
certification or interaction, host HWND, OS focus delivery, announcement
delivery, physical-desktop L3, timing, gate pass, or superiority.

### Linux AT-SPI2 query and action round trip

The bounded Python GI probe adds live Linux AT-SPI2 evidence. The runner
executes two separate private sessions per invocation, validates each report
against the exact schema and boundary, requires repeat-identical normalized
observations and checksums, scans for leftover runtime processes, and removes
the private runtime directory:

```sh
node --test tests/accessibility_atspi/validate-report.test.mjs \
  tests/accessibility_atspi/atspi-roundtrip-probe.test.mjs
node scripts/accessibility-atspi/atspi-roundtrip-probe.mjs \
  --out artifacts/accessibility-atspi
node scripts/accessibility-atspi/validate-report.mjs \
  artifacts/accessibility-atspi/report.json \
  --repeat artifacts/accessibility-atspi/repeat-report.json
```

Each session runs
`xvfb-run -a -s '-screen 0 640x480x24' dbus-run-session -- python3 scripts/accessibility-atspi/roundtrip.py --result <session-result.json>`
with a unique 0700 private `XDG_RUNTIME_DIR`. `app.py` is a Gtk 3.0 process
with a window titled `MoUI Sun AT-SPI Probe`, a `GtkButton` named
`Activate probe`, and a status `GtkLabel` whose accessible name and text start
at `Probe status: idle`. `client.py` is a separate Atspi 2.0/Gio process that
calls `org.a11y.Bus.GetAddress` on the private session bus, connects to the
private accessibility bus, verifies `org.a11y.atspi.Registry`, discovers the
application/frame, and walks the tree. The client then invokes the button's
`click` action through `Atspi.Action` and re-reads the label.

| Path | Role | Accessible name | States | Bounds | Interfaces / action |
| --- | --- | --- | --- | --- | --- |
| `0` | `frame` | `MoUI Sun AT-SPI Probe` | enabled, sensitive, visible, showing | `[0, 0, 360, 140]` | Accessible, Collection, Component |
| `0/0` | `filler` | empty | enabled, sensitive, visible, showing | `[0, 0, 360, 140]` | Accessible, Collection, Component |
| `0/0/0` | `push button` | `Activate probe` | enabled, sensitive, visible, showing, focusable | `[0, 0, 360, 34]` | Accessible, Action, Collection, Component, Image; action `click` (`Clicks the button`) |
| `0/0/1` | `label` | `Probe status: idle` -> `Probe status: activated` | enabled, sensitive, visible, showing | `[0, 42, 360, 17]` | Accessible, Collection, Component, Hypertext, Text |

`Atspi.Action.do_action(0)` on the button returned `true`, and the post-action
re-read observed both the label's accessible name and Text interface change
from `Probe status: idle` to `Probe status: activated` (`nameChanged=true`,
`textChanged=true`). Button and label states remained unchanged. No AT-SPI
event listener was used (`events=[]`, `eventObservationUsed=false`); the
state/text change was observed by polling the accessible tree. The app and
client were separate processes, the app started first, and cleanup killed the
app/client and private AT-SPI daemons, removed the runtime directory, and left
no private processes.

Two independent bounded runner invocations were executed locally on
2026-12-30 (four private sessions in total; host shared and busy). All four
sessions passed with identical normalized observation fields and the same
FNV-1a64 checksum, `8842732024795042871`. Observed versions were GTK
`3.24.41`, Atspi `2.52.0`, PyGObject `3.48.2`, Python `3.12.3`, Xvfb
`2:21.1.12-1ubuntu1.9` on screen `640x480x24`, and `dbus-run-session`
`1.14.10`. Checked-in evidence is
`tests/accessibility_atspi/evidence/2026-12-30-run1.json`,
`tests/accessibility_atspi/evidence/2026-12-30-run2.json`,
`tests/accessibility_atspi/evidence/2026-12-30-repeat.md`, and the per-run
summaries beside them. The CI Linux job runs the probe twice and validates both
pairs when the packages are available, uploading both evidence directories;
an environment without display, bus, bridge, discovery, or action support
emits explicit `SKIP:` report pairs that are accepted only as skip evidence and
are never promoted to passed evidence.

This observation carries the exact boundary
`xvfb-private-dbus-atspi2-round-trip-not-physical-desktop-not-screen-reader-certification`.
It proves a live AT-SPI2 query and client-initiated action/state change under
private Xvfb and D-Bus only. It is not a dedicated accessibility-inspector app
observation, not screen-reader interaction or certification, not
physical-desktop L3, not a macOS or Windows runtime round trip, and not mobile
bridge, timing, gate-pass, or superiority evidence. `accessibility` remains
**partial**.

## Evidence boundary

The matrix and scorecard record **partial**, not supported. Current evidence
covers the portable core, the deterministic host-engine state/mapping engine,
three checked-in desktop adapter packages and build routes, the iOS UIKit
accessibility seam package and simulator build route, the mock host contract,
reproducible proof reports, bounded runtime availability probes, an in-process
iOS simulator UIKit element query and activation round trip, and a bounded live
Linux AT-SPI2 query/action round trip under Xvfb and a private D-Bus
session (a separate AT-SPI client inspected the live accessible tree and
invoked a button action), plus a bounded in-process macOS NSAccessibilityElement
query and AXPress action round trip in PR CI, plus a bounded in-process Windows
UIA COM provider property, fragment-navigation, Invoke/Toggle/Value pattern,
and shared-engine action-queue round trip in PR CI. The Linux observation
carries the exact boundary
`xvfb-private-dbus-atspi2-round-trip-not-physical-desktop-not-screen-reader-certification`
and the macOS observation carries the exact boundary
`macos-nsaccessibility-in-process-query-action-not-external-inspector-not-screen-reader-not-physical-desktop-L3`;
the Windows observation carries the exact boundary
`windows-uia-provider-in-process-query-invoke-not-uia-client-not-inspector-not-screen-reader-not-physical-desktop-L3`;
the iOS observation carries the exact boundary
`ios-simulator-uikit-runtime-query-action-not-voiceover-not-inspector-not-screen-reader-not-physical-device-L3`.
The standalone macOS delivered-events probe also compiled and linked against
the shared engine and checked-in shim in PR CI run `53137350639`, but both runs
emitted the explicit `window-session` environment SKIP above; no observer
registration, callback event, payload, provenance, callback-error, or delivered
announcement/focus observation exists for that route.

The continuation run `53179760009` at head
`2e8025d7a41c705a4d84ca826498bef33ff72a22` made the visible key-window
precondition observable and reached observer setup, but both runs still emitted
the explicit `delivered-events-unobserved` SKIP with null
observation/checksum/failure fields and no delivered observer callback, payload,
provenance, or callback-error facts; the observed skip boundary remains
`macos-nsaccessibility-adapter-delivered-events-not-observed-on-host` and
`accessibility` remains **partial**.

A later bounded repair continuation at head
`f89ad7064af5c6ffa879396715a36e3d860063ab` (PR CI run `53201889242`, macOS job
`164765572278`, artifact `18427789265`, digest
`sha256:029f58934c2746b6b94190dc7d489d8db35ab2938dd9b624e9d62babe49fb9bf`)
supersedes those unobserved statements for that exact head: both runs passed
at the bounded delivered-announcement/focus boundary with two callbacks in
announcement-then-focus order, exact message/priority and retained-button
payload/provenance, zero callback errors, repeat-identical SHA-256 observation
checksums, validator success, and cleanup retained elements `3` to `0`. This
does not remove the remaining gaps below for VoiceOver/screen-reader delivery,
Accessibility Inspector/XCTest observation, physical-desktop L3, accessibility
parity, timing, hardware GPU, quiet host, ADR 0084 gate pass, competitor
superiority, promotion, or release approval.

None of these observations promotes `accessibility` above **partial**. Current
evidence does not cover:

- a dedicated accessibility-inspector application observation, screen-reader
  certification, or physical-desktop L3;
- a real screen reader run, delivered announcement, OS focus event, or
  screen-reader-initiated action round trip;
- a separate UIA client, accessibility-inspector app, screen-reader
  certification or interaction, host HWND, delivered announcement or OS focus
  event, or physical-desktop L3 observation for Windows UIA, or an
  external-inspector/screen-reader/physical-desktop observation of macOS
  NSAccessibility; the standalone macOS delivered-events probe at head
  `f89ad706` did observe bounded observer-delivered announcement/focus
  callbacks, payload/provenance, and cleanup, but that bounded slice is not
  screen-reader delivery, Accessibility Inspector/XCTest observation, OS
  keyboard focus, or physical-desktop L3;
- VoiceOver delivery or presentation, Accessibility Inspector/XCTest UI
  automation observation, screen-reader interaction/certification, or physical
  iOS/iPad L3 for iOS UIKit (the simulator observation is in-process UIKit
  element query and activation only);
- Android or HarmonyOS mobile accessibility bridges; or
- screen-reader certification of any kind.

Announcement and focus behavior is limited to what the desktop shims compiled
and the deterministic engine seam tested; on macOS the announcement notification
was posted only, the focus notification was not posted without a key window,
and delivery or OS focus was not observed. On Windows the bounded provider had
no attached host HWND, `get_HostRawElementProvider` returned `null`, and OS
focus requests were rejected; announcement delivery was not observed. Do not
promote an accessibility parity platform cell from this evidence. On iOS the
bounded simulator observation posted two announcement notifications and one
focus notification in-process and observed the focused `field` element through
`accessibilityElementIsFocused`, but VoiceOver delivery and screen-reader
interaction remain unobserved. The bridge, container, and registry were
disposed with zero retained runtime objects and no leaked process.
The standalone macOS delivered-events probe reached only the bounded window
session gate on its first hosted-runner CI head and emitted an explicit SKIP
before adapter/observer setup, so its observer-delivered announcement/focus
facts were unobserved at those earlier heads; the later code head
`f89ad7064af5c6ffa879396715a36e3d860063ab` observed delivered announcement and
focus callbacks with the payload/provenance/cleanup facts above, but that
bounded slice does not replace the in-process macOS query/action observation,
does not establish VoiceOver/screen-reader delivery or OS keyboard focus, and
does not remove the no-inspector/no-physical-L3/no-parity gaps.

## Remaining platform routes

The desktop adapter routes are checked in but remain partial; mobile bridges
are future work:

| Platform | Expected bridge | Current status |
| --- | --- | --- |
| macOS | NSAccessibility | Adapter, compile/link, availability probe, and bounded in-process NSAccessibilityElement query/AXPress action round trip observed in PR CI run `52658097883` (macOS `26.7.3`, AppKit `2685.70.102`, checksum `7673848980333538187`, repeat-stable); announcement posted only, focus notification not posted without key window. PR CI run `53137350639` compiled/linked the standalone delivered-events probe and emitted an explicit `window-session` SKIP in both runs because no visible key `NSWindow` was established, with null observer/event fields. Continuation PR CI run `53179760009` at head `2e8025d7a41c705a4d84ca826498bef33ff72a22` reached observer setup after observing key-window readiness, but both runs emitted the explicit `delivered-events-unobserved` SKIP with null observation/checksum. Later bounded repair continuation at head `f89ad7064af5c6ffa879396715a36e3d860063ab` (PR CI run `53201889242`, macOS job `164765572278`, artifact `18427789265`, digest `sha256:029f58934c2746b6b94190dc7d489d8db35ab2938dd9b624e9d62babe49fb9bf`) fixed non-null observer refcon registration and the focus present-empty-dictionary contract: both runs passed under `macos-hosted-runner-sun-nsaccessibility-adapter-delivered-announcement-focus-notifications-not-voiceover-not-inspector-not-os-focus-not-physical-desktop-L3` with announced message/priority and retained-button payload/provenance, `callbackCount=2`, `callbackErrorCount=0`, repeat-identical SHA-256 checksum `8f550d4bd90ecde9cd555fd372c83e15ba6c6a9490f359e060cc2266a905b6db`, and cleanup retained elements `3` to `0`. The no-external-inspector, screen-reader, OS-focus, and physical-desktop-L3 observation gaps remain; accessibility remains partial |
| Windows | UI Automation (UIA) | COM provider, compile/link, availability probe, and bounded in-process UIA provider property, fragment-navigation, Invoke/Toggle/Value pattern, and action-queue round trip observed in PR CI run `52679872413` (Windows Server 2022 Datacenter `10.0.20348` build `20348.6019`, `UIAutomationCore.dll` `7.2.20348.3692`, checksum `13073673111437357295`, repeat-stable); host raw provider `null`, OS focus rejected; no UIA client, inspector, screen reader, host HWND, or physical-desktop L3 observation |
| Linux | AT-SPI2 | D-Bus adapter and compile/link observed in historical merged-main CI; runtime probe unavailable there (`code 2`, `atspi_init returned 2`); local bounded Xvfb/private-DBus GI GTK3/Atspi query and button-action round trip observed 2026-12-30; no dedicated inspector app, screen-reader certification, or physical-desktop L3 |
| iOS | UIKit accessibility | `UIAccessibilityElement` seam checked in with simulator build route and deterministic host proof (20/20 iOS checks, 209/209 engine checks); PR CI run `52857493344` (iOS job `163630514625`, artifact `18285192136`) observed bounded in-process UIKit element query, real `accessibilityActivate`, queue/tree invariance, focused-state query, posted-only notifications, and zero-retention cleanup on simulator `iOS 26.2` / `iPhone 16e` / Xcode `26.6` / SDK `iphonesimulator 26.5` (repeat digest `fnv1a64:16308198662497086047`, repeat-stable); no VoiceOver delivery, inspector, screen reader, or physical-device L3 observation |
| Android | Android accessibility APIs | Not implemented or observed |
| HarmonyOS | ArkUI accessibility | Not implemented or observed |

Before claiming supported accessibility, a platform route needs its real
adapter, a compiled/linked and runtime-observed route, an observed
accessibility-tree inspection, and an observed screen-reader interaction that
covers focus, actions, announcements, and state changes. The Linux AT-SPI2
observation covers live accessible-tree query and a client-initiated
action/state-change round trip only; it does not satisfy the screen-reader or
physical-desktop requirement. Mobile bridges remain future work, and
announcement/focus behavior remains limited to the compiled and
deterministically tested routes. The macOS in-process observation covers an
NSAccessibilityElement attribute query and an AXPress action queue round trip
only; it does not satisfy external-inspector, screen-reader, delivered
announcement/focus, OS focus, or physical-desktop requirements. The standalone
macOS delivered-events probe compiled and linked but exited at the
window-session environment gate before observer setup, so observer-delivered
announcement/focus callbacks, payload, provenance, and callback-error facts
remain unobserved. The iOS
observation covers an in-process simulator `UIAccessibilityElement` property
query, real activation callback, action-queue delta, focused-state query, and
tree invariance only; it does not satisfy VoiceOver delivery, Accessibility
Inspector/XCTest UI automation, screen-reader interaction/certification, or
physical iOS/iPad requirements. The Windows
observation covers an in-process UIA COM provider property/navigation query,
typed Invoke/Toggle/Value calls, and an action-queue round trip only; it does
not satisfy separate UIA-client, inspector, screen-reader, host-HWND, delivered
announcement/focus, OS focus, or physical-desktop requirements.

The continuation at head `2e8025d7a41c705a4d84ca826498bef33ff72a22` made the
visible key-window precondition observable on the hosted macOS runner
(`keyWindowReadyObserved=true`, pre-action `keyWindowRecheckReady=true`) and
reached observer setup, where adapter, engine, and observer cleanup completed
with retained elements `3`→`0`. Both runs still exited 0 at the
`delivered-events-unobserved` environment SKIP with null
observation/checksum/failure fields, so no delivered announcement/focus
callback, payload, provenance, observer registration fact, or callback-error
fact is observed. `accessibility` remains `partial`, and no external-inspector,
screen-reader, OS-focus, physical-desktop L3, parity, timing, gate-pass, or
superiority claim follows.
