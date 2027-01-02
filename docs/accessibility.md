# Sun accessibility core

Sun accessibility is currently **partial**. The repository contains a portable
semantic-tree core, action and announcement policy, an immutable structural
diff, and a revisioned host-bridge contract. On top of that core it carries
checked-in desktop adapters for macOS NSAccessibility, Windows UI Automation
(UIA), and Linux AT-SPI2, the iOS UIKit simulator seam, and a source-only
HarmonyOS ArkUI adapter package, backed by one shared pure-C host engine. Each
adapter has a native shim or source-only adapter, a portable unavailable
fallback, typed availability probes, and deterministic host tests. The
HarmonyOS package is source-only evidence: `moui_sun_renderer/accessibility/harmonyos`
bridges the shared engine's 16 canonical roles and Press/Focus/Scroll actions
through a deterministic host seam; its OHOS ArkUI adapter compile route and
runtime remain unobserved. Historical merged-main CI run `50534867927` at commit
`f3d0b75` observed the host-engine checks, bridge seams, deterministic proofs,
and bounded runtime availability probes. An iOS UIKit accessibility seam
(`moui_sun_renderer/accessibility/ios`) now bridges the same shared engine to
`UIAccessibilityElement` in the simulator proof app and carries a bounded
in-process UIKit runtime query/action observation. An Android accessibility
seam (`moui_sun_renderer/accessibility/android`) now provides shared-engine
wrappers, a portable unavailable fallback, an Android NDK shim, and a real
in-process `AccessibilityNodeProvider`/`AccessibilityNodeInfo` route wired into
the proof APK. PR #151 CI run `53003354331` attempt 1 was the first hosted run
that built and launched the provider-bearing proof APK, but it failed closed
on lifecycle-relaunch render/provider evidence. PR #151 CI run `53020865371`
at the relaunch-corrected head `176ca87f230b4daa1b0b2e795e5a2e6f8bc3c320`
completed all six jobs green at 2026-12-31T19:16:25Z, with Android job
`164173490972` passing all 30 steps; however, the managed emulator proof timed
out before boot (`sys.boot_completed=1` not reached within 900s after 901s),
so `device-proof.json` and `accessibility-proof.json` are both honest
`status: skipped` reports, accessibility has `passes: 0`,
`rawReportCount: 0`, `runtimeObserved: false`, `repeatIdentity: null`, and
`observation: null`, and device presentation/checksum/readback/text fields are
null. Later PR #151 CI run `53223094436` observed the bounded Android
node-provider runtime pass (`passes: 2`, byte-identical raw reports, repeat
digest `fnv1a64:10227736361887306560`), which supersedes earlier
runtime-unobserved statements for that route only. On 2027-01-01, a bounded
local Linux AT-SPI2 query, button-action, and live delivered-event observation
was recorded under Xvfb and a private D-Bus session
with a Python GI GTK3 probe app and a separate Atspi client process. The
observation carries the exact boundary
`xvfb-private-dbus-atspi2-round-trip-and-event-delivery-not-physical-desktop-not-screen-reader-certification`
and FNV-1a64 checksum `8419143321331506454` with repeat identity. It records
three delivered probe-label events (`accessible-name` property change and Text
delete/insert) matching the idle-to-activated name/text change, but no
focus/state event; it is not screen-reader, delivered-announcement, OS-focus,
dedicated-inspector, or physical-desktop L3 evidence. An earlier 2026-12-30
query/action-only observation remains checked in under the legacy boundary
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
element provider remained `null` and OS focus requests were rejected for that
in-process path. On 2026-12-31, fresh PR CI run `53021181019` at head
`c01b5cae4dfdadcac3aece1efed0be34f0c549e5` also observed a bounded Windows UIA
separate-client loopback: a host process created a hidden top-level `WS_POPUP`
HWND and supplied the retained provider root through `WM_GETOBJECT` and
`UiaReturnRawElementProvider`, while a distinct client executable obtained that
provider with `IUIAutomation::ElementFromHandle`, read properties and the
four-node `ControlViewWalker` tree, requested typed Invoke/Toggle/Value
patterns, and performed bounded actions. The host observed the shared-engine
action queue `0->3`, focus-request delta `0`, unchanged portable tree, and
complete cleanup. That observation carries the exact boundary
`windows-uia-attached-host-hwnd-separate-uia-client-process-query-invoke-not-inspector-not-screen-reader-not-physical-desktop-L3`
and FNV-1a64 checksum `1167786735211930401` with repeat identity across two
independent sessions of two runs each. It remains hosted Windows loopback only,
without an inspector app, screen reader, OS focus delivery, or physical-desktop
L3 observation. None of these bounded observations promotes `accessibility`
above **partial**; no dedicated accessibility-inspector app, screen-reader
certification, or physical-desktop L3 observation exists. Those gaps are listed
at the end of this document.

PR #151 CI run `53223094436` attempt 1 (base
`acc9bb467b2064b569204d518ddd2aa26f5c18e0`, head
`0bf4e1ad4ac2c8adf28aa605f7337a57589b9f63`, pull_request, created
2027-01-02T00:29:28Z, completed `failure` at 00:45:04Z) recorded newer bounded
delivery-path evidence. The overall run failed only because macOS job
`164818225460` timed out in an unrelated drag-smoke step; Linux, Windows, iOS,
HarmonyOS, and Android jobs succeeded. Android job `164818225282` succeeded
00:29:31Z-00:45:03Z with all 31 steps success, including step 19 APK build
00:35:30Z-00:35:38Z and step 21 managed emulator proof 00:35:38Z-00:44:53Z.
The software-TCG emulator booted in 432s (`sysBootCompleted=1`);
`device-proof.json` passed with baseline/presented/expected/pixelCopy
checksums all `2412021406753178770` and 96x64 readback, and
`accessibility-proof.json` passed with `passes: 2`, `rawReportCount: 2`,
byte-identical 5924-byte raw reports (`rawReportSha256:7ecd02340059f9738edecf7663e87890d8f38dbed727983b467ccac0f33be8ed`),
`repeatDigest: fnv1a64:10227736361887306560`, `repeatIdentity: true`,
`runtimeObserved: true`, and non-null observation. The provider evidence keeps
the exact boundary
`android-emulator-accessibility-node-provider-in-process-query-action-not-talkback-not-accessibility-service-not-inspector-not-physical-device-L3`.
The separate delivered-events probe emitted an honest `status: skipped` report
(sha256 `2acf6de57681c8e733852933359f5dedee02ce7d7b262da2c96c959740565a83`)
under `android-emulator-accessibility-service-delivered-events-not-observed-on-host`
at `skippedStage: service-enable-verification`: after 5 bounded enable checks
`enabledServices` was null, `accessibilityEnabled` was 0, `settingsVerified`
was 0, and `dumpsysObserved` was 0, while `AccessibilitySecurityPolicy` logged
`Skipping accessibility service com.moui.sun.proof/.SunAccessibilityEventsService: disallowed by AppOps`.
Event facts, event checksum, observation, observation checksum, raw report
counts/hashes, repeat digest, and repeat identity are null, `runtimeObserved: false`, and cleanup restored settings/accessibility, removed the service from
dumpsys, and force-stopped the app. No AppOps or permission policy was bypassed
and no callbacks were fabricated; delivered announcement/focus events remain
unobserved and accessibility remains `partial`.

On 2027-01-01, a bounded local Linux observation attached Sun's checked-in
`moui_sun_renderer/accessibility/linux` native adapter to the shared pure-C
host engine under `xvfb-run` and a private `dbus-run-session`, with a separate
listener subscribed before the Sun probe actions. It observed delivered
`org.a11y.atspi.Event.Object` `StateChanged` and `Announcement` events with the
exact adapter sender/path/payload contract described below. The observation
carries the exact boundary
`xvfb-private-dbus-sun-linux-atspi-native-adapter-delivered-focus-state-and-announcement-events-not-screen-reader-not-inspector-not-physical-desktop-L3`.
It is not OS keyboard focus, screen-reader announcement delivery or
screen-reader certification, Accessibility Inspector/XCTest observation,
physical-desktop L3, or accessibility parity.

In PR CI run `53141347713` (head `329f4503df231e621c77041ceaa758c46259f4f4`,
base `acc9bb467b2064b569204d518ddd2aa26f5c18e0`), the Windows job `164559586000`
(`12:54:39Z`-`13:00:08Z`; delivered-events build/run step 14
`12:57:39Z`-`12:57:59Z`, upload step 15 `12:57:59Z`-`12:58:01Z`) observed
bounded separate-client UIA delivered notification and focus-state events. A
distinct `windows-uia-delivered-events-client.exe` attached through
`IUIAutomation::ElementFromHandle` (`S_OK`) to a hidden host HWND created by
`windows-uia-delivered-events-host.exe`; both processes had distinct PIDs and
executables. The host attached the bounded provider root, observed
`WM_GETOBJECT` with provider return key `0x0000000000010000` (decimal `65536`),
waited for the client's `REGISTERED` marker before actions, and the client
registered `AddNotificationEventHandler` (`IUIAutomation5`, `S_OK`, subtree),
`AddFocusChangedEventHandler` (`S_OK`, global), and
`AddPropertyChangedEventHandler` (`S_OK`, subtree). The separate client received
event `20035` via `IUIAutomationNotificationEventHandler::HandleNotificationEvent`
with sender automationId `root`, sender name `MoUI Sun bounded UIA event host`,
kind `2` (`ActionCompleted`), processing `2` (`All`), display string
`MoUI Sun polite live-region announcement: Saved`, activity id
`moui.sun.accessibility.Announcement`, and callback HR `S_OK`; it also received
event `20004` via
`IUIAutomationPropertyChangedEventHandler::HandlePropertyChangedEvent` for
sender `focus-target` / `Focus target`, property `30008` (`HasKeyboardFocus`),
boolean new value `true`, and callback HR `S_OK`. The global focus-changed
handler received zero Sun callbacks; one unrelated global event `20005` from
`Text Area` was retained as a typed diagnostic and excluded from Sun delivery
counts. `HasKeyboardFocus` provider state moved false-to-true with
`AutoSetFocus` set false and no explicit `SetFocus` call; no OS keyboard focus
is claimed. Both delivered channels arrived in both internal runs and both
independent double-run probe invocations (four observed runs), with
notification/focus-changed/focus-state callback counts `1/0/1` and no callback
or cleanup errors. The build/regression report passed, runner/validator Node
tests passed `18/18`, both normalized reports repeated identically at `8909`
bytes with SHA-256
`46efc3c969396491fe6cdec8a82c35d9f4c2011e6e35b1e82fb5d1a70d89f098`, and
artifact `moui-sun-windows-accessibility-events-evidence` (`18402202000`,
`973478` bytes, API/download SHA-256
`3cdeb719763d5e91d9bab055f822842ad369ecf4e5450d4b94fd8c6a9482fcb9`) matched
its API size and digest. The pass boundary is
`windows-hosted-runner-sun-uia-adapter-delivered-notification-focus-events-not-screen-reader-not-inspector-not-physical-desktop-L3`;
the skip boundary is
`windows-uia-adapter-delivered-events-not-observed-on-host`. This is
provider-raised automation notification and focus-state property delivery to a
separate UIA client on a hidden host HWND only, not OS keyboard focus,
screen-reader delivery or certification, inspector observation,
physical-desktop L3, window presentation, hardware GPU, accessibility parity,
or accessibility promotion.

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

The HarmonyOS package is checked in with a deterministic host-engine seam,
portable unavailable fallback, and source-only OHOS compile/SKIP route, but no
ArkUI runtime, TalkBack/screen-reader delivery, accessibility-tree inspection,
physical-device L3, or HarmonyOS parity evidence is observed.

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

## Platform host adapters

The platform adapters live under `moui_sun_renderer/accessibility/<platform>`
and implement `AccessibilityHost` on top of `AccessibilityBridge[H]`. They use
only platform system APIs and SDK headers: AppKit/Foundation/Objective-C on
macOS, the Windows SDK `UIAutomationCore.h`/`UIAutomationCore.dll` COM provider
on Windows, system AT-SPI2/GLib/D-Bus headers and libraries on Linux, and UIKit
on iOS. The HarmonyOS adapter targets OHOS NDK/NAPI/ArkUI accessibility headers
for API 18. It is source-only: the OHOS build route compiles it when that
toolchain is supplied, but an OHOS compile/link has not been observed; its
portable fallback and deterministic host seam compile everywhere. No vendored
SDK, downloaded binary, third-party UI or accessibility wrapper, or new root
`moon.work` member is introduced.

| Platform | Package | Native route | Portable fallback | Status |
| --- | --- | --- | --- | --- |
| macOS | `moui_sun_renderer/accessibility/macos` | Objective-C++ `NSAccessibilityElement`-style shim mapped to the bounded roles, states, bounds, labels/values, children, focus, and press-class actions | `native/sun_macos_accessibility_unavailable.c` reports typed `UnsupportedHost`/unavailable probes off macOS | Historical merged-main CI run `50534867927` observed compile/link and runtime probe available (`code 1`); PR CI run `52658097883` observed a bounded in-process NSAccessibilityElement query and AXPress action round trip on macOS `26.7.3` / AppKit `2685.70.102` (checksum `7673848980333538187`, repeat-stable, posted-only announcement, no inspector or screen reader, no physical-desktop L3); **partial** |
| Windows | `moui_sun_renderer/accessibility/windows` | C++ COM `IRawElementProviderSimple`/`IRawElementProviderFragment`/`IRawElementProviderFragmentRoot` implementation with typed patterns and actions | `native/sun_windows_accessibility_unavailable.c` reports typed unavailable probes off Windows | Historical merged-main CI run `50534867927` observed compile/link and runtime probe available (`code 1`); PR CI run `52679872413` observed a bounded in-process UIA COM provider property, fragment-navigation, Invoke/Toggle/Value pattern, and shared-engine action-queue round trip on Windows Server 2022 Datacenter `10.0.20348` build `20348.6019` (checksum `13073673111437357295`, repeat-stable; host raw provider `null`, OS focus rejected); fresh PR CI run `53021181019` observed a bounded attached-host-HWND, separate-client UIA loopback on the same Windows runtime (checksum `1167786735211930401`, repeat-stable across two sessions x two runs; distinct server/client executables and PIDs, real host HWND, client auto-focus disabled before `ElementFromHandle`, complete cleanup); PR CI run `53141347713` observed separate-client delivered notification event `20035` (`MoUI Sun polite live-region announcement: Saved`, activity `moui.sun.accessibility.Announcement`, kind `2` ActionCompleted, processing `2` All) and focus-state property event `20004` (`focus-target`/`Focus target`, `HasKeyboardFocus` boolean `true`) on a hidden host HWND, repeat-identical normalized SHA-256 `46efc3c969396491fe6cdec8a82c35d9f4c2011e6e35b1e82fb5d1a70d89f098`, boundary `windows-hosted-runner-sun-uia-adapter-delivered-notification-focus-events-not-screen-reader-not-inspector-not-physical-desktop-L3`; no OS keyboard focus, window presentation, inspector, screen reader, OS focus delivery, physical-desktop L3, timing, gate-pass, or superiority observation; **partial** |
| Linux | `moui_sun_renderer/accessibility/linux` | System AT-SPI2 D-Bus object adapter through `libatspi`/GLib/D-Bus mapping roles, states, extents, actions, text/value, announcements, and focus | `native/sun_linux_accessibility_unavailable.c` reports typed unavailable probes when the AT-SPI runtime is absent | Historical merged-main CI run `50534867927` observed compile/link and runtime probe unavailable (`code 2`, `atspi_init returned 2`); local 2027-01-01 Xvfb/private-DBus GI GTK3/Atspi query, button-action, and live delivered-event observation with a separate client (checksum `8419143321331506454`) delivered probe-label `accessible-name` and Text delete/insert events matching `idle` -> `activated`, with no focus/state event; legacy 2026-12-30 query/action-only evidence has checksum `8842732024795042871`; a 2027-01-01 Xvfb/private-DBus separate-listener observation of the Sun native adapter delivered focus/state and announcement object events (canonical repeat checksum `dd4d2c56adca8d4a`), without OS keyboard focus or screen-reader delivery; no delivered screen-reader announcement, dedicated inspector app, screen-reader certification, or physical-desktop L3; **partial** |
| iOS | `moui_sun_renderer/accessibility/ios` | Objective-C++ `UIAccessibilityElement` subclass mapped to the bounded roles (16 traits), states, bounds, labels/values, children, focus, and press-class actions, linked into the simulator proof app | `native/sun_ios_accessibility_unavailable.c` reports typed `UnsupportedHost`/unavailable probes off the iPhone simulator SDK | Simulator build route checked in (`scripts/accessibility-ios/build-simulator.sh`); deterministic host proof 20/20 for iOS (120/120 across six platforms); PR CI run `52857493344` observed bounded in-process UIKit runtime element query and activation round trip on simulator `iOS 26.2` / Xcode `26.6` / SDK `iphonesimulator 26.5` (repeat digest `fnv1a64:16308198662497086047`, repeat-stable; posted notifications only; no VoiceOver, inspector, screen reader, or physical-device L3); **partial** |
| Android | `moui_sun_renderer/accessibility/android` | Android NDK C/JNI shim backing a real `AccessibilityNodeProvider` subclass attached through `View.AccessibilityDelegate`, returning real `AccessibilityNodeInfo` objects mapped from the shared engine snapshot | `native/sun_android_accessibility_unavailable.c` reports typed unavailable probes when the NDK/JNI provider shim is not linked into the MoonBit package build | NDK proof-library route checked in (`scripts/android/build.sh`); Java provider compiled into the proof APK and observed in-process through two sequential fresh-View passes with process-wide guards against duplication; PR CI run `53020865371` Android job `164173490972` passed all 30 steps including APK build step 19, but managed emulator step 21 timed out before boot after 901s, so `device-proof.json` and `accessibility-proof.json` are honest `status: skipped` reports with accessibility `passes: 0`, `runtimeObserved: false`, `repeatIdentity: null`, and `observation: null`; no runtime checksum or presentation is recorded; no TalkBack, AccessibilityService, inspector, screen-reader, or physical-device L3 claim; **runtime unobserved / partial** |
Fresh Android update from transport-corrected PR #151 CI run `53223094436`
(head `0bf4e1ad4ac2c8adf28aa605f7337a57589b9f63`, Android job `164818225282`)
supersedes the earlier runtime-unobserved statement for the node-provider
route only: the managed emulator proof passed with `passes: 2`, byte-identical
raw reports (sha256 `7ecd02340059f9738edecf7663e87890d8f38dbed727983b467ccac0f33be8ed`),
`repeatDigest: fnv1a64:10227736361887306560`, `repeatIdentity: true`, and
`runtimeObserved: true`. The separate harness `AccessibilityService` delivered
events probe emitted honest `status: skipped` at `service-enable-verification`
with null event/observation facts because `AccessibilitySecurityPolicy` logged
the service as disallowed by AppOps; no TalkBack, delivered announcement/focus,
inspector, screen-reader, or physical-device L3 evidence exists and **partial**
remains unchanged.
| HarmonyOS | `moui_sun_renderer/accessibility/harmonyos` | Source-only OHOS/ArkUI accessibility adapter compiled by the OHOS route when NDK/NAPI/ArkUI headers are supplied (API 18; OHOS compile/link unobserved): 16 canonical role tokens, Press/Focus/Scroll provider actions only, publish rollback, posted/queued-only announcements, attempted-only focus, and source-only cleanup reports | `native/sun_harmonyos_accessibility_unavailable.c` compiles on every host and returns typed unavailable results; the deterministic seam runs the shared engine without fabricating an ArkUI provider | `scripts/harmonyos/build-accessibility.sh` emits `source-compiled`/`source-linked` only with an OHOS NDK or an explicit `SKIP:` with `runtimeObserved=false` when absent; deterministic host proof 20/20 for HarmonyOS (120/120 across six platforms), package tests 11/11, shared host suite 7/7; no OHOS compile/link, ArkUI runtime, TalkBack/screen-reader delivery, accessibility-tree inspection, physical-device L3, or HarmonyOS parity observed; **partial** |
The shared deterministic engine is
`moui_sun_renderer/accessibility/host_engine/native/accessibility_engine.c`. It owns
bounded role/state/action mapping, publish/create/retain/prune snapshots,
announcement priorities, focus requests, and platform-action queues without
requiring a UI session. The MoonBit wrapper exposes the same state to all
six adapter packages (platform codes: macOS 1, Windows 2, Linux 3, iOS 4,
Android 5, and HarmonyOS 6). Android maps only canonical actions that real
Android action codes can carry: Press to Click (`16`), Focus to
AccessibilityFocus (`64`), and SetValue to SetText (`2097152`); other engine
actions fail closed. Platform code 6 maps the 16 canonical roles to HarmonyOS
component-type tokens and admits only Press (`CLICK`), Focus
(`GAIN_ACCESSIBILITY_FOCUS`), and Scroll (`SCROLL_FORWARD`) as provider
actions; Toggle, SetValue, Increment, Decrement, ShowMenu, and Dismiss fail
closed with typed engine/adapter rejections. Real ArkUI component-name and
callback acceptance remains unverified until an OHOS build and runtime proof
exist. The native shims call this engine for semantic state and mapping while
their platform callbacks attempt the corresponding native route:


- `publish(revision, tree)` validates through `AccessibilityBridge`, updates
  the deterministic node registry, and lets the native shim create/retain
  native nodes, apply role/label/value/bounds/state, and prune removed nodes.
  The seam checks publish revisions, stale-revision rejection, live node
  counts, created/retained/pruned counts, and pruning.
- `announce(message, priority)` and live-region announcements call the native
  route where available. macOS posts an NSAccessibility notification, Windows
  uses the UIA notification event, Linux emits AT-SPI object events, iOS
  posts a `UIAccessibilityAnnouncementNotification` when a `UIApplication`
  instance exists, and the HarmonyOS adapter posts/queues an asynchronous ArkUI
  announcement attempt only (priority is preserved in the engine queue only);
  when a native route cannot be used the adapter returns a typed `HostRejected`
  or unavailable error rather than claiming success.
- `focus(revision, node_id)` queues the validated request and attempts native
  focus where the platform bridge is attached. macOS requires an application
  and key window, Windows reports `HostRejected` when no host HWND is
  attached, Linux emits an AT-SPI state/focus event, and iOS requires an
  attached container view and posts a `UIAccessibilityScreenChangedNotification`;
  HarmonyOS attempts an asynchronous ArkUI focus event only and records the
  typed attempt; none of these is a fabricated OS-focus success claim.
- `action(request)` validates the revisioned platform action through the
  bridge and surfaces it into the application callback/queue without mutating
  the portable tree. Android maps only canonical actions that real Android
  action codes can carry: Press to Click (`16`), Focus to AccessibilityFocus
  (`64`), and SetValue to SetText (`2097152`). Other engine actions fail closed
  through typed rejection or provider false rather than fabricating an Android
  success. HarmonyOS rejects unsupported provider actions before queueing;
  only Press, Focus, and Scroll provider actions are admitted, and rejected
  actions leave the portable tree unchanged.

No adapter has a portable-fallback pass masquerading as native support. The
fallbacks exist so all six packages compile and run deterministic seams on
non-matching hosts; Android's portable fallback reports a typed unavailable
provider seam while the real NDK provider shim is linked only into the Android
proof library, and the HarmonyOS fallback reports typed unavailable results
while its deterministic seam uses the shared engine without fabricating an
ArkUI provider. The build scripts emit an explicit `SKIP:` JSON reason when the
required SDK, headers, compiler, or runtime probe is absent.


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

The platform host seams add a second deterministic proof:

```sh
moon test moui_sun_renderer/accessibility/host_engine \
  moui_sun_renderer/accessibility/macos \
  moui_sun_renderer/accessibility/windows \
  moui_sun_renderer/accessibility/linux \
  moui_sun_renderer/accessibility/ios \
  moui_sun_renderer/accessibility/android \
  moui_sun_renderer/accessibility/harmonyos \

  tests/accessibility_hosts --target native
moon run tests/accessibility_hosts_proof --target native -- \
  --out artifacts/accessibility-hosts
moon run tests/accessibility_hosts_proof --target native -- \
  --out artifacts/accessibility-hosts-repeat
cmp artifacts/accessibility-hosts/report.json \
  artifacts/accessibility-hosts-repeat/report.json
node scripts/accessibility-desktop/validate-report.mjs \
  artifacts/accessibility-hosts/report.json
bash scripts/harmonyos/check-accessibility-shim.sh
bash scripts/harmonyos/build-accessibility.sh
node scripts/harmonyos/validate-accessibility-build.mjs \
  artifacts/harmonyos/accessibility-build.json
```

That proof performs 20 checks per platform (120 total: macOS, Windows, Linux,
iOS, Android, HarmonyOS) through

`AccessibilityBridge`: publish revision increments, stale-revision rejection,
create/retain/prune stats, polite/assertive/live-region announcements, enabled
and disabled focus, press action round trips with platform queues, SetValue
action round trips on the desktop/iOS seams, a HarmonyOS typed unsupported
SetValue rejection, stale action rejection, unsupported/disabled errors, and
idempotent disposal.
Its report is schema-versioned JSON with
`evidenceBoundary: deterministic-host-engine-seam-not-native-runtime-inspector-or-screen-reader`.
The report also carries the HarmonyOS source-only boundary
`harmonyos-portable-host-engine-seam-not-runtime-arkui-not-physical-device-L3`.
The HarmonyOS package tests report 11/11, covering probe/disposal, portable
fallback, publish acceptance and stale-revision rejection, typed attachment
rejection, direct engine publish and action-queue rollback invariants,
posted/queued-only announcements, attempted-only focus, supported/unsupported
actions, invalid revision/node/action rejection, all 16 canonical role mappings,
and deterministic disposal clearing bridge/shared-engine handles, published
state, and queues. Native ArkUI provider/container cleanup reports are
source-only and not runtime-observed; the shared MoonBit host suite reports 7/7
checks covering the bridge contract and per-adapter dispose/idempotence paths,
including HarmonyOS provider-action limits.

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

An Android provider seam mirrors the iOS pattern inside
`moui_sun_renderer/accessibility/android`: `host.mbt` wraps shared-engine
functions, `native/sun_android_accessibility_unavailable.c` keeps the package
linkable on non-Android hosts with typed unavailable fields, and
`native/android_accessibility.c` is compiled by `scripts/android/build.sh`
for both ABIs. The proof APK also compiles
`scripts/android/harness/SunAccessibilityNodeProvider.java`, a real Android
`AccessibilityNodeProvider` subclass attached to a `View` through a real
`View.AccessibilityDelegate`. Its `createAccessibilityNodeInfo` returns real
`AccessibilityNodeInfo` objects for `root`, `save`, `status`, `field`,
`checkbox`, and `disabled`, mapping engine labels to content descriptions,
values to text, class names, parent/screen bounds, enabled/visible/focused/
selected/checked/checkable/clickable/scrollable state, ordered children,
and only advertised Click/AccessibilityFocus/SetText actions. Android API 35
`AccessibilityNodeInfo` has no busy-state getter or setter, so the shared
engine's busy state is reported as unsupported (`busyStateSupported: false`,
`busyState: null`) rather than fabricated in provider evidence. Supported
`performAction` calls route back into the shared engine action queue; disabled
nodes, stale revisions, missing SetText values, and unsupported codes fail
closed. Announcement and focus calls attempt real View operations and record
attempts with delivery explicitly unclaimed. Cleanup detaches the view and
releases the provider/node state, requiring zero retained runtime objects and
no leaked process.

The proof runs two sequential in-process passes on distinct fresh attached
invisible Views and emits `MOUI_ANDROID_A11Y_RAW_1`,
`MOUI_ANDROID_A11Y_RAW_2`, and `MOUI_ANDROID_A11Y_PROOF`. Process-wide static
guards prevent Activity recreation from duplicating any tag. The render proof
keeps its separate exactly-one `MOUI_ANDROID_PROOF` line regardless of this
observation. `scripts/android/write-accessibility-proof.mjs` requires
byte-identical raw reports, a matching repeat digest and raw SHA-256, an
unchanged portable tree, real provider fields, supported action routing,
posted-only announcements/focus attempts, and clean disposal; its runner
accepts only a validator-clean passed report or an explicit honest
emulator/provider-unavailable `SKIP`, never a fabricated pass.

The observation carries the exact boundary
`android-emulator-accessibility-node-provider-in-process-query-action-not-talkback-not-accessibility-service-not-inspector-not-physical-device-L3`.
PR #151 CI run `53003354331` attempt 1 (base
`acc9bb467b2064b569204d518ddd2aa26f5c18e0`, head
`8640e62aa6c2465bf5ee1b27de197c948d56e787`, Android job `164114818145`,
failed 2026-12-31T17:09:53Z) booted software TCG in 509s, observed
PackageManager ready after 6s, accepted the stability gate after 17s, installed
after `DELETE_FAILED_INTERNAL_ERROR` then incremental `Success` (126553ms), and
launched Activity COLD (16343ms). Its render proof failed with
`surfacePresentationStatus=4`, presented/PixelCopy checksums `0` (expected
`2412021406753178770`), 0x0 readback (expected 96x64), and `textStatus=0`; both
provider passes returned status `1`, generic setup/engine failure text,
`repeatIdentity=false`, `runtimeObserved=false`, and null observation.
Artifacts `moui-sun-android-device-proof` `18345699071` (sha256
`8b16b49d32ff3732d6c15944e24895f15be88f9640d640a7a1a3bd10a5671538`) and
`moui-sun-android-proof` `18346312315` (sha256
`162db0679476380feb520c0a6393a4b1cb5fb496d342c15935e81cce8bf122aa`) record
that failed run. The failure followed a boot-time configuration-change
relaunch of `DeviceProofActivity` that destroyed its first Surface/views while
process-wide guards kept proof work on them. The checked-in correction declares
the bounded 18-flag `android:configChanges` set, resets per-Activity surface
state, fails closed on a destroyed/recreated/detached Surface or detached View
while preserving the primary failure stage, and reports concrete provider
stage plus raw-report diagnostics. PR #151 CI run `53020865371` attempt 1
(base `acc9bb467b2064b569204d518ddd2aa26f5c18e0`, head
`176ca87f230b4daa1b0b2e795e5a2e6f8bc3c320`, pull_request, created
2026-12-31T18:55:30Z, completed success 19:16:25Z) passed all six jobs; Android
job `164173490972` succeeded 18:55:33Z-19:16:24Z with all 30 steps success,
including step 19 APK build 19:00:59Z-19:01:12Z and step 21 managed emulator
proof 19:01:12Z-19:16:16Z. That emulator run was an honest boot-timeout SKIP,
not a runtime pass: `sys.boot_completed=1` was not reached within 900s
(`bootStatus: timeout`, `bootDurationSeconds: 901`, `sysBootCompleted: null`,
`accelerationMode: tcg-software`, package/activity/checksum/readback/
presentation/text fields null). Accessibility report `1380` bytes (sha256
`fb9d190a0d2272fd394bc0a69fb29954825b8efa50ff597eda66299df3012ab9`) records
`status: skipped`, `passes: 0`, `rawReportCount: 0`, `runtimeObserved: false`,
`repeatIdentity: null`, `observation: null`, and the
`android-emulator-accessibility-node-provider-in-process-query-action-not-talkback-not-accessibility-service-not-inspector-not-physical-device-L3`
boundary; `device-proof.json` is `1642` bytes (sha256
`78e45757db0e309c0d54c4217d9e2c9dbd48df00611bd7794c49b4458021c9ef`) with
status `skipped` under the software-TCG boundary. Artifact
`moui-sun-android-device-proof` `18353661830` (383820 bytes, sha256
`396346378bc4348421210f136c572d9c73662472c0398c75f825437acc57c689`, created
19:16:20Z) captures these SKIP reports; companion `moui-sun-android-proof`
`18353766703` (2514922 bytes, sha256
`bb4f7054f97bfe3d7c7a4c319356ba25c294235b09b4304e408a0014a75e833b`, created
19:16:18Z) records build/JVM/APK/GLES passes only, not emulator presentation or
accessibility runtime. No Android runtime pass, checksum, presentation, repeat
identity, or promotion is claimed. The route does not claim TalkBack,
AccessibilityService binding, Accessibility Inspector/XCTest UI automation,
screen-reader delivery, physical-device L3, or full mobile accessibility
parity.

Fresh transport-corrected PR #151 CI run `53223094436` attempt 1 at head
`0bf4e1ad4ac2c8adf28aa605f7337a57589b9f63` exercised bounded base64-chunk raw
report transport end to end. The Android job `164818225282` (success
00:29:31Z-00:45:03Z, all 31 steps) booted the software-TCG emulator in 432s
(`sysBootCompleted=1`) and passed the render and provider proofs. The 24
`MOUI_A11Y_XPORT_V1` frames reassembled to the intact 5924-byte raw provider
report: both raw reports are byte-identical and parse cleanly (sha256
`7ecd02340059f9738edecf7663e87890d8f38dbed727983b467ccac0f33be8ed`), and the
filtered log is 17850 bytes (sha256
`949addad8fd3f47e1553333942b27b987f3ebec5a6274369a01a1461c61e77d8`).
`accessibility-proof.json` is 20708 bytes (sha256
`8db4792fb81566fa44fc9939dd5d7bb0c69c2293fe9872e9cf2ad3ce8f9d4b08`) with
`status: passed`, `passes: 2`, `rawReportCount: 2`,
`rawReportsByteIdentical: true`, `repeatDigest: fnv1a64:10227736361887306560`, `repeatIdentity: true`, `runtimeObserved: true`,
non-null observation, and the unchanged provider boundary. `device-proof.json`
is 1678 bytes (sha256
`e2bb00fa31a952d1237835307d9813f9df617d319b256e081022c7d9ce2358f1`) with
status `passed`, boot 432s, `sysBootCompleted: "1"`, and checksums
`2412021406753178770`. The separate delivered-events report is 2613 bytes
(sha256 `2acf6de57681c8e733852933359f5dedee02ce7d7b262da2c96c959740565a83`)
with honest `status: skipped` under
`android-emulator-accessibility-service-delivered-events-not-observed-on-host`
and `skippedStage: service-enable-verification`: 5 bounded enable checks left
`enabledServices` null, `accessibilityEnabled` 0, `settingsVerified` 0, and
`dumpsysObserved` 0 while the full log records `AccessibilitySecurityPolicy: Skipping accessibility service com.moui.sun.proof/.SunAccessibilityEventsService: disallowed by AppOps`; event facts, checksum, observation, raw reports, repeat
digest, and repeat identity are null and `runtimeObserved: false`. Cleanup
restored settings/accessibility, removed the service from dumpsys, and
force-stopped the app. No AppOps bypass, fabricated callbacks, or delivery
claim exists; accessibility remains `partial`.

The HarmonyOS source-only build route compiles the OHOS ArkUI adapter plus the
portable C translation unit against the OHOS NDK sysroot, NAPI, and ArkUI
accessibility headers when available. It links a shared library only when a
real MoonBit OHOS archive is supplied. Its report status is `source-compiled`,
`source-linked`, or `skipped`, never `passed`, and always records
`runtimeObserved: false`. When `OHOS_NDK_HOME` or the headers are absent it
writes an exact `SKIP:` reason. The source-only adapter and its syntax stubs are
checked by `scripts/harmonyos/check-accessibility-shim.sh`, and the build
validator tests report Node coverage. None of this is ArkUI runtime, TalkBack,
physical-device L3, or HarmonyOS parity evidence.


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
`libc++abi` runtime, and the Windows script compiles the C++ UIA COM shim, the
bounded `windows-uia-roundtrip-probe.exe` runtime harness, and the bounded
`windows-uia-separate-host.exe` and `windows-uia-separate-client.exe` loopback
executables against the Windows SDK. It links the provider/probe path against
`UIAutomationCore.lib`, `OleAut32.lib`, `Ole32.lib`, `User32.lib`,
`Kernel32.lib`, `Version.lib`, and `Advapi32.lib`, and links the separate
client against `UIAutomationCore.lib`, `OleAut32.lib`, `Ole32.lib`,
`User32.lib`, and `Kernel32.lib`. Each script also
compiles and runs `scripts/accessibility-desktop/host_engine_test.c` (243
deterministic checks, including Android role and action mappings) and writes
build, host-engine, and native runtime-probe reports under
`artifacts/accessibility-hosts/`.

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
host-engine test reports `243/243` checks for each of macOS, Windows, Linux,
iOS, and Android (the iOS role-trait and Android role/action/announcement
mappings included), the HarmonyOS package reports `11/11` tests,
`tests/accessibility_hosts` reports `7/7`, the deterministic host proof reports
`120/120` checks (six platforms × 20) on two byte-identical runs, and
`moon check --target native` completes with 0 errors. The HarmonyOS source-only
OHOS build route locally emits an explicit `SKIP:` report with
`runtimeObserved=false` because `OHOS_NDK_HOME` is absent; the validator accepts
only `source-compiled`/`source-linked` or an explicit SKIP and never a `passed`
status. The HarmonyOS role and action tables are covered by the package's
engine-mapping test; the source-only ArkUI adapter's syntax is checked over
declaration stubs and is not an OHOS build. The iOS UIKit shim is compiled and
linked by the macOS CI iOS job; local Linux runs emit explicit `SKIP:` reports
for both the accessibility build route and the simulator proof app build. The
Android package, portable fallback, NDK provider shim, Java provider, and strict
accessibility report validator are checked in; local hosts without the Android
SDK/NDK emit the typed portable fallback seam. Android NDK compile/link and the
in-process provider observation require hosted CI; the bounded PR #151
node-provider runtime pass is recorded above, while delivered AccessibilityService
events remain unobserved. The bounded simulator UIKit query/action observation
is recorded above; no VoiceOver delivery, inspector, or screen-reader behavior
has been observed for iOS. No ArkUI runtime, TalkBack or screen-reader delivery,
accessibility-tree inspection, physical-device L3, or HarmonyOS parity has been
observed for HarmonyOS.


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

### macOS NSAccessibility delivered announcement and focus events

The standalone macOS delivered-events probe is checked in under
`scripts/macos-accessibility-events/`. Its Objective-C++ harness attaches the
shared pure-C engine and checked-in macOS NSAccessibility shim, creates a
visible key window on the hosted runner, registers an `AXObserver` for
`AXAnnouncementRequested` and `AXFocusedUIElementChanged`, and compares two
normalized runs. PR #178 first-head CI run `53137350639` compiled and linked
the probe but emitted both runs as an explicit `window-session` SKIP; the
activation continuation at head
`2e8025d7a41c705a4d84ca826498bef33ff72a22` and CI run `53179760009` reached
observer setup and achieved the key-window readiness evidence, but both runs
still emitted `delivered-events-unobserved` with null observer/event facts.
Those early heads remain historical unobserved slices.

The bounded repair continuation at head
`f89ad7064af5c6ffa879396715a36e3d860063ab` (base
`acc9bb467b2064b569204d518ddd2aa26f5c18e0`) fixed the observer callback
refcon by passing the stable callback-context pointer instead of `NULL`, and
required the focus payload to be present but empty. PR CI run `53201889242`
attempt 3 passed all six jobs; macOS job `164765572278` ran from
`2027-01-01T22:09:40Z` to `22:11:14Z`, with delivered-events build/run twice
and upload steps succeeding. Artifact
`moui-sun-macos-accessibility-events-evidence` ID `18427789265` is `241111`
bytes with digest
`sha256:029f58934c2746b6b94190dc7d489d8db35ab2938dd9b624e9d62babe49fb9bf`.

Both runs passed on macOS `26.7.3` build `25G342` arm64, AppKit
`com.apple.AppKit 2685.70.102 (6.9)`, WindowServer available, and
`AXIsProcessTrusted=true`. Activation policy changed from `prohibited` to
`regular`; the window was visible and key, `keyWindowReadyObserved` and the
pre-action `keyWindowRecheckReady` were true. Observer registrations for
`AXAnnouncementRequested` and `AXFocusedUIElementChanged` both succeeded on
the application element. `callbackCount=2` and `callbackErrorCount=0`, with
announcement delivered before focus. The announcement payload had message
`Status ready`, priority `50` medium, raw keys `AXAnnouncementKey` and
`AXPriorityKey`, and self-pid AXApplication provenance. The focus payload had
a present empty dictionary with no message or priority, and retained self-pid
AXButton provenance `Save` / `Save changes` / `AXFocused=true`. Cleanup
removed notifications and the run-loop source, released the observer, verified
bridge detach, restored the activation policy, invalidated the monitor, and
released retained elements from `3` to `0`. Summary observation and repeat
checksum is SHA-256
`8f550d4bd90ecde9cd555fd372c83e15ba6c6a9490f359e060cc2266a905b6db`,
`repeatStable=true`, `repeatMismatch=null`, and `exitCode=0`; both reports
validated as passed without an explicit SKIP. The bounded pass boundary is
`macos-hosted-runner-sun-nsaccessibility-adapter-delivered-announcement-focus-notifications-not-voiceover-not-inspector-not-os-focus-not-physical-desktop-L3`.

This proves only hosted-runner Sun adapter delivery of the bounded
announcement/focus payloads, repeat identity, cleanup, and validator success.
`accessibility` remains **partial**; it does not claim VoiceOver or
screen-reader delivery/certification, Accessibility Inspector or XCTest
observation, OS keyboard focus, physical-desktop L3, accessibility parity,
timing, hardware GPU, quiet host, ADR 0084 gate pass, competitor superiority,
promotion, or release approval.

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
This in-process observation does not claim a separate UIA client,
accessibility-inspector app, screen-reader certification or interaction, host
HWND, OS focus delivery, announcement delivery, physical-desktop L3, timing,
gate pass, or superiority; the separate delivered-events probe records its own
bounded hidden-HWND client observation below.

### Windows UI Automation attached-host-HWND separate-client query/invoke round trip

The bounded separate-client route compiles two executables:
`scripts/accessibility-desktop/windows-uia-separate-host.cpp` as
`windows-uia-separate-host.exe` and
`scripts/accessibility-desktop/windows-uia-separate-client.cpp` as
`windows-uia-separate-client.exe`. The Node runner
`scripts/accessibility-desktop/windows-separate-client-runtime-probe.mjs`
executes the host twice per invocation, validates each raw report against
`scripts/accessibility-desktop/windows-uia-separate-client-report-schema.mjs`
and `scripts/accessibility-desktop/validate-windows-uia-separate-client-report.mjs`,
and requires repeat-identical normalized observations and equal checksums. CI
uses two independent sessions of two runs each and uploads the
`moui-sun-windows-uia-separate-client-evidence` artifact. The legacy in-process
probe, report kind, strict validator, FNV-1a64 checksum
`13073673111437357295`, and `moui-sun-windows-uia-roundtrip-evidence` artifact
remain intact.

The host creates a bounded hidden top-level `WS_POPUP` HWND at `(0,0)` with size
`360x140`, answers `WM_GETOBJECT(UiaRootObjectId)` with
`UiaReturnRawElementProvider` returning the nonzero connection-key result
`0x0000000000010000`, and retains the provider root wrapper for that HWND.
The root's host raw element provider query returned `S_OK` with a non-null
provider; the child queries returned `S_OK` with `null`. The top-level hosted
root's `GetRuntimeId` returned `S_OK` and a null `SAFEARRAY`; `SetFocus` was not
called.

The client is a distinct executable OS process with its own PID reported by
both sides. It initializes COM in an STA (`CoInitializeEx` `S_OK`), creates
`CLSID_CUIAutomation8`, queries `IUIAutomation2`, reads `AutoSetFocus` before
policy (`S_OK`, `true`), disables auto-focus (`S_OK`), verifies the after-policy
value (`S_OK`, `false`), and only then obtains the provider element through
`IUIAutomation::ElementFromHandle` (`S_OK`). It does not call retained provider
pointers, reuse the server process, or explicitly invoke `SetFocus`.

Client property queries all returned `S_OK` through the attached host-HWND
provider element:

| Node (engine role) | AutomationId | Name | ControlType | Enabled / focusable | Bounds |
| --- | --- | --- | --- | --- | --- |
| root (`dialog`) | `root` | `MoUI Sun UIA Probe` | `50032` | `true` / `true` | `[0,0,360,140]` |
| button (`button`) | `button.invoke` | `Activate probe` | `50000` | `true` / `true` | `[0,0,360,34]` |
| toggle (`toggle`) | `node.toggle` | `Probe toggle` | `50000` | `true` / `true` | `[0,40,360,28]` |
| value (`text_field`) | `node.value` | `Probe value` | `50004` | `true` / `true` | `[0,72,360,28]` |

The client `ControlViewWalker` queried the four-node tree (`S_OK` on every
step): root first child `button.invoke`, button next sibling `node.toggle`,
toggle next sibling `node.value`, toggle parent `root`, and value next sibling
`null`. `GetCurrentPatternAs` returned typed Invoke (`10000`), Toggle (`10015`),
and Value (`10002`) patterns with `S_OK`; requesting the unavailable root Invoke
pattern returned `S_OK` with no pattern. The client's `Invoke`, `Toggle`, and
`SetValue("updated")` calls returned `S_OK`, queuing revision `1` actions
`button.invoke/invoke`, `node.toggle/toggle`, and
`node.value/setValue(updated)`. The host observed the shared-engine action
queue delta `0->3`, focus-request delta `0`, and an unchanged portable tree
(revision `1->1`, publish count `1->1`, node count `4->4`, identical
before/after snapshots). Toggle remained `Off` and the value remained
`initial`; those unchanged provider states are not claimed as tree or OS state
changes.

Cleanup fails closed: any incomplete cleanup is `failed`, never `skipped`.
On the passed path the host clears the retained wrapper, calls
`UiaDisconnectProvider` before `DestroyWindow` (`S_OK`), waits for external
provider-manager references with `providerReleaseWaitTimedOut=false`,
`totalRefCountBeforeOwnerRelease=1`, and `externalReferencesRemaining=0`, then
destroys the HWND and observes `WM_DESTROY` detach
(`wmDestroyDetachResultHex=0x0000000000000000`). It also records the unregistered
window class, exited client, cleaned IPC file, released wrappers, disposed
bridge and engine, and uninitialized COM.

The passed report records `providerInProcess=true` truthfully for the server's
retained provider, `separateUiaClientProcess=true`,
`clientDistinctProcess=true`, `hostHwndAttached=true`, `uiaClientObserved=true`,
`screenReaderObserved=false`, `inspectorObserved=false`,
`osFocusDelivered=false`, `physicalDesktopL3Observed=false`,
`timingClaimed=false`, `gatePassClaimed=false`, and
`superiorityClaimed=false`. Its exact boundary is
`windows-uia-attached-host-hwnd-separate-uia-client-process-query-invoke-not-inspector-not-screen-reader-not-physical-desktop-L3`.
This is a bounded hosted Windows loopback between a host HWND provider and a
separate UIA client process; it is not an accessibility-inspector app, screen
reader, voice/announcement delivery, OS focus delivery, physical-desktop L3,
timing, gate pass, competitor parity, or superiority evidence.

Fresh PR CI run `53021181019` at head
`c01b5cae4dfdadcac3aece1efed0be34f0c549e5` (base
`acc9bb467b2064b569204d518ddd2aa26f5c18e0`) ran the Windows Sun lab job
`164174573318` to `success`; step 14 ran `2026-12-31T19:00:54Z` to
`19:00:55Z` and step 15 ran `19:00:55Z` to `19:00:57Z`. Artifact
`moui-sun-windows-uia-separate-client-evidence` (`18353585198`) is `36482`
bytes with SHA-256
`6cbfaf4b252373e61de17fe91a023fa4f20214e99b58e3958458da6bfa239f97`.
Across the two sessions and their two runs, the distinct server/client PIDs were
`1764/5080`, `7960/772`, `4928/6292`, and `3408/2616`; host HWND values were
`786484`, `852020`, `917556`, and `983092`. Ephemeral PIDs, HWND values, and
the provider-return connection key are excluded from the normalized
observation checksum but recorded in the environment. All four normalized
observations were identical with FNV-1a64 checksum `1167786735211930401`,
`repeatStable=true`, `observationsIdentical=true`, and `checksumsEqual=true`.

### Linux AT-SPI2 query, action, and live delivered-event observation

The bounded Python GI probe adds live Linux AT-SPI2 evidence. The runner
executes two separate private sessions per invocation, validates each report
against the exact schema and boundary, requires repeat-identical normalized
observations and checksums, scans for leftover runtime processes, and removes
the private runtime directory. Each session registers a live Atspi event
listener before invoking the action and requires delivered bus events that
causally match the observed label change:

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
`click` action through `Atspi.Action` and re-reads the label. Before action,
it creates an `Atspi.EventListener` and registers
`object:property-change:accessible-name`, `object:state-changed`, and
`object:text-changed`, then pumps the GLib main context for post-action
settlement. Passed evidence gates on delivered listener events rather than
polling inference.

| Path | Role | Accessible name | States | Bounds | Interfaces / action |
| --- | --- | --- | --- | --- | --- |
| `0` | `frame` | `MoUI Sun AT-SPI Probe` | enabled, sensitive, visible, showing | `[0, 0, 360, 140]` | Accessible, Collection, Component |
| `0/0` | `filler` | empty | enabled, sensitive, visible, showing | `[0, 0, 360, 140]` | Accessible, Collection, Component |
| `0/0/0` | `push button` | `Activate probe` | enabled, sensitive, visible, showing, focusable | `[0, 0, 360, 34]` | Accessible, Action, Collection, Component, Image; action `click` (`Clicks the button`) |
| `0/0/1` | `label` | `Probe status: idle` -> `Probe status: activated` | enabled, sensitive, visible, showing | `[0, 42, 360, 17]` | Accessible, Collection, Component, Hypertext, Text |

`Atspi.Action.do_action(0)` on the button returned `true`, and the post-action
re-read observed both the label's accessible name and Text interface change
from `Probe status: idle` to `Probe status: activated` (`nameChanged=true`,
`textChanged=true`). Button and label states remained unchanged. The registered
listener received three normalized probe-label events in deterministic order:
`object:property-change:accessible-name` with value/name/text `Probe status:
activated`, `object:text-changed:delete` at offset `0` length `18` with value
`Probe status: idle`, and `object:text-changed:insert` at offset `0` length
`23` with value `Probe status: activated`. All three source path `0/0/1`, role
`label`, accessible root `0`; `rawEventCount=3`, `scopedEventCount=3`,
`unrelatedEventCount=0`, `callbackErrorCount=0`, and
`pollingInferenceUsed=false`. Two delivered events satisfy the causal gate
(`accessible-name` and `text-changed:insert`), while the delete event records
the observed pre-action text. No `object:state-changed` or focus event was
delivered. The app and client were separate processes, the app started first,
and cleanup killed the app/client and private AT-SPI daemons, removed the
runtime directory, and left no private processes.

Two independent bounded runner invocations were executed locally on
2027-01-01 (four private sessions in total; host shared and busy). All four
sessions passed with identical normalized observation fields and the same
FNV-1a64 checksum, `8419143321331506454`. Observed versions were GTK
`3.24.41`, Atspi `2.52.0`, PyGObject `3.48.2`, Python `3.12.3`, Xvfb
`2:21.1.12-1ubuntu1.9` on screen `640x480x24`, and `dbus-run-session`
`1.14.10`. Checked-in evidence is
`tests/accessibility_atspi/evidence/2026-12-30-run1.json`,
`tests/accessibility_atspi/evidence/2026-12-30-run2.json`,
`tests/accessibility_atspi/evidence/2026-12-30-repeat.md`, and the per-run
summaries beside them for the legacy query/action-only observation. The new
delivered-event evidence is
`tests/accessibility_atspi/evidence/2027-01-01-run1.json`,
`tests/accessibility_atspi/evidence/2027-01-01-run2.json`,
`tests/accessibility_atspi/evidence/2027-01-01-repeat.md`, and the per-run
summaries beside them. The CI Linux job runs the probe twice and validates both
pairs when the packages are available, uploading both evidence directories;
an environment without display, bus, bridge, discovery, or action support
emits explicit `SKIP:` report pairs that are accepted only as skip evidence and
are never promoted to passed evidence. If query/action succeeds but no
qualifying live event is delivered, the client fails closed with an explicit
`SKIP:` at stage `event-delivery`, preserves the legacy round-trip observation
under the legacy boundary, and records zero event-delivery claims.

This observation carries the exact boundary
`xvfb-private-dbus-atspi2-round-trip-and-event-delivery-not-physical-desktop-not-screen-reader-certification`.
It proves a live AT-SPI2 query, client-initiated action/state change, and
delivered accessibility events to a separate client under private Xvfb and
D-Bus only. It is not a dedicated accessibility-inspector app observation, not
screen-reader interaction or certification, not a delivered screen-reader
announcement, not OS focus delivery, not physical-desktop L3, not a macOS or
Windows runtime round trip, and not mobile bridge, timing, gate-pass, or
superiority evidence. `accessibility` remains **partial**.

### Linux native adapter focus/state and announcement event delivery

On 2027-01-01, the bounded local Linux runner attached Sun's checked-in Linux
adapter through `LinuxAccessibilityHost::new()` in the new
`tests/linux_atspi_native_events` executable to the shared pure-C host engine.
Under `xvfb-run` and a private `dbus-run-session`, a minimal GTK3 helper
activated the AT-SPI accessibility bus, the runner obtained the private
accessibility bus address, and a separate Python listener subscribed before
the Sun probe actions began. The probe built a three-node tree (root, enabled
focusable `native-focus-button`, and polite live-region `native-status`),
published revision 1, requested focus, announced
`Sun native announcement ready`, verified its postconditions, disposed
cleanly, and exited zero. The helper, listener, and probe were separate
processes; the listener reported `subscribed=true` and
`readyBeforeProbeStart=true`.

```sh
node --test tests/linux_atspi_native_events_runner/*.test.mjs
node scripts/linux-atspi-native-events/linux-native-events-probe.mjs \
  --out artifacts/linux-atspi-native-events
node scripts/linux-atspi-native-events/validate-report.mjs \
  --report artifacts/linux-atspi-native-events/report.json \
  --repeat artifacts/linux-atspi-native-events/repeat-report.json \
  --summary artifacts/linux-atspi-native-events/summary.json
```

The runner executes two private sessions per invocation and validates both
reports, their canonical normalized facts, the summary, cleanup, and runtime
removal. The focused Node runner/validator tests passed `11/11`.
Observed versions were GTK `3.24.41`, Atspi `2.52.0`, PyGObject `3.48.2`,
Python `3.12.3`, Xvfb `2:21.1.12-1ubuntu1.9` on screen `640x480x24`, and
`dbus-run-session` `1.14.10`.

The canonical probe lines were:

```text
NATIVE_PROBE availability=native-ready senderClass=unique-dbus-bus-name
NATIVE_PATH node=root path=/org/a11y/atspi/accessible/moui/7deb83379609c65f
NATIVE_PATH node=native-focus-button path=/org/a11y/atspi/accessible/moui/2f46ec8fbd3e27d8
NATIVE_PATH node=native-status path=/org/a11y/atspi/accessible/moui/63407abb871381a1
NATIVE_PUBLISH revision=1 nodes=3 result=ok
NATIVE_FOCUS revision=1 node=native-focus-button result=ok
NATIVE_ANNOUNCE revision=1 node=native-status priority=polite message=Sun native announcement ready result=ok
NATIVE_POST published_revision=1 live_nodes=3 publish_count=1 focus_requests=1 announcements=1 queued_actions=0 retained=0
NATIVE_DISPOSE disposed=true retained=0 reason=disposed
NATIVE_PROBE_DONE
```

The separate listener observed these delivered events:

| Event | Unique sender | Object path | Interface / member / signature | Payload |
| --- | --- | --- | --- | --- |
| Focused state | `:1.3` (`unique-dbus-bus-name`, matching the probe-reported sender) | `/org/a11y/atspi/accessible/moui/2f46ec8fbd3e27d8` (focus button) | `org.a11y.atspi.Event.Object` / `StateChanged` / `(siiva{sv})` | Detail `focused`, detail1 `1`, detail2 `0`; value variant `u` `1124079872`; properties `state` variant `u` `1124079872`, which includes the focused state |
| Polite announcement | `:1.3` (`unique-dbus-bus-name`, matching the probe-reported sender) | `/org/a11y/atspi/accessible/moui/63407abb871381a1` (status) | `org.a11y.atspi.Event.Object` / `Announcement` / `(siiva{sv})` | Detail `Sun native announcement ready`, detail1 `1`, detail2 `0`; value variant `s` with the exact message; properties `live` variant `u` `1` (polite) |

The listener recorded five raw signals: the two required delivered Sun events
and three unrelated events. `callbackErrors=[]` and
`unexpectedSunEvents=[]`; the unrelated events were two
`org.freedesktop.DBus` `NameOwnerChanged` signals at
`/org/freedesktop/DBus`, and one `org.a11y.atspi.Registry`
`EventListenerDeregistered` signal from `:1.1` at
`/org/a11y/atspi/registry`. They were recorded as unrelated provenance, not
accepted as Sun evidence. Cleanup killed the helper/listener processes,
reported `cleanupComplete=true`, removed the private runtime directory, and
left `sessionLeftoverPids=[]` and `leftoverPidsAfterExit=[]`.

The two sessions repeated their canonical normalized facts identically
(`repeatIdentity=true`, canonical FNV-1a64 checksum
`dd4d2c56adca8d4a`). Raw report checksums were
`8d1a449cb7837b58` for the first session and
`56d1371c08ccd4e4` for the repeat because timestamps and environment metadata
differed. The probe reported `disposed=true`, `retained=0`; postconditions
were `published_revision=1`, `live_nodes=3`, `publish_count=1`,
`focus_requests=1`, `announcements=1`, `queued_actions=0`, and `retained=0`.

This observation carries the exact boundary
`xvfb-private-dbus-sun-linux-atspi-native-adapter-delivered-focus-state-and-announcement-events-not-screen-reader-not-inspector-not-physical-desktop-L3`.
It proves only that a separate process on the private accessibility bus
received Sun adapter focus/state and announcement object events with those
payloads. It is not OS keyboard focus, a screen-reader announcement
delivery, screen-reader certification, Accessibility Inspector/XCTest
observation, physical-desktop L3, accessibility parity, or permission to
promote `accessibility` from **partial**. It is not timing, gate-pass,
superiority, release-approval, mobile-bridge, or a quiet-host claim.

## Evidence boundary

The matrix and scorecard record **partial**, not supported. Current evidence
covers the portable core, the deterministic host-engine state/mapping engine,
three checked-in desktop adapter packages and build routes, the iOS UIKit
accessibility seam package and simulator build route, the Android accessibility
seam package with portable fallback, NDK shim, Java `AccessibilityNodeProvider`
route, report validator, and bounded node-provider runtime pass in PR #151 run
`53223094436`, the source-only HarmonyOS ArkUI accessibility adapter package,
its portable fallback and deterministic host seam, and the source-only OHOS
compile/SKIP route, the
mock host contract, reproducible proof reports, bounded runtime availability
probes, an in-process iOS simulator UIKit element query and activation round
trip, and a bounded live Linux AT-SPI2 query/action round trip with live
delivered event observation under Xvfb and a private D-Bus session (a separate
AT-SPI client inspected the live accessible tree, registered a listener,
invoked a button action, and received delivered probe-label events matching
the idle-to-activated change), plus a bounded in-process macOS NSAccessibilityElement
query and AXPress action round trip in PR CI, plus a bounded in-process Windows
UIA COM provider property, fragment-navigation, Invoke/Toggle/Value pattern,
and shared-engine action-queue round trip in PR CI, plus a bounded
attached-host-HWND separate-client Windows UIA loopback in fresh PR CI, plus the
bounded separate-client Windows UIA delivered notification/focus-state event
observation on a hidden host HWND in PR CI, plus a
bounded 2027-01-01 local Linux separate-listener observation of the Sun native
adapter delivered focus/state and announcement events under Xvfb and a private
D-Bus session. The Linux query/action-and-event observation carries the exact
boundary
`xvfb-private-dbus-atspi2-round-trip-and-event-delivery-not-physical-desktop-not-screen-reader-certification`,
and the Linux native adapter event observation carries the exact boundary
`xvfb-private-dbus-sun-linux-atspi-native-adapter-delivered-focus-state-and-announcement-events-not-screen-reader-not-inspector-not-physical-desktop-L3`
and the macOS observation carries the exact boundary
`macos-nsaccessibility-in-process-query-action-not-external-inspector-not-screen-reader-not-physical-desktop-L3`;
the Windows observations carry the exact boundaries
`windows-uia-provider-in-process-query-invoke-not-uia-client-not-inspector-not-screen-reader-not-physical-desktop-L3`,
`windows-uia-attached-host-hwnd-separate-uia-client-process-query-invoke-not-inspector-not-screen-reader-not-physical-desktop-L3`,
and
`windows-hosted-runner-sun-uia-adapter-delivered-notification-focus-events-not-screen-reader-not-inspector-not-physical-desktop-L3`;
the iOS observation carries the exact boundary
`ios-simulator-uikit-runtime-query-action-not-voiceover-not-inspector-not-screen-reader-not-physical-device-L3`.
The Android route's report writer carries the configured boundary
`android-emulator-accessibility-node-provider-in-process-query-action-not-talkback-not-accessibility-service-not-inspector-not-physical-device-L3`;
PR #151 CI run `53223094436` observed a bounded node-provider runtime pass with
byte-identical raw reports (sha256
`7ecd02340059f9738edecf7663e87890d8f38dbed727983b467ccac0f33be8ed`) and
`repeatDigest: fnv1a64:10227736361887306560`, while the separate
AccessibilityService delivered-events probe remained honest `status: skipped`
at `service-enable-verification` with null event facts. The HarmonyOS host
proof carries `harmonyos-portable-host-engine-seam-not-runtime-arkui-not-physical-device-L3`,
and its source-only build report always keeps `runtimeObserved=false`.

None of these observations promotes `accessibility` above **partial**. Current
evidence does not cover:

- a dedicated accessibility-inspector application observation, screen-reader
  certification, or physical-desktop L3;
- a real screen reader run, delivered screen-reader announcement, OS keyboard
  focus event, or screen-reader-initiated action round trip (the bounded Linux
  native-adapter observation delivered focus/state and announcement object
  events to a separate listener only, not screen-reader delivery or OS keyboard
  focus);
- an accessibility-inspector app, screen-reader certification or interaction,
  OS keyboard focus, window presentation, delivered announcement or OS focus
  event, or physical-desktop L3 observation for Windows UIA (the separate-client
  host-HWND loopback is not inspector, screen-reader, or physical-desktop L3
  evidence, and the bounded delivered-events observation covers only a separate
  UIA client receiving provider-raised notification/focus-state events on a
  hidden host HWND), or an
  external-inspector/screen-reader/physical-desktop observation of macOS
  NSAccessibility;
- VoiceOver delivery or presentation, Accessibility Inspector/XCTest UI
  automation observation, screen-reader interaction/certification, or physical
  iOS/iPad L3 for iOS UIKit (the simulator observation is in-process UIKit
  element query and activation only);
- Android node-provider runtime is bounded-observed in PR #151 run
  `53223094436` with byte-identical raw provider reports and a repeat digest,
  but TalkBack or AccessibilityService binding, delivered announcement/focus
  events, Accessibility Inspector/XCTest UI automation, screen-reader delivery,
  or physical-device L3 for Android remain unobserved; HarmonyOS has only a
  source-only adapter package, portable fallback, deterministic host seam, and
  source-only OHOS compile/SKIP route, so ArkUI runtime, TalkBack/screen-reader
  delivery, accessibility-tree inspection, physical-device L3, or HarmonyOS
  parity remain unobserved; or

- screen-reader certification of any kind.

Announcement and focus behavior is limited to what the platform shims compiled
and the deterministic engine seam tested; on macOS the announcement notification
was posted only, the focus notification was not posted without a key window,
and delivery or OS focus was not observed. On Windows the bounded in-process
provider had no attached host HWND, `get_HostRawElementProvider` returned
`null`, and OS focus requests were rejected. The separate-client host HWND was
attached; the client disabled auto-focus before `ElementFromHandle`, `SetFocus`
was not called, and the host observed a focus-request delta of `0`.
Screen-reader announcement delivery and OS keyboard focus delivery were not
observed; the separate delivered-events probe attached a bounded provider root
to a hidden host HWND and raised notification and focus/focus-state events
received by a separate UIA client, without claiming OS keyboard focus,
screen-reader delivery, or window presentation. The bounded
Linux native-adapter observation delivered focus/state and announcement object
events to the separate listener; that is not screen-reader delivery or OS
keyboard focus. Do not
promote an accessibility parity platform cell from this evidence. On iOS the
bounded simulator observation posted two announcement notifications and one
focus notification in-process and observed the focused `field` element through
`accessibilityElementIsFocused`, but VoiceOver delivery and screen-reader
interaction remain unobserved. The bridge, container, and registry were
disposed with zero retained runtime objects and no leaked process. The Android
provider route records announcement and focus attempts with
`deliveryClaimed=false`; PR #151 run `53223094436` observed the bounded
node-provider runtime pass, but delivered announcements/focus, TalkBack,
AccessibilityService binding, inspector, or screen-reader behavior remain
unclaimed, and the separate AccessibilityService delivered-events probe remained
honest skipped at `service-enable-verification`. On HarmonyOS the deterministic
seam records posted/queued-only announcement attempts and attempted-only focus
requests; ArkUI delivery and OS accessibility focus are unobserved. Its
deterministic disposal released the bridge/shared-engine handles and cleared
published state and queues, while no ArkUI provider/container was attached;
native adapter cleanup reports remain source-only and unobserved at runtime.

## Remaining platform routes

The desktop adapter routes and the Android provider seam are checked in but
remain partial; Android has a bounded node-provider runtime pass at PR #151 run
`53223094436` while delivered AccessibilityService events, TalkBack, inspector,
screen-reader delivery, and physical-device L3 remain unobserved; HarmonyOS is a
source-only adapter and host seam without OHOS build, ArkUI runtime, or device
evidence:


| Platform | Expected bridge | Current status |
| --- | --- | --- |
| macOS | NSAccessibility | Adapter, compile/link, availability probe, and bounded in-process NSAccessibilityElement query/AXPress action round trip observed in PR CI run `52658097883` (macOS `26.7.3`, AppKit `2685.70.102`, checksum `7673848980333538187`, repeat-stable); standalone delivered-events repair at head `f89ad706` (PR CI run `53201889242`, artifact `18427789265`, digest `029f58934c2746b6b94190dc7d489d8db35ab2938dd9b624e9d62babe49fb9bf`) observed two observer callbacks in announcement-then-focus order with exact payload/provenance, zero callback errors, repeat-identical SHA-256 `8f550d4bd90ecde9cd555fd372c83e15ba6c6a9490f359e060cc2266a905b6db`, validator success, and cleanup retained `3->0` under `macos-hosted-runner-sun-nsaccessibility-adapter-delivered-announcement-focus-notifications-not-voiceover-not-inspector-not-os-focus-not-physical-desktop-L3`; no external inspector, screen-reader/VoiceOver delivery, OS keyboard focus, or physical-desktop L3 observation |
| Windows | UI Automation (UIA) | COM provider, compile/link, availability probe, and bounded in-process UIA provider property, fragment-navigation, Invoke/Toggle/Value pattern, and action-queue round trip observed in PR CI run `52679872413` (Windows Server 2022 Datacenter `10.0.20348` build `20348.6019`, `UIAutomationCore.dll` `7.2.20348.3692`, checksum `13073673111437357295`, repeat-stable; host raw provider `null`, OS focus rejected for the in-process path); fresh PR CI run `53021181019` also observed a bounded attached-host-HWND, separate-client UIA process loopback with distinct executables/PIDs, real client `ElementFromHandle`/properties/fragment navigation/typed patterns/actions, host action queue `0->3`, unchanged portable tree, auto-focus disabled, and complete cleanup (checksum `1167786735211930401`, repeat-stable across two sessions x two runs); PR CI run `53141347713` observed separate-client delivered notification event `20035` (`MoUI Sun polite live-region announcement: Saved`, activity `moui.sun.accessibility.Announcement`, kind `2` ActionCompleted, processing `2` All) and focus-state property event `20004` (`focus-target`/`Focus target`, `HasKeyboardFocus` boolean `true`) on a hidden host HWND, repeat-identical normalized SHA-256 `46efc3c969396491fe6cdec8a82c35d9f4c2011e6e35b1e82fb5d1a70d89f098`, boundary `windows-hosted-runner-sun-uia-adapter-delivered-notification-focus-events-not-screen-reader-not-inspector-not-physical-desktop-L3`; no OS keyboard focus, window presentation, inspector, screen reader, OS focus delivery, or physical-desktop L3 observation |
| Linux | AT-SPI2 | D-Bus adapter and compile/link observed in historical merged-main CI; runtime probe unavailable there (`code 2`, `atspi_init returned 2`); local bounded Xvfb/private-DBus GI GTK3/Atspi query, button-action, and live delivered-event observation with a separate client observed 2027-01-01 (checksum `8419143321331506454`, repeat-stable; probe-label accessible-name and Text delete/insert delivered, no state/focus event); legacy 2026-12-30 query/action-only evidence remains separate; local bounded
Xvfb/private-DBus separate-listener observation of the Sun native adapter
delivered focus/state and announcement object events observed 2027-01-01
(canonical repeat checksum `dd4d2c56adca8d4a`), without OS keyboard focus or
screen-reader delivery; no delivered screen-reader announcement, dedicated inspector app, screen-reader certification, or physical-desktop L3 |
| iOS | UIKit accessibility | `UIAccessibilityElement` seam checked in with simulator build route and deterministic host proof (20/20 iOS checks within 120/120 six-platform checks; 243/243 engine checks); PR CI run `52857493344` (iOS job `163630514625`, artifact `18285192136`) observed bounded in-process UIKit element query, real `accessibilityActivate`, queue/tree invariance, focused-state query, posted-only notifications, and zero-retention cleanup on simulator `iOS 26.2` / `iPhone 16e` / Xcode `26.6` / SDK `iphonesimulator 26.5` (repeat digest `fnv1a64:16308198662497086047`, repeat-stable); no VoiceOver delivery, inspector, screen reader, or physical-device L3 observation |
| Android | `AccessibilityNodeProvider` backed by the shared engine | Package, portable fallback, NDK shim, real `AccessibilityNodeProvider`/`AccessibilityNodeInfo` in-process route, report validator, and strict writer checked in; deterministic six-seam proof includes Android (20/20 checks); PR #151 CI run `53223094436` attempt 1 observed a bounded node-provider runtime pass with `passes: 2`, byte-identical raw reports (sha256 `7ecd02340059f9738edecf7663e87890d8f38dbed727983b467ccac0f33be8ed`), `repeatDigest: fnv1a64:10227736361887306560`, 96x64 readback checksum `2412021406753178770`, and `runtimeObserved: true`; earlier run `53003354331` failed closed on relaunch lifecycle evidence and corrected-head run `53020865371` timed out before boot after 901s; the separate AccessibilityService delivered-events probe remains honest `status: skipped` at `service-enable-verification` because AppOps disallowed the route, with null event/observation facts; no TalkBack, AccessibilityService binding, inspector, screen-reader delivery, or physical-device L3 observation |
| HarmonyOS | ArkUI accessibility | Source-only adapter package (`moui_sun_renderer/accessibility/harmonyos`, platform code 6) over the shared engine; 16 canonical roles, Press/Focus/Scroll provider actions only, unsupported actions fail closed, announcements posted/queued only, focus attempted only, engine publish/action-queue rollback coverage and source-only adapter publish rollback, portable unavailable fallback, deterministic host seam and proof (20/20 HarmonyOS checks within 120/120 six-platform checks), package tests 11/11, shared host suite 7/7; deterministic disposal clears bridge/shared-engine handles and state while native adapter cleanup reports remain source-only and runtime-unobserved; `scripts/harmonyos/build-accessibility.sh` compiles against OHOS NDK/NAPI/ArkUI headers when supplied or emits explicit `SKIP:` with `runtimeObserved=false`; no OHOS compile/link, ArkUI runtime, TalkBack/screen-reader delivery, accessibility-tree inspection, physical-device L3, or HarmonyOS parity observation |

Before claiming supported accessibility, a platform route needs its real
adapter, a compiled/linked and runtime-observed route, an observed
accessibility-tree inspection, and an observed screen-reader interaction that
covers focus, actions, announcements, and state changes. The Linux AT-SPI2
observation covers live accessible-tree query, a client-initiated
action/state-change round trip, and delivered probe-label events to a separate
client (no state/focus event in that GI probe or delivered screen-reader
announcement); the separate-listener observation covers delivered Sun adapter
focus/state and announcement object events only; neither satisfies the
screen-reader or physical-desktop requirement. The Android provider route is checked in and PR
#151 CI run `53223094436` observed a bounded node-provider runtime pass with
byte-identical raw reports and a repeat digest, but the separate
AccessibilityService delivered-events probe remains honest skipped at
`service-enable-verification`, and TalkBack, AccessibilityService binding,
inspector, screen-reader interaction/delivery, OS focus delivery, physical-device
L3, or full mobile accessibility parity remain unclaimed. HarmonyOS has only
source-only adapter and deterministic host-seam evidence and does not satisfy a
real OHOS build, ArkUI runtime, accessibility-tree inspection, screen-reader, or
physical-device requirement. Beyond the bounded Linux adapter-event observation,
announcement/focus behavior remains bounded to the compiled and deterministically
tested routes already observed: on Windows the separate-client delivered-events
probe raised notification event `20035` and focus-state property event `20004`
received by a separate UIA client on a hidden host HWND; macOS independently
observed bounded adapter-delivered announcement/focus callbacks through an
`AXObserver` at head `f89ad706`, while iOS notifications remain posted-only and
no OS keyboard focus or screen-reader delivery is claimed. The macOS
observation covers an in-process NSAccessibilityElement attribute query and an
AXPress action queue round trip plus the bounded hosted-runner delivered
announcement/focus slice; it still does not satisfy external-inspector,
screen-reader, OS keyboard focus, or physical-desktop requirements. The iOS
observation covers an in-process simulator `UIAccessibilityElement` property
query, real activation callback, action-queue delta, focused-state query, and
tree invariance only; it does not satisfy VoiceOver delivery, Accessibility
Inspector/XCTest UI automation, screen-reader interaction/certification, or
physical iOS/iPad requirements. The Windows observations cover a bounded
in-process UIA COM provider property/navigation query, typed Invoke/Toggle/Value
calls, and action-queue round trip, a bounded attached-host-HWND separate-client
UIA query/action loopback, and a separate-client delivered-events probe that
raised provider-raised notification event `20035` and focus-state property
event `20004` received by the separate UIA client; they do not satisfy
screen-reader delivery or certification, inspector, OS keyboard focus, window
presentation, or physical-desktop requirements.

Updated Android boundary after PR #151 CI run `53223094436` (head
`0bf4e1ad4ac2c8adf28aa605f7337a57589b9f63`, Android job `164818225282`, boot
432s, software-TCG): the node-provider route has a bounded runtime pass with
byte-identical raw reports (sha256
`7ecd02340059f9738edecf7663e87890d8f38dbed727983b467ccac0f33be8ed`) and
`repeatDigest: fnv1a64:10227736361887306560`, superseding the earlier
unobserved/no-runtime-pass statements for that provider route only. The
separate harness `AccessibilityService` delivered-events probe remains honest
`status: skipped` (`skippedStage: service-enable-verification`) because the
emulator's real secure-settings/accessibility-manager route was disallowed by
AppOps, with null event/observation facts and no delivered announcement/focus
callbacks. Accessibility remains `partial`; TalkBack, AccessibilityService
binding, inspector, screen reader, physical-device L3, hardware GPU,
timing/presentMs, quiet-host, gate pass, competitor parity/superiority,
promotion, and release approval remain unclaimed.
