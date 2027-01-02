# Sun IME composition core

Sun IME support is currently **partial**. The repository now contains a
portable, platform-independent composition core under `moui_sun_renderer/input/ime`, a
shared deterministic pure-C host engine, checked-in desktop adapter packages
for macOS `NSTextInputClient`, Windows IMM32/WndProc, and Linux GTK IM context,
and a bounded iOS UIKit `UITextInput` adapter package. Each adapter has a
native shim, a portable unavailable fallback, a typed availability probe, and
deterministic seam tests. Historical pre-final
PR #36 CI run `50618941578` observed all three desktop build/link routes and deterministic
seams, and the macOS fixture smoke recorded the required AppKit
`NSTextInputClient` markers plus its composition visual marker under
`behavior-evidence-not-physical-desktop-L3`. A bounded local Linux GTK3 + IBus
composition probe observed a real GTK IM-context composition transaction on
2026-12-30 under Xvfb and a private D-Bus session (see "Bounded Linux GTK3 +
IBus composition probe" below). A bounded Windows hidden-window IMM32 API
probe also ran on 2026-12-30 under the fail-closed boundary
`windows-hidden-window-imm32-himc-composition-string-roundtrip-not-external-ime-not-tsf-session-not-candidate-ui-not-physical-desktop-L3`:
it obtained a real hidden HWND/HIMC and exercised the Sun shim, but the runner
exposed only a TSF Microsoft IME with no legacy IMM32 IME module
(`ImmGetIMEFileNameW` empty, `loadedImeLayoutCount=0`) and
`ImmGetCompositionStringW(GCS_COMPSTR)` returned the empty string (`0` UTF-16
units) after `ImmSetCompositionStringW(SCS_SETSTR)` returned true. The probe
therefore emitted an explicit fail-closed prerequisite SKIP at
`windows-composition-ime` (not a pass), while the external IME/TSF session
also emitted an explicit SKIP; no Windows runtime composition is claimed. No
external macOS input-method session, real Windows IMM32/TSF composition
session, system keyboard/external input-method delivery, VoiceOver, candidate-
window UI rendering, physical-device L3, or physical-desktop L3 presentation
has been observed. On 2027-01-01, a bounded iOS UIKit `UITextInput` simulator
proof observed in-process composition through the Sun bridge and shared
host engine (see "Bounded iOS UIKit UITextInput simulator proof" below); this
does not claim a system keyboard, external IME session, candidate-window UI,
VoiceOver, OS keyboard focus, or physical-device L3.

PR #36 later merged in commit `4fe0a15f074b7308f4b3d7ba056313dbadefbf6d`; its
final PR head `398a16fb770d030ac69cc8f6c9ccf85e25208ae3` passed CI run
`50629631975` all six jobs, which carries the final IME evidence. Merged-main
CI run `50790605648` at `4fe0a15` was cancelled in macOS job `156739603226`
and is not counted as six-job green evidence.

## Core model

`ImeSession` owns one immutable snapshot described by `ImeSessionState` and
stores every offset in UTF-16 code units, matching the shared grapheme clusters
and caret helpers in `moui_sun/text`. The snapshot carries:

- revision counter;
- committed text and display text (committed text with the active preedit
  overlaid on the captured target);
- caret offset and normalized selection range;
- active composition flag, captured composition target, and active marked
  range;
- preedit text, underline/wavy-underline/highlight segment spans, and caret
  position inside preedit when present;
- candidate-window anchor (`Absent`, `Invalid(reason)`, or `Present(rect)`) in
  surface/layout coordinates; and
- visual mapping (visual text, visual caret index, visual selection range,
  base direction, and whether visual order differs from logical order).

The core has no platform dependencies and reuses MoUI's `@core.TextRange` and
the existing `@text` grapheme segmentation and bidi-plan helpers. It is part of
the existing `wzzc-dev/moui_sun` module, so the root `moon.work` membership does
not change.

## Commands and deterministic rules

Typed `ImeCommand` values are `Start(revision)`, `Update(ImeUpdateCommand)`,
`Commit(revision)`, `CommitText(ImeCommitTextCommand)`, `Cancel(revision)`,
`CaretRequest(ImeCaretRequest)`, `SelectionRequest(ImeSelectionRequest)`, and
`AnchorRequest(ImeAnchorRequest)`.

Every accepted command advances the revision by one and returns the new
snapshot. A rejected command leaves the snapshot unchanged and does not advance
the revision.

- `Start` rejects an already active composition, captures the snapped current
  selection as the composition target, and records the original committed
  text, caret, and selection as the cancel origin. It starts with an empty
  preedit, a collapsed marked range at the target start, collapsed selection,
  and caret at the target start.
- `Update` replaces the active preedit in place without committing it. Repeated
  updates keep the original composition target captured at `Start`. The
  display buffer overlays the new preedit on that target, the marked range
  follows the preedit length, and the anchor resets to `Absent` because prior
  geometry no longer describes the changed layout. When an explicit caret
  inside preedit is supplied, it is snapped in the preedit and mapped back to
  the display buffer; its observed preedit-local offset is recorded only while
  the snapped display caret remains inside the marked range. With no explicit
  caret, the caret moves to the end of the preedit and `caret_in_preedit`
  becomes `None`.
- `Commit` replaces the captured target with the current preedit text; explicit
  `CommitText` replaces it with the platform-converted commit string instead.
  Either path collapses the selection, places the caret at the grapheme-snapped
  boundary after the committed text, clears preedit/segments/origin, and ends
  composition.
- `Cancel` restores the captured original committed text, caret, and selection
  unchanged, clears preedit/segments/origin, and ends composition.
- `CaretRequest` and `SelectionRequest` operate on the current display buffer.
  Endpoints snap to grapheme-cluster boundaries; selection endpoints are
  normalized to start <= end, and a caret request collapses the selection.
  During active composition, `caret_in_preedit` is derived from the snapped
  caret when it falls inside the marked range.

## Grapheme, bidi, and anchor mapping

Caret and selection snapping reuses `@text.nearest_grapheme_index`, so emoji
ZWJ sequences, combining marks, and CJK clusters remain intact. Visual mapping
reuses the shared `@text.BidiPlan`: visual text comes from
`@text.bidi_visual_text`, visual caret indices map logical clusters to visual
cluster indices, and selection visual endpoints are the min/max visual indices
of intersecting clusters. Logical/source offsets remain UTF-16 indices, while
visual indices follow the bidi plan's visual cluster order. This lets a host
map display selection and candidate anchors without creating a second text
stack.

An anchor request accepts `ImeGeometry`, optionally derived from a readiness-
checked `TextParagraphLayoutResult`. When renderer geometry is unavailable
(`available=false`), the result is typed `Absent`; no coordinate is invented.
Malformed rectangles (non-finite or non-positive width/height), mismatched
geometry text, or geometry with no usable caret/selection rectangle yield a
typed `Invalid(reason)`. A valid anchor chooses the union of selection
rectangles for a non-collapsed selection when available, otherwise the caret
rectangle (or selection rectangles if no caret rectangle exists), and records
the visual caret/selection indices in the `Present` result.

## Limits and typed errors

`ImeLimits` bounds one session; defaults use UTF-16 lengths:

| Limit | Default |
| --- | ---: |
| Preedit length | 256 |
| Segment count | 32 |
| Committed/display buffer length | 4096 |

Invalid non-positive limits are rejected rather than treated as unbounded.
Portable failures are typed as:

- `BufferTooLarge(actual, limit)`;
- `PreeditTooLong(actual, limit)`;
- `TooManySegments(actual, limit)`;
- `InvalidRange(start, end, length)`;
- `InvalidSegmentRange(start, end, preedit_length)`;
- `InactiveComposition`;
- `AlreadyActive`;
- `StaleRevision(current, requested)`; and
- `InvalidLimits(reason)`.

Segment spans must remain inside the preedit and start <= end. Stale revisions
and inactive/active transitions are never silently coerced.

## Serialization and revisioned diff

`ImeSessionState::report_json()` emits stable JSON with kind
`moui-sun-ime-core-state` and schema version 1. Strings are escaped
deterministically; absent anchors serialize with status `absent` and their
reason, present anchors serialize the rectangle plus selection provenance and
visual indices, and `caret_in_preedit` is `null` when absent.

`ImeStateDiff::between(previous, current)` compares immutable snapshots at
their exact revisions and reports typed change flags for text, caret,
selection, composition, preedit, segments, anchor, and visual mapping. It does
not mutate either snapshot or infer across unrecorded revisions.

## Host bridge contract

`ImeCompositionHost` is the host-facing trait: host name, support, typed
probe, command application, state/revision/report access, document reset,
surface geometry setup, anchor-to-screen mapping, normalized raw/native event
ingestion, and disposal.

`ImeHostAvailability` distinguishes `NativeReady` (the native bridge was
allocated), `DeterministicSeam`, `RuntimeUnavailable`, `PortableFallback`, and
`Disposed`. Availability probes never claim an input-method session,
composition, or candidate UI rendering.

Host failures are typed as `UnsupportedHost`, `Disposed`, `Core(ImeError)`,
`InvalidPlatformEvent`, `NativeUnavailable`, `NativeInvalidGeometry`,
`NativeLimit`, and `NativeRejected`. Native bridge codes 1-16 normalize to
stable kinds including `queue-full`; unknown codes become `native-rejected`
with the platform detail. Adapters never invent counters or coordinates when
the native route is unavailable.

## Native host adapters

The adapters live under `moui_sun_renderer/input/ime/<platform>`. They use only system
OS APIs and SDK headers; no vendored SDK, downloaded binary, or third-party IME
or input wrapper is added.

| Platform | Package | Native route | Portable fallback | Build/link route |
| --- | --- | --- | --- | --- |
| macOS | `moui_sun_renderer/input/ime/macos` | Objective-C++ `NSTextInputClient` bridge mapping `setMarkedText`, `unmarkText`, `insertText`, selected/marked ranges, and `firstRectForCharacterRange`; screen Y-flip maps layout geometry to screen coordinates | `native/sun_macos_ime_unavailable.c` reports typed portable fallback/unavailable off macOS | `scripts/ime-desktop/build-macos.sh` compiles the Objective-C++ shim and links AppKit/Foundation `-lobjc -lc++ -lc++abi`; `moui_sun/build.mbtx` adds the same archive/link flags for the macOS package |
| Windows | `moui_sun_renderer/input/ime/windows` | C++ IMM32/WndProc shim mapping `WM_IME_STARTCOMPOSITION`, `WM_IME_COMPOSITION`, `WM_IME_ENDCOMPOSITION`, and `WM_IME_REQUEST`; reads composition string/cursor/result through `ImmGetCompositionStringW` and maps candidate anchors | `native/sun_windows_ime_unavailable.c` reports typed portable fallback/unavailable where the native bridge is not linked | `scripts/ime-desktop/build-windows.ps1` compiles with MSVC and links system `Imm32.lib`, `User32.lib`, `Kernel32.lib` |
| Linux | `moui_sun_renderer/input/ime/linux` | C GTK3/GLib IM context shim mapping `preedit-start`, `preedit-changed`, `preedit-end`, commit, reset-as-cancel, and cursor-location/GTK candidate anchors with GLib UTF-8 to UTF-16 conversion | `native/sun_linux_ime_unavailable.c` reports typed portable fallback/unavailable when GTK is not linked | `scripts/ime-desktop/build-linux.sh` compiles against system `gtk+-3.0` and `glib-2.0` and links those plus `-lm -pthread` |
| iOS | `moui_sun_renderer/input/ime/ios` | Objective-C++ UIKit `UITextInput` bridge mapping `setMarkedText:selectedRange:`, `unmarkText`, `insertText:`, marked/selected range and text queries, selection/caret geometry, and `firstRectForCharacterRange:actualRange:` candidate/caret anchors over the shared host engine platform code `4` | `native/sun_ios_ime_unavailable.c` reports typed portable fallback/unavailable off iOS and never claims UIKit runtime | `scripts/ios/build.sh` compiles `native/ios_uikit_ime.mm` with the iPhone simulator SDK, includes its object in the simulator archive, and excludes the portable-stub object; the MoonBit package remains linkable off iOS through the fallback |

The macOS adapter is linked into the MoonBit package on macOS via
`moui_sun/build.mbtx`. The Windows and Linux native shims are compiled and
linked standalone by their build scripts. The iOS UIKit bridge is compiled and
linked only by the simulator build route, excluding the portable stub object. All
four MoonBit adapter packages remain linkable off their native hosts through
the portable fallbacks and expose deterministic seams over the shared pure-C
engine.

The shared deterministic engine is
`moui_sun_renderer/input/ime/host_engine/native/ime_engine.c`. It owns bounded platform
raw-code mapping (macOS callbacks, Windows messages, Linux GTK signals, iOS
UIKit bridge callbacks, platform code `4`),
normalized event validation, limits, segment validation, and anchor geometry
validation without requiring an OS session. All four MoonBit adapter packages
and `tests/ime_hosts` exercise the shared bridge contract; `tests/ime_hosts_proof`
remains the desktop seam proof.

## Executable evidence

Focused MoonBit tests:

```sh
moon test moui_sun_renderer/input/ime/host_engine \
  moui_sun_renderer/input/ime/macos \
  moui_sun_renderer/input/ime/windows \
  moui_sun_renderer/input/ime/linux \
  moui_sun_renderer/input/ime/ios \
  tests/ime_core tests/ime_hosts --target native
```

The portable core proof writes a byte-stable nine-check report:

```sh
moon run tests/ime_proof --target native -- --out artifacts/ime
moon run tests/ime_proof --target native -- --out artifacts/ime-repeat
cmp artifacts/ime/report.json artifacts/ime-repeat/report.json
node scripts/ime-desktop/validate-report.mjs artifacts/ime/report.json
```

Its nine checks cover start/update/commit, cancel over an existing selection,
consecutive compositions, empty preedit, caret inside/around preedit, grapheme
and bidi-edge snapping, anchor absence/invalid/present, invalid transitions and
limits, and JSON serialization plus revisioned diff. The report declares
`evidenceBoundary: portable-ime-core-deterministic-not-platform-runtime-observation`
and keeps composition, candidate UI, and L3 observation flags false.

The desktop seam proof writes a byte-stable 48-check report (16 checks for each
of macOS, Windows, and Linux):

```sh
moon run tests/ime_hosts_proof --target native -- --out artifacts/ime-hosts
moon run tests/ime_hosts_proof --target native -- --out artifacts/ime-hosts-repeat
cmp artifacts/ime-hosts/report.json artifacts/ime-hosts-repeat/report.json
node scripts/ime-desktop/validate-report.mjs artifacts/ime-hosts/report.json
```

The seam checks cover availability, raw/geometry errors, core traces, caret and
selection in/around preedit, grapheme/bidi mapping, anchor geometry and
screen mapping, limits, serialization/diff, raw-trace normalization,
native-event normalization, and idempotent disposal. Its boundary is
`deterministic-host-engine-seam-not-native-ime-runtime-or-physical-desktop-L3`.

The pure-C host-engine test runs 127 deterministic mapping/validation checks
for every platform through `scripts/ime-desktop/host_engine_test.c` and
`scripts/check-release.sh`. Desktop build routes are:

```sh
bash scripts/ime-desktop/build.sh
node scripts/ime-desktop/validate-report.mjs \
  artifacts/ime-desktop/<platform>-build.json --platform <platform>
```

The macOS smoke wrapper runs the existing `tests/macos_sun_ime_smoke` fixture
and records either required `NSTextInputClient` behavior markers or an explicit
`SKIP:` when the runner cannot use a desktop session:

```sh
node scripts/ime-desktop/run-macos-smoke.mjs
node scripts/ime-desktop/validate-report.mjs \
  artifacts/ime-desktop/macos-smoke.json --platform macos
```

Only the optional `MoUI native IME composition visual passed` marker can set
`imeCompositionObserved=true`; candidate UI rendering and physical-desktop L3
always remain false. Required markers cover commit/delete, cursor update,
scroll anchor, scale/DPR anchor, and resize anchor; a missing required marker or
forbidden failure marker fails instead of passing.

## Bounded macOS AppKit external input-method probe

The external-session probe is a separate, fail-closed attempt under boundary
`macos-ci-appkit-nstextinputcontext-external-input-method-composition-not-candidate-ui-not-physical-desktop-L3`.
`scripts/ime-macos/macos-external-ime-probe.mm` builds against the real Sun
macOS shim (`moui_sun_renderer/input/ime/macos/native/macos_ime.mm`) and the shared
`ime_engine.c`: it enumerates `TISCreateInputSourceList(NULL, true)`, selects
only a composition-capable Japanese Kotoeri/RomajiTyping or Simplified Chinese
Pinyin source, and feeds deterministic `NSEvent` keyDowns through
`interpretKeyEvents:` to an `NSTextInputClient` whose callbacks are forwarded
through `moui_macos_ime_native_map_raw` / `moui_macos_ime_native_anchor`.
`scripts/ime-macos/macos-external-ime-probe.mjs` normalizes the raw report into
the strict envelope validated by `scripts/ime-macos/validate-report.mjs`, which
requires a real selected TIS source, nonzero marked/preedit and commit
callbacks, normalized bridge events, repeat-identical checksums, verified
source restoration, and bridge disposal. macOS CI builds the harness and runs
it twice in independent `artifacts/ime-macos/run-a` and `run-b` directories
under a five-minute timeout.

This attempt is not evidence by itself: until a validated passed pair is
recorded from the macOS CI job, external macOS input-method sessions remain
unobserved and the probe emits an explicit prerequisite `SKIP:` (no
composition-capable source, failed key delivery, or no marked/commit
callbacks, or the AppKit session prerequisite could not be activated)
instead of a pass; if cleanup cannot be verified complete, it fails closed
instead of emitting `SKIP:`. Candidate-window UI rendering, physical-desktop
L3, full IME parity, and other languages are not claimed either way.

The merged PR #131 tree (`e385c03806efa15ee46fa81dde50d554b3d20554`)
received its first real macOS runtime in exact-head main push CI run
[`52803121973`](https://github.com/moui-mbt/moui_sun/actions/runs/52803121973)
attempt 1: macOS job `163445458888` (runner `1000005493`) failed at step 24
"Build and run macOS AppKit external input-method probe twice and require
repeat identity" (`2026-12-30T17:38:22Z`-`17:38:28Z`, exit `1`). Build status
recorded `built`, and artifact `18263915240` carried
`artifacts/ime-macos/run-a/raw-report-run-1.json` as an honest
`status=skipped`, `stage=appkit-init` report with `observation=null` and
reason `SKIP: AppKit window, key responder, or NSTextInputContext could not be
activated in the macOS session`; its cleanup recorded all other flags true and
`leakedProcesses=0`, but `firstResponderCleared=false` for
`cleanupComplete=false`. Normalized `run-a/report.json` therefore failed strict
validation at stage `validation` with
`skipEvidence.cleanup.firstResponderCleared must be true`; the run-a
orchestrator exited `1` before `run-b` executed. PR #131's earlier PR CI run
`52797324403` at head `58e154a` had macOS queue-cancelled with runner `0` and
zero steps, so it is not runtime evidence.

The failure came from `CleanupWindow` requiring `window.firstResponder == nil`
after `makeFirstResponder:nil`; macOS may leave `nil` or the window itself as
`window.firstResponder` even when the probe client no longer owns the slot. The
fix actively clears the client (`makeFirstResponder:nil`, then
`resignFirstResponder` and `makeFirstResponder:window` if it remains the
client), detaches it from the content view, and records
`firstResponderCleared = window.firstResponder != client` with
`clientDetached = window.contentView != client && client.superview == nil`.
The strict validator is unchanged: any recorded cleanup must be complete with
`firstResponderCleared=true`, and an unverified cleanup fails closed as a
failed `cleanup` report rather than a `SKIP`. A runtime pass is claimed only
from exact-head macOS CI step 24 green with a validated passed pair; an
accepted honest prerequisite `SKIP` leaves external macOS input-method
sessions unobserved. Candidate UI, physical-desktop L3, and full IME parity
remain unobserved.

The Node validator and runner tests are:

```sh
node --test scripts/ime-desktop/validate-report.test.mjs
node --test scripts/ime-desktop/run-macos-smoke.test.mjs
node --test tests/ime_macos_probe/validate-report.test.mjs tests/ime_macos_probe/macos-external-ime-probe.test.mjs
```

They reject malformed reports, fabricated passes from skipped hosts, missing
required markers, invalid SKIP reasons, and incomplete proof totals, while
accepting explicit prerequisite `SKIP:` results.

Historical pre-final PR #36 CI run
[`50618941578`](https://github.com/moui-mbt/moui_sun/actions/runs/50618941578)
(attempt 2, code head `3103bddf81aaa43a01165f49c6d053bf245d4fc3`, observed
2026-12-20) passed all six jobs: Linux `156195088929`, macOS `156195088591`,
Windows `156195089218`, iOS `156195087409`, Android `156195089660`, and
HarmonyOS `156195125496`. Across the Linux, macOS, and Windows jobs, the
bounded IME steps observed:

- focused MoonBit IME tests `20/20` in every desktop job;
- `tests/ime_proof` `9/9` twice with byte-identical reports (SHA-256
  `324dc6ee6ab287d040f0cba69c0ed3a4b0644f84c6895cce3696d583de447d12`) and
  boundary
  `portable-ime-core-deterministic-not-platform-runtime-observation`;
- `tests/ime_hosts_proof` `48/48` twice across the three platforms with
  byte-identical reports (SHA-256
  `d78b611b18b5eff8e8a67e0321255a7f61de1525d8487bfe57825433d9b3d760`) and
  boundary
  `deterministic-host-engine-seam-not-native-ime-runtime-or-physical-desktop-L3`;
- the pure-C host-engine test `127/127` in every desktop job, with boundary
  `pure-c-mapping-and-validation-not-native-ime-runtime-or-composition-observation`;
- Node IME report validator/runner tests `18/18` in the Linux job.

PR #36 later merged in commit `4fe0a15`; its final PR head `398a16f` CI run
`50629631975` passed all six jobs and carries the final IME evidence. The
pre-final run above at head `3103bddf81aaa43a01165f49c6d053bf245d4fc3` is
historical evidence only, and merged-main run `50790605648` at `4fe0a15` was
cancelled in macOS job `156739603226`.

All three desktop build/link routes passed in their respective CI jobs:

- macOS job `156195088591` compiled
  `artifacts/ime-desktop/libmoui_sun_macos_ime_bridge.a` with the
  Objective-C++ `NSTextInputClient` shim and linked system AppKit, Foundation,
  `objc`, `c++`, and `c++abi`; its native API probe recorded `probeCode=1`,
  `apiStatus=available`, and `status=skipped` because the probe alone observes
  no input-method session, composition, or candidate UI rendering.
- Windows job `156195089218` compiled
  `artifacts/ime-desktop/libmoui_sun_windows_ime_bridge.lib` with the C++
  IMM32/WndProc shim and linked system `Imm32.lib`, `User32.lib`, and
  `Kernel32.lib`; its runtime probe recorded `probeCode=2`,
  `apiStatus=unavailable`, `status=skipped`, and the explicit SKIP reason
  `SKIP: native IME runtime API probe is unavailable; probe reason: Win32 IMM32 or User32 system DLL is unavailable on this host`.
- Linux job `156195088929` compiled
  `artifacts/ime-desktop/libmoui_sun_linux_ime_bridge.a` and `.so` with the GTK3
  IM context shim and linked system `gtk+-3.0`, `glib-2.0`, `m`, and `pthread`;
  its runtime probe recorded `probeCode=2`, `apiStatus=unavailable`, and
  `status=skipped` with the explicit SKIP reason
  `SKIP: native IME runtime API probe is unavailable; probe reason: Linux GTK initialization failed: no display server or usable GTK IM context runtime is available`.

All three build reports keep
`compile-link-and-deterministic-host-engine-not-native-ime-session-composition-or-candidate-ui`,
and the probes keep
`native-api-probe-only-not-input-method-session-composition-or-candidate-ui-rendering-or-physical-desktop-L3`;
none of those results is a runtime composition observation.

The bounded macOS smoke wrapper in job `156195088591` ran the existing
`tests/macos_sun_ime_smoke` fixture with `native_ime_runtime_smoke=true` on Sun
CPU and observed the required markers `MoUI native IME commit delete passed`,
`MoUI native IME cursor update passed`, `MoUI native IME scroll anchor passed`,
`MoUI native IME scale DPR anchor passed`, and
`MoUI native IME resize anchor passed`, plus the optional markers
`MoUI native IME candidate anchor passed`, `MoUI native IME surrounding text passed`,
and `MoUI native IME composition visual passed`.
Its report records `exitCode=0`, `compositionVisualObserved=true`,
`nativeImeSmokeObserved=true`, `imeCompositionObserved=true`,
`candidateUiRenderingObserved=false`, `physicalDesktopL3Observed=false`, and
boundary `behavior-evidence-not-physical-desktop-L3`. This is fixture-hosted
AppKit `NSTextInputClient` behavior evidence; it does not observe an external
input-method session, candidate-window UI rendering, or physical-desktop L3.

Local worker observation on 2026-12-20 at commit
`3103bddf81aaa43a01165f49c6d053bf245d4fc3` recorded focused MoonBit tests
20/20, core proof 9/9 twice with byte-identical reports, desktop seam proof
48/48 twice with byte-identical reports, pure-C host-engine 127/127, and Node
IME validator/runner tests 18/18. On this Linux host the Linux GTK build route
emitted `SKIP: system GTK3/GLib development headers are unavailable`, the macOS
build route emitted `SKIP: macOS NSTextInputClient build route requires macOS`,
and the macOS smoke wrapper emitted
`SKIP: macOS NSTextInputClient IME smoke requires macOS; current host is linux`.
These local SKIPs are host prerequisite results, not fabricated passes.

Historical main CI run `50534867927` macOS job `155929363850` at commit
`f3d0b7506622a66a8ea6f0bdf5d1a69954c45c7f` observed the existing
`tests/macos_sun_ime_smoke` pass with `NSTextInputClient` markers, exit 0, and
boundary `behavior-evidence-not-physical-desktop-L3`. That result predates the
portable core/adapters and remains macOS-only behavior evidence.

## Bounded Linux GTK3 + IBus composition probe

On 2026-12-30, the bounded probe observed a real GTK3 IM-context + IBus
composition transaction under Xvfb and a private D-Bus session on Ubuntu
24.04.3 LTS. Two independent probe invocations each ran two private sessions
(displays `:164` and `:166`, `1024x768x24`) with isolated `HOME`/XDG
directories, `GTK_IM_MODULE=ibus`, `GDK_BACKEND=x11`, `XMODIFIERS=@im=ibus`,
`QT_IM_MODULE=ibus`, and `ibus-daemon --single --panel=disable --config=disable
--emoji-extension=disable --cache=none --desktop=xvfb`. Each session activated
the installed real engine `xkb:us::eng` (`org.freedesktop.IBus.Simple`
`1.5.29-rc2.20231109`, exec `/usr/libexec/ibus-engine-simple`) and focused a
`Gtk.Entry` with `im-module=ibus` through `im-ibus.so` and `xdotool`.

Observed versions were IBus `1.5.29-rc2` (CLI and daemon), GTK `3.24.41`,
GLib `2.80.0`, PyGObject `3.48.2`, Python `3.12.3`, `xdotool` `3.20160805.1`,
and `dbus-run-session` `1.14.10`. In all four sessions, `xdotool` dispatched
`Ctrl+Shift+U`, hex digits `0 0 e 9`, and `space`: the engine emitted visible
preedit updates `u`, `u0`, `u00`, `u00e`, `u00e9` followed by `CommitText("é")`
and `HidePreeditText`; the GTK entry changed from `text=""`, cursor `0`,
selection `null` to `text="é"`, cursor `1`, selection `null`. A second sequence
(`Ctrl+Shift+U`, `0 0 4 1`, `Escape`) emitted preedit updates `u`, `u0`, `u00`,
`u004`, `u0041` and `HidePreeditText` with zero `CommitText` events; the entry
remained `text="é"`, cursor `1`, selection `null`, and preedit cleared. Engine
D-Bus signals from sender `:1.4` on interface `org.freedesktop.IBus.Engine` and
object prefix `/org/freedesktop/IBus/engine/simple/` were observed directly.
The helper logs record two `IBUS-WARNING: ibus_input_context_post_process_key_event:
Type 'h' is not supported.` lines per session and no fatal lines.

Normalized observations and SHA-256 checksum
`8d53c3246b76d6159c10d890b76b54c9c28cab923c41f6979949376ff9746ee7` were
identical across all four sessions; ephemeral fields (timestamps, displays,
PIDs, addresses, runtime directories, log paths) were excluded. Every session
cleaned up Xvfb, private D-Bus, IBus daemon, engine, GTK window, observer, and
temporary runtime root with no leaked processes.

Probe and strict validator commands:

```sh
node --test tests/ime_linux_probe/validate-report.test.mjs \
  tests/ime_linux_probe/ibus-composition-probe.test.mjs
node scripts/ime-linux/ibus-composition-probe.mjs --repeat 2 \
  --out artifacts/ime-linux/report.json
node scripts/ime-linux/validate-report.mjs artifacts/ime-linux/report.json
```

CI installs `gir1.2-ibus-1.0`, `ibus`, `ibus-gtk3`, and `xdotool` through
`scripts/set_linux_deps.sh`, runs the probe twice in independent artifact
directories, validates both reports, requires equal status and checksum, and
uploads them under `moui-sun-linux-ime-evidence`. Checked-in evidence is
`tests/ime_linux_probe/evidence/2026-12-30-run1.json`,
`tests/ime_linux_probe/evidence/2026-12-30-run2.json`, and the run/repeat
markdown files alongside them.

The bounded boundary is
`xvfb-private-dbus-gtk-ibus-real-engine-composition-not-physical-desktop-not-candidate-ui-not-full-ime-parity`.
This Python GI GTK application evidence exercises a GTK IM context and the IBus
engine, but not the Sun Linux C shim's own `GtkIMContext`; the bounded C-shim
probe below closes that literal runtime route gap. Neither observation claims
candidate-window UI rendering, physical-desktop L3, an external macOS or
Windows composition session, mobile input parity, or full IME/GTK parity. The
host was shared and busy; no timing, gate-pass, or superiority claim is made.

## Bounded Sun Linux C-shim GTK3 IM-context composition probe

On 2026-12-30, `MoUI-Sun CI` run `52712164667` Linux job `163136865138`
observed the Sun Linux GTK3 IM-context C shim
(`moui_sun_renderer/input/ime/linux/native/linux_ime.c`) executing a real IBus
simple-engine composition transaction under private Xvfb and D-Bus sessions on
a hosted Ubuntu 24.04 runner. The job ran the C-shim probe twice in independent
artifact directories, validated both reports, required passed repeat identity
and cleanup, and uploaded both directories as artifact
`moui-sun-linux-c-shim-ime-evidence` ID `18223719921`. Checked-in evidence is
the exact downloaded reports `tests/ime_linux_c_shim/evidence/2026-12-30-run1.json`
and `2026-12-30-run2.json`, plus the run/repeat markdown records alongside them.

The probe compiles `linux_ime.c` together with a small GTK3 helper against
`gtk+-3.0`, `glib-2.0`, and `gio-2.0` using strict
`-std=gnu11 -O2 -Wall -Wextra -Werror` flags. The CI build log records
`pkg-config --cflags` and `--libs`, exit code `0`, and no build signal. It uses
two minimal probe-only native exports: `moui_linux_ime_native_context` returns
the bridge's own `GtkIMContext`, and `moui_linux_ime_native_probe_state`
returns the shim's mapped callback status/kind without mutating bridge state.
Existing native exports, validation, reason strings, and unavailable fallbacks
are unchanged; no MoonBit package API is changed. A focused `GtkDrawingArea`
capture widget forwards real X11 key-press/release events received from
`xdotool` to `gtk_im_context_filter_keypress` on the shim's context and attaches
that context to a `Gtk.Entry` client window.

Observed versions were C compiler `cc (Ubuntu 13.3.0-6ubuntu2~24.04.1) 13.3.0`,
GTK runtime/pkg `3.24.41`, GLib runtime/pkg `2.80.0`, Gio pkg `2.80.0`, IBus CLI
and daemon `1.5.29-rc2`, PyGObject `3.48.2`, and Python `3.12.3`. Each of four
private sessions isolated `HOME`/XDG directories and used `GTK_IM_MODULE=ibus`,
`GDK_BACKEND=x11`, `XMODIFIERS=@im=ibus`, `QT_IM_MODULE=ibus`,
`IBUS_ENABLE_SYNC_MODE=1`, `IBUS_ENABLE_CTRL_SHIFT_U=1`, and an `ibus-daemon`
with `--single --panel=disable --config=disable --emoji-extension=disable
--cache=none --desktop=xvfb`. The active engine was `xkb:us::eng`, backed by
installed component `org.freedesktop.IBus.Simple` `1.5.29-rc2.20231109`
(`/usr/share/ibus/component/simple.xml`, exec `/usr/libexec/ibus-engine-simple`).
Engine D-Bus signals from sender `:1.4` on interface
`org.freedesktop.IBus.Engine` and object prefix
`/org/freedesktop/IBus/engine/simple/` were observed directly.

Each invocation ran two sequential private sessions on displays `:160` and
`:161` (`1024x768x24`; the displays were reused only after the prior Xvfb server
exited). The GTK window `MoUISunCShimProbeWindow` mapped a `Gtk.Entry` using
`im-ibus.so`, with X11 ID `2097155` and geometry `{x:0,y:0,width:420,height:100}`;
`xdotool windowfocus --sync` exited `0`, the shim context focused in, and 13
`xdotool` commands all exited `0`. The widget captured 4 press events
(`Control_L`, `Shift_L`, `Control_L`, `Shift_L`) and 12 release keyvals (`u`,
`0`, `0`, `e`, `9`, `space`, `u`, `0`, `0`, `4`, `1`, `Escape`), and forwarded
16 key presses/releases to the shim's own `GtkIMContext`.

In all four sessions, the commit sequence (`Ctrl+Shift+U`, `0 0 e 9`, `space`)
produced visible preedit updates `u`, `u0`, `u00`, `u00e`, `u00e9`,
`CommitText("é")`, and one `HidePreeditText`; the `Gtk.Entry` changed from
`text=""`, cursor `0`, selection `null` to `text="é"`, cursor `1`, selection
`null`. The shim mapped `preedit-start`, five `preedit-changed`, and `commit`
callbacks (7 events) with `status=0`; its commit state was `eventKind=3 commit`.
The cancel sequence (`Ctrl+Shift+U`, `0 0 4 1`, `Escape`) produced visible
preedit updates `u`, `u0`, `u00`, `u004`, `u0041`, one Escape hide, and two
explicit `moui_linux_ime_native_reset()` hides (three total), with zero
`CommitText` events; the entry remained `text="é"`, cursor `1`, selection
`null`, and preedit cleared. Shim reset returned `status=0`, output `cancel`,
and immediate/post-pump `eventKind=4 cancel`; its cancel callbacks were five
`preedit-changed`, reset emitted four callbacks ending with `preedit-end`
(`preeditEndEvents=1`), and `unphasedCallbacks=0`. Detached and invalid handles
returned a `NULL` context and `2` with
`Linux GTK IM context bridge is not attached` or unavailable state, without
changing existing validation behavior.

Normalized observations repeated identically across all four sessions, and both
CI invocations produced the same SHA-256 observation checksum
`c284351f32cd6dc8e5d25835cfa40f60ae578edd9b5fd02171936e6e4323abac` under
boundary
`xvfb-private-dbus-gtk-ibus-c-shim-runtime-composition-not-physical-desktop-not-candidate-ui-not-full-ime-parity`.
Ephemeral fields (timestamps, displays, PIDs, session addresses, runtime roots,
log paths, binary path) were excluded. Every session stopped Xvfb, removed
display/private bus sockets and its temp root, exited the D-Bus session, stopped
the IBus daemon and engine, destroyed the window, disposed the shim bridge,
cleared/focused-out the context, unsubscribed the observer, and observed
`leakedProcesses=[]`. Helper logs recorded two
`IBUS-WARNING: ibus_input_context_post_process_key_event: Type 'h' is not supported.`
lines per session and no fatal lines; the C build log recorded exit `0`.

Probe and strict validator commands:

```sh
node --test tests/ime_linux_c_shim/validate-c-shim-report.test.mjs \
  tests/ime_linux_c_shim/c-shim-probe.test.mjs
node scripts/ime-linux-c-shim/c-shim-probe.mjs --repeat 2 \
  --out artifacts/ime-linux-c-shim/report.json \
  --artifact-dir artifacts/ime-linux-c-shim
node scripts/ime-linux-c-shim/validate-c-shim-report.mjs \
  artifacts/ime-linux-c-shim/report.json
```

This closes only the literal "Linux C shim runtime composition route
unobserved" gap, with a bounded Xvfb/private D-Bus GTK3 IM-context + IBus
composition observation. It is not candidate-window UI rendering,
physical-desktop L3, an external macOS or Windows IME session, mobile input parity, full
IME/GTK parity, timing, gate-pass, or superiority evidence. `inputImage`
remains **partial**.

## Bounded Windows hidden-window IMM32 composition probe attempt

On 2026-12-30, Windows PR CI run `52706048665` at head
`4b157a7e646bf3f400e165936e73c151d6fdeac5` (slice on base
`1586b7c4793a2e3c66ab61ca7036c4f29d9468f0`; `Windows Sun lab` job
`163116753110` succeeded; artifact `18222721264`, size `403234` bytes,
digest
`sha256:fd52a37135c18fcf4c0e2d60db8cb40c96769a637847125d7b635c69b87cdb4f`,
created `2026-12-30T07:52:18Z`, expires `2027-03-30T07:48:23Z`) exercised
the bounded hidden-window probe fail-closed as an honest TSF-only IMM32
composition prerequisite SKIP. The runner was `GitHub Actions 1000004977` on
`win22` image `20261213.394.1`, Microsoft Windows Server 2022 Datacenter
`10.0.20348` build `20348`, `X64`.

PR #115's final-head CI run `52711599106` at code head
`5b41f830bb71aaf6bd43ef1ab78e7171d5ecfe62` completed successfully with
`Windows Sun lab` job `163144893814`; artifact `18223344752` (`403234` bytes,
digest
`sha256:21ce193f9a71b26ab7b216ef5e8933c67e259c9f7ed7c76253111fd78fac8c8c`,
created `2026-12-30T08:33:33Z`) carried run-a/run-b reports that validate as
skipped and reproduce the same repeat-identical normalized observation
checksum
`cb31e59a9122848c84ce17786a57e24c12146206f1047a3ae1e34137f392f6cd`.

The 8-minute preparation step completed in about 43 seconds
(`07:51:21Z`-`07:52:05Z`) and did not time out. PowerShell reported
`5.1.20348.6016 (Desktop)`; Windows Update service was `Stopped` with start
type `Disabled`; `Language.Basic~~~ja-JP~0.0.1.0` changed from `NotPresent` to
`Installed`; the Microsoft Japanese IME TSF profile registry key was present;
and the user language list gained `ja-JP` tip
`0411:{03B5835F-F03C-411B-9CE2-AA23E1171E36}{A76C93D9-5523-4E90-AAFA-4DB112F9AC76}`.
Handwriting, OCR, Speech, and TextToSpeech ja-JP capabilities remained
`NotPresent`.

The MSVC build passed and linked `Imm32.lib`, `User32.lib`, `Gdi32.lib`,
`Ole32.lib`, `OleAut32.lib`, `Uuid.lib`, and `Kernel32.lib`; the build report
does not claim composition. The native probe then observed:

- a registered hidden window class, a real hidden HWND without `WS_VISIBLE`,
  a processed pending-message pump (`2` messages), and window/class cleanup;
- a real HIMC through `ImmGetContext`; `ImmSetCompositionStringW(SCS_SETSTR)`
  returned `true` for requested UTF-16 composition `"é"`, but
  `ImmGetCompositionStringW(GCS_COMPSTR)` returned `""` (`0` UTF-16 units,
  `0` bytes), `compositionStringEqual=false`, with `osCursorReported=true`
  and `osCursorPosition=0`; `cancelNotifyReturn=true`,
  `compositionAfterCancelEmpty=true`, and the empty-set readback was also
  empty;
- Sun shim attach returned `0`, `WM_IME_STARTCOMPOSITION`,
  `WM_IME_COMPOSITION` (`GCS_COMPSTR` + `GCS_CURSORPOS`) and
  `WM_IME_ENDCOMPOSITION` normalized to `start`, `update`, and
  `end-composition` and were accepted by the shared engine, invalid
  `WM_KEYDOWN` dispatch was rejected with code `3`, raw mapping and typed
  absent anchor behavior matched, and dispose left dispatch/attach/reason at
  code `2`;
- external enumeration found `2` loaded keyboard layouts (`0409` non-current,
  `0411` current), both with raw `ImmIsIME=true` but empty
  `ImmGetIMEFileNameW` (`loadedImeLayoutCount=0`), plus `1` TSF profile and
  `1` active input processor for `0411` (`Microsoft IME`). Deterministic focus
  and key injection were unavailable, so the external session emitted the
  exact SKIP
  `SKIP: external Windows IME/TSF input-method session is present but deterministic focus and key injection are unavailable on this runner`
  with `focusAttempted=false`, `keyInjectionAttempted=false`,
  `externalCompositionObserved=false`, and `tsfSessionObserved=false`;
- cleanup released the HIMC, disposed the shim and its context, destroyed and
  unregistered the window, detached the bridge handle, and recorded zero
  leaked bridge handles, windows, window classes, and HIMC contexts.

The active `0411` profile is TSF `Microsoft IME` with no legacy IMM32 IME
module (`ImmGetIMEFileNameW` empty, `loadedImeLayoutCount=0`), so it is not a
composition-capable IMM32 prerequisite. Because `ImmSetCompositionStringW`
returned true while `ImmGetCompositionStringW(GCS_COMPSTR)` read back empty
(`0` UTF-16 units, cursor `0`), the native probe failed closed as an honest
prerequisite SKIP at `windows-composition-ime` with reason
`SKIP: Windows IMM32 composition prerequisite unavailable: active TSF Microsoft IME has no legacy IMM32 IME module (ImmGetIMEFileNameW empty, loadedImeLayoutCount 0); ImmSetCompositionStringW(SCS_SETSTR) returned true and ImmGetCompositionStringW(GCS_COMPSTR) read back empty (0 UTF-16 units) with current KLID 00000411 and ImmIsIME true; external focus and key injection unavailable on this runner`.
It keeps normalized API-only HWND/HIMC/shim observations in the report but
never promotes empty readback to passed; a legacy IMM32 module with a
non-empty `ImmGetIMEFileNameW` and mismatched readback remains `failed`.

The top-level reports for both independent runner invocations (`run-a` and
`run-b`, each with two native runs) are `status=skipped`,
`skippedStage=windows-composition-ime`, `failureStage=null`, with retained
normalized observation fields and
`observationChecksum=cb31e59a9122848c84ce17786a57e24c12146206f1047a3ae1e34137f392f6cd`;
repeat requested `2`, attempted `2`, passed `0`, `identical=true`,
`observationFieldsIdentical=true`, `checksumIdentical=true`; all claim flags
are `false`. Both strict validator runs accept the reports with exit `0`, and
the build report validates as `passed`. All four native reports are
byte-identical with SHA-256
`ff74ba53b73fea150390116a33110bd76b7de336b1593e0428312786db5b5c9a`. Raw
evidence is checked in under `tests/ime_windows_probe/evidence/`:
`2026-12-30-run-a-report.json` (SHA-256
`660ca1bdab0ee75cbedd7524bb115190e09da39b7e84924c517e10ea174557bf`),
`2026-12-30-run-b-report.json` (`2776179d7ebdd9c56f02c0aa2f9251e926492cb5c8c64b96f12d6c2130f86f16`),
`2026-12-30-run-a-native-report.json` (`ff74ba53b73fea150390116a33110bd76b7de336b1593e0428312786db5b5c9a`),
`2026-12-30-build-report.json` (`2598915f42ab613b49c01fb1056c91ee61c0d4521919fcbd4c83a420e6361cba`),
`2026-12-30-environment.json` (`47ab27ff8a82e64552703121960004b9b2c349931be6cc10a1540e7a69171e50`),
`2026-12-30-ime-preparation.log` (`a88d848798647d7e0cf8052057df363f986eae3e1d6aca5918e2b95f628cb68f`),
and `2026-12-30-repeat.md` (double-run repeat record).

This is a bounded API-only fail-closed TSF-only prerequisite SKIP under
`windows-hidden-window-imm32-himc-composition-string-roundtrip-not-external-ime-not-tsf-session-not-candidate-ui-not-physical-desktop-L3`.
It observed real HWND/HIMC acquisition, shim dispatch/mapping/disposal,
external layout/TSF enumeration with an explicit SKIP, and complete cleanup,
but OS composition readback returned empty so the composition-string round
trip is not observed. It does not claim runtime composition, an external
Windows IME/TSF session, candidate-window UI rendering, physical-desktop L3,
full IME parity, timing, gate pass, or superiority.

## Bounded Windows visible-window TSF composition probe

A bounded Windows TSF composition probe route is checked in as
`scripts/ime-windows/windows-tsf-composition-probe.cpp`, with
`scripts/ime-windows/windows-tsf-composition-probe.mjs`,
`scripts/ime-windows/validate-report-tsf.mjs`,
`scripts/ime-windows/report-tsf-schema.mjs`, and
`scripts/ime-windows/build-windows-tsf-probe.ps1`, wired into the Windows
CI job and Linux tooling tests. The probe creates a visible Win32 top-level
window and EDIT text store with a WndProc subclass shim, enumerates and
activates the Microsoft IME TSF ja-JP profile `0411` when available, sets
foreground/key focus with bounded retries, drives composition with `SendInput`
keys, records real `WM_IME_STARTCOMPOSITION`/`WM_IME_COMPOSITION`/
`WM_IME_ENDCOMPOSITION` messages, reads back non-empty composition and commit
strings plus the EDIT commit text, checks Escape cancel, and computes a
normalized SHA-256 repeat-identical observation checksum from two runs.

If the profile, TSF, focus, key injection, or composition cannot be observed,
the probe emits explicit bounded `SKIP:` or failure JSON at the exact stage
and reason; empty composition or commit readback is never promoted to a pass.
Its evidence boundary is exactly
`windows-visible-window-tsf-ime-key-driven-composition-not-candidate-ui-not-physical-desktop-L3`.
A future validated CI pass would cover only a visible-window TSF Microsoft IME
key-driven composition observation; this checked-in route does not yet carry
fresh CI pass evidence. The maturity scorecard keeps `inputImage` **partial**,
and the route does not claim candidate-window UI, physical-desktop L3,
hardware GPU timing, `presentMs`, ADR 0084 gate pass, competitor
parity/superiority, or promotion.

## Bounded iOS UIKit UITextInput simulator proof

`moui_sun_renderer/input/ime/ios` provides a MoonBit host adapter, portable C
native ABI probe, Objective-C++ UIKit bridge (`native/ios_uikit_ime.mm`), and
portable unavailable fallback (`native/sun_ios_ime_unavailable.c`). The bridge
attaches a real `UITextInput` responder, maps `setMarkedText:selectedRange:`,
`unmarkText`, `insertText:`, marked and selected range/text queries,
selection/caret geometry, and `firstRectForCharacterRange:actualRange:` anchors
to the shared pure-C host engine platform code `4`, and exposes the bounded
attach/detach, probe, map/anchor, reason, and dispose ABI used by the MoonBit
adapter. `NativeReady` means only that the UIKit class/protocol probe succeeded
and bridge allocation completed; it does not claim composition, system-keyboard
delivery, or external input-method observation by itself.

On 2027-01-01, PR #188 code-head CI run `53208989464` iOS job `164773307114`
(artifact `moui-sun-ios-ime-evidence` ID `18429497990`, size `5362` bytes,
API digest and downloaded-zip SHA-256
`b1096f0d7816b9ca5b4b85e6e52c6536e31f9ac6cdc0e64c074b403764debbfc`)
observed the bounded route at head
`0629b3e886f60a9d073a2ff1ee96a6db98083f90`. Xcode `26.6` with
iPhoneSimulator `26.5` SDK compiled the bridge for
`arm64-apple-ios15.0-simulator`, recorded
`imeBridgeObject: artifacts/ios/objects/ios_uikit_ime.o` in the simulator
archive and
`imePortableStubExcluded: artifacts/ios/excluded/sun_ios_ime_unavailable.o`,
then ran the existing simulator proof twice (`run=1 status=0`,
`run=2 status=0`) on runtime
`com.apple.CoreSimulator.SimRuntime.iOS-26-2`, device `iPhone 16e` (UDID
`9BCEBB3C-0C28-41F3-AB47-A863C2F4A483`, model `iPhone`, iOS `26.2`). The
existing CPU/CoreText route (`2412021406753178770`, CoreText status `0`), the
17-capability report (`partial`, 13 observed / 4 partial / 0 unsupported / 0
skipped), and the UIKit accessibility report (`passed`, repeat digest
`fnv1a64:16308198662497086047`, retained counts `0`) remained passing and
unchanged.

The in-process proof created and disposed `MouiSunIosImeProofResponder`
(`UITextInput` conformance `true`) and attached/detached the Sun bridge. It
started composition from initial document `hello `, updated preedit `ni` and
`nihao`, queried selection/marked text and `firstRectForCharacterRange`
candidate anchors, committed `hello nihao` through `insertText:`, started a
second composition with preedit `yo`, canceled/unmarked it through the shared
host engine, and queried selected-range state. Observed composition facts were
final revision `9`, caret `11`, selection `[11,11]`, final preedit `""`,
composition inactive, cancel cancelled the second preedit, and unmark/select
queries observed. Caret/selection geometry and the candidate anchor used
`UITextInput.firstRectForCharacterRange`: local rect `[10,20,40,18]`, screen
rect `[110,70,40,18]`, surface `[100,50,720]`, and first-rect-local match
`true`; candidate UI was not rendered. All nine mapped steps reported callback
status `0`; mapped callbacks were `setMarkedText` `3`, `unmarkText` `1`,
`insertText` `1`, `markedRange` `2`, `selectedRange` `1`, and `firstRect` `1`,
with `callbackErrorCount` `0`. `adapterCreated`/`adapterDisposed` and
`bridgeAttached`/`bridgeDetached` were `true`; bridge disposed/detach observed,
registry removed, retained/disposed handle counts, retained bridge/responder
object counts, and callback error count were all `0`; process cleanup boundary
was `simulator-runner-validates-launch-exit-status-and-terminates-uninstalls-bundle`.
The final report records adapter lifecycle, bridge lifecycle, zero retained
handles, and zero callback/cleanup errors; the excluded system-keyboard,
external-IME, candidate-UI, physical-device, VoiceOver, timing, gate,
parity/superiority, hardware-GPU, quiet-host, and release claims are not
observations of this proof.

Two independent simulator launches were validated repeat-identically with
observation checksum `fnv1a64:404225164164305194` and repeat digest
`fnv1a64:15118638128340577010`. Raw `ios-ime-run1.json`, `ios-ime-run2.json`,
and finalized `ios-ime.json` were byte-identical at SHA-256
`765e9697508b9a62a01941c5534ee746117bdda922e555f17f785f60f9b02e36`;
canonicalized bytes matched at SHA-256
`67d3842e7d5391597dbda05fde19268be1aca2ae43c0461afe73094818720818`, with
`rawBytesIdentical` and `canonicalIdentical` both `true`. The validated pass
boundary is
`ios-hosted-simulator-sun-uikit-text-input-ime-bridge-in-process-composition-not-system-keyboard-not-external-ime-not-physical-device-L3`.
The fail-closed honest-skip branch records `status: skipped` with a bounded
reason and null observation/checksum under
`ios-uikit-text-input-ime-runtime-not-observed-on-host`; missing UIKit runtime
or bridge prerequisites never yield a fabricated pass.

This observation covers only an in-process UIKit `UITextInput` responder and
Sun bridge composition transaction in a booted hosted simulator. It does not
claim system-keyboard or external input-method delivery, VoiceOver, OS keyboard
focus, candidate-window UI rendering, physical-device L3, timing, ADR 0084
gate pass, full mobile input parity, competitor parity/superiority, hardware
GPU, quiet host, or release approval. Android has only the bounded partial
InputConnection/EditorInfo adapter and in-process composition proof route;
HarmonyOS mobile IME bridges remain absent.

### PR #188 CI run history

The proof recorded above for run `53208989464` at head
`0629b3e886f60a9d073a2ff1ee96a6db98083f90` is earlier pre-final evidence.
Two subsequent fresh-base PR #188 runs were recorded; the final code head
differed from the prior run only by removal of trailing blank lines in six
`scripts/ime-ios/*.mjs` files.

Prior run `53215080233` at head
`729b171172df0fbc5248e533accda23adad53e2a` was created
`2027-01-01T23:17:18Z` and completed `2027-01-01T23:37:41Z` with conclusion
`success`. All six jobs passed: Android job `164792546368`
(`23:17:21Z`-`23:37:41Z`), HarmonyOS job `164792546260`
(`23:17:21Z`-`23:19:03Z`), Linux job `164792546364`
(`23:17:20Z`-`23:21:57Z`), Windows job `164792546373`
(`23:17:21Z`-`23:22:16Z`), macOS job `164792546445`
(`23:17:20Z`-`23:18:45Z`), and iOS job `164792546072`
(`23:17:24Z`-`23:25:11Z`). The iOS job uploaded
`moui-sun-ios-ime-evidence` artifact ID `18431552213` (size `5362` bytes,
created `2027-01-01T23:24:32Z`) with API digest and downloaded-zip SHA-256
both `sha256:99ca0ee3c488b53cb7fa152b5772906bf84f3da0db18853684bb62a92d3e9844`,
and `moui-sun-ios-proof` artifact ID `18431327703` (size `3377884` bytes,
created `2027-01-01T23:24:31Z`) with matching API/downloaded-zip SHA-256
`sha256:5d07155f5eb595c7563ff594883d8e506da79b7a0b11945ee9b73177a82b1da0`.
The iOS runtime and proof facts repeated those recorded above: Xcode `26.6` /
iPhoneSimulator `26.5`, `arm64-apple-ios15.0-simulator`, the included
`ios_uikit_ime.o` object and excluded `sun_ios_ime_unavailable.o` object,
runtime `com.apple.CoreSimulator.SimRuntime.iOS-26-2` / iPhone 16e UDID
`9BCEBB3C-0C28-41F3-AB47-A863C2F4A483` / iOS `26.2`, two launch statuses `0`,
observation checksum `fnv1a64:404225164164305194`, repeat digest
`fnv1a64:15118638128340577010`, raw/finalized SHA-256
`765e9697508b9a62a01941c5534ee746117bdda922e555f17f785f60f9b02e36`,
canonical SHA-256
`67d3842e7d5391597dbda05fde19268be1aca2ae43c0461afe73094818720818`,
zero callback errors, zero retained/disposed handles and objects, and the
unchanged CPU/CoreText, capability, and accessibility proof outputs. Honest
SKIPs in that six-green run included the Android managed-emulator
`900s` software-emulation timeout, HarmonyOS `OHOS_NDK_HOME` unavailable,
Linux GTK runtime unavailable, macOS native input-method session unavailable,
and Windows native runtime unavailable.

Final exact-head run `53218252583` at head
`f9459953729db1486705a4be40c34f3eade6a119` was created
`2027-01-01T23:45:30Z` and completed `2027-01-02T00:10:06Z` with overall
conclusion `failure`; it is not six-green. iOS job `164802574052` passed
(`23:45:35Z`-`23:52:33Z`), HarmonyOS job `164802573814` passed
(`23:45:33Z`-`00:10:06Z`), Linux job `164802573987` passed
(`23:45:33Z`-`23:50:14Z`), and Windows job `164802574003` passed
(`23:45:33Z`-`23:49:07Z`). Android job `164802574091` failed
(`23:45:33Z`-`23:46:49Z`) at step 9 `Install Android NDK and platform tools`
(`23:46:38Z`-`23:46:45Z`) because preparing SDK package Android Emulator
reported `Error on ZipFile unknown archive`, an infrastructure failure before
Android evidence ran. macOS job `164802574271` failed
(`23:45:36Z`-`23:49:52Z`) at step 29 `Run macOS Sun host smokes`
(`23:47:53Z`-`23:49:40Z`) because the pre-existing drag smoke reported `MoUI
macOS drag smoke focus retention failed: smoke did not complete within 95123
ms (attempts=3 active=1 primary_found=1 primary_visible=1 primary_key=1
key_granted=1 focus_losses=0 reacquisitions=0 diagnostics_suppressed=0)` and
missing recorded frames; its core, CoreText, accessibility, IME, and Metal
smoke checks passed.

The final-head iOS job uploaded `moui-sun-ios-ime-evidence` artifact ID
`18433830617` (size `5362` bytes, created `2027-01-01T23:51:51Z`) with API
digest and downloaded-zip SHA-256 both
`sha256:49431f83a63d5127f2a61b617bb94de0eaebbfc44331fb1fa0475e7eca0ea82c`,
and `moui-sun-ios-proof` artifact ID `18432869563` (size `3377864` bytes,
created `2027-01-01T23:51:46Z`) with matching API/downloaded-zip SHA-256
`sha256:3c773408dfe356d9dca438ef73d426913f8b1a207fed87e5639696f90bed3092`.
The build, runtime, composition, anchor, checksums, repeat identity, cleanup,
and preserved CPU/CoreText, capability (`13 observed / 4 partial / 0
unsupported / 0 skipped`), and accessibility proof facts were identical to
the prior run described above. Explicit SKIPs in this run covered HarmonyOS
build toolchain (`OHOS_NDK_HOME` not set), Linux native IME probe (no display
server or usable GTK IM-context runtime), macOS native IME (no input-method
session/composition observed) and external IME probe (AppKit window/key
responder/NSTextInputContext could not be activated), and Windows native IME
probe (Win32 IMM32/User32 system DLL unavailable) plus IMM32 composition (the
active TSF Microsoft IME has no legacy IMM32 module and external focus/key
injection is unavailable). None of these SKIPs or the Android infrastructure
failure provides iOS simulator evidence.

The final PR state remains open and unmerged. No validation was lowered, no
job was rerun or cancelled, no force-push or revert was issued, and no
system-keyboard/external-IME delivery, candidate-window UI rendering,
VoiceOver, OS keyboard focus, physical-device L3, timing, ADR 0084 gate pass,
competitor parity/superiority, hardware GPU, quiet host, full mobile input
parity, or release approval is claimed. Android has only the bounded partial
InputConnection/EditorInfo adapter and in-process composition proof route
described below, while HarmonyOS mobile IME bridges remain absent,
accessibility remains partial, `inputIme` remains partial, and `inputImage`
remains partial.

## Evidence boundary

The competitive matrix keeps `inputIme` **partial**, and the maturity scorecard
keeps `inputImage` **partial**. This evidence covers the portable core, shared
pure-C engine, checked-in desktop adapter packages and build routes,
deterministic seam/proof reports, explicit SKIP handling, the bounded macOS
fixture-hosted composition-visual markers, the bounded 2026-12-30 Python GI
GTK3/IBus Xvfb/private-DBus composition observation, the bounded 2026-12-30
Sun Linux C-shim GTK3 IM-context/IBus Xvfb/private D-Bus composition
observation, plus the bounded fail-closed Windows hidden-window IMM32
TSF-only prerequisite SKIP that observed a real HWND/HIMC, Sun shim
dispatch/mapping/disposal and cleanup, external layout/TSF enumeration with
explicit SKIP, while OS composition readback was empty on a TSF Microsoft IME
with no legacy IMM32 IME module, and the bounded 2027-01-01 iOS UIKit
`UITextInput` in-process simulator bridge composition proof. It does not claim:

- real Windows IMM32 or TSF input-method composition observed at runtime; the
  Windows hidden-window probe's OS composition readback returned empty (`0`
  UTF-16 units) on a TSF-only Microsoft IME with no legacy IMM32 IME module
  (`ImmGetIMEFileNameW` empty, `loadedImeLayoutCount=0`), so it emitted an
  explicit prerequisite SKIP at `windows-composition-ime` rather than a pass;
- an external macOS input-method session or candidate-window UI rendering
  (including IBus candidate UI);
- physical-desktop L3 presentation or composition evidence;
- system-keyboard or external input-method delivery, VoiceOver, OS keyboard
  focus, candidate-window UI rendering, physical-device L3, timing, ADR 0084
  gate pass, or full mobile input parity for iOS;
- full IME/GTK parity, full cross-platform parity, or any promotion of the 17
  parity capability cells; or
- mobile IME bridges for HarmonyOS; Android has only the bounded partial
  InputConnection/EditorInfo adapter and in-process composition proof route
  described below, and iOS has only the bounded in-process UIKit `UITextInput`
  simulator bridge described in the iOS row. Full Android/iOS
  system-keyboard or external input-method delivery, candidate-window UI,
  physical-device/emulator hardware-GPU claims, full mobile input parity,
  timing, gate pass, or superiority remain unclaimed.

The bounded Linux C-shim observation covers only the Sun shim's own
`GtkIMContext` under Xvfb and a private D-Bus session; it does not substitute
for an external macOS/Windows IME session, candidate-window UI, or a
physical-desktop L3 observation.

Compile/link, mapping tables, deterministic seams, native API availability
probes, and API-only HWND/HIMC/shim dispatch observations are never counted as
platform IME runtime composition. Missing SDKs, input methods, or
display-server sessions must emit an explicit `SKIP:` reason.

On Android, `moui_sun_renderer/input/ime/android` adds a bounded partial
Sun-owned `InputConnection`/`EditorInfo` host adapter (MoonBit adapter, C/JNI
ABI shim, Java bridge, portable native-stub fallback) over the shared IME core
and pure-C host engine. The engine adds Android platform code `5` and raw
callback codes `400`–`410` without changing macOS, Windows, or Linux mappings;
iOS UIKit uses shared platform code `4`; Android uses code `5`, so the
concurrent platform-code reconciliation is resolved. The adapter maps `setComposingText`,
`commitText`, `finishComposingText`, `setComposingRegion`, `setSelection`,
`deleteSurroundingText`, `getTextBeforeCursor`, `getTextAfterCursor`,
`getSelectedText`, and `getCursorCapsMode`, plus `EditorInfo` initial-selection/
input-type/ime-option facts, into normalized start/update/commit/cancel/
end-composition/selected-range events and validates ranges, buffers, and stale
revisions through the shared engine. Candidate/caret anchor geometry is
recorded only from a bounded probe-supplied anchor or reported absent;
`requestCursorUpdates` and system IME cursor-anchor callbacks remain outside
this bridge. `NativeReady` means the Android classes/JNI probe succeeded and
bridge allocation completed only, never observed composition or a real keyboard
IME.

The managed-emulator proof route adds an additive in-process Android
composition proof that instantiates a real `EditText`/`TextView` with an
`Editable` and an actual Android `InputConnection` from
`onCreateInputConnection(EditorInfo)`, attaches the Sun bridge, and drives a
bounded composition transaction through the bridge's `InputConnection` surface,
checking real Android text/composing/selection state, mapped statuses, and
cleanup. A Node runner/validator/schema under `scripts/ime-android/` fails
closed on missing/malformed/partial/duplicate/failed runs, wrong checksums or
repeat identity, false claims, missing cleanup, or a pass with null
observations, and validates two independent emulator runs. The declared pass
boundary, only when both validated runs pass repeat-identically with observed
bridge/composition facts and zero-retained cleanup, is
`android-emulator-software-tcg-sun-inputconnection-ime-bridge-in-process-composition-not-system-keyboard-not-external-ime-not-physical-device-L3`.
The honest skip boundary when Android runtime or bridge prerequisites are
unavailable is `android-inputconnection-ime-runtime-not-observed-on-host`, with
an explicit fail-closed `status: skipped`, bounded reason, null observation/
checksum, and exact stage. Both boundaries exclude system keyboard/external IME
delivery, candidate-window UI rendering, physical-device/emulator hardware-GPU
claims, timing, gate pass, superiority, and full mobile input parity;
software-TCG acceleration is not physical hardware. Local Linux checks cover
deterministic seams, portable fallback, raw mapping, validation, and cleanup
only and honestly SKIP Android runtime; no Android emulator/JNI runtime result
is claimed locally.

## Remaining platform routes

| Platform | Route checked in | Current status |
| --- | --- | --- |
| macOS | `NSTextInputClient` adapter, build route, existing fixture smoke, strict smoke wrapper, bounded AppKit external input-method probe attempt | Partial; historical pre-final PR #36 CI run 50618941578 macOS job 156195088591 observed build/link and fixture smoke pass with required AppKit markers and composition visual marker under `behavior-evidence-not-physical-desktop-L3`; the external probe (`scripts/ime-macos/macos-external-ime-probe.mm` + Node runner + strict validator, macOS CI double-run) attempts a real TIS-selected composition transaction through `interpretKeyEvents:` and emits an explicit prerequisite `SKIP:` when no composition-capable source or callback evidence exists, so no external input-method session, candidate UI rendering, or physical-desktop L3 is claimed until a validated passed pair is recorded from the macOS CI job |
| Windows | IMM32/WndProc adapter, MSVC build route, deterministic seam, bounded hidden-window IMM32 probe | Partial; historical pre-final PR #36 CI run 50618941578 Windows job 156195089218 observed build/link and deterministic seams while the runtime API probe explicitly skipped (Win32 IMM32/User32 DLL unavailable to probe); PR #115 CI run 52706048665 Windows job 163116753110 at head 4b157a7e and artifact 18222721264 observed a real hidden HWND/HIMC, Sun shim attach/dispatch/mapping/disposal and zero-leak cleanup across two independent double-run invocations, with repeat-identical checksum `cb31e59a9122848c84ce17786a57e24c12146206f1047a3ae1e34137f392f6cd`; `ImmSetCompositionStringW` returned true for `é` but `ImmGetCompositionStringW(GCS_COMPSTR)` read back `""` (`0` UTF-16 units, cursor `0`) while external enumeration found current KLID `00000411` (`ImmIsIME=true`, `ImmGetIMEFileNameW=""`), `loadedImeLayoutCount=0`, and one active TSF `Microsoft IME` profile, so the run failed closed as an honest prerequisite SKIP at `windows-composition-ime`, with external present-but-no-deterministic-focus/key-injection SKIP; no Windows runtime composition, external IME/TSF session, candidate UI, physical-desktop L3, or full parity is claimed |
| Linux | GTK3 IM context adapter, system GTK/GLib build route, deterministic seam, bounded Python GI GTK3/IBus private-session probe, bounded Sun C-shim GTK3 IM-context/IBus probe | Partial; historical pre-final PR #36 CI run 50618941578 Linux job 156195088929 observed build/link and deterministic seams while the runtime API probe explicitly skipped (GTK initialization failed: no display server or usable GTK IM context runtime available); the bounded 2026-12-30 Python GI probe observed a real GTK3 IM-context + IBus simple-engine preedit/commit/cancel transaction under Xvfb/private D-Bus (checksum `8d53c3246b76d6159c10d890b76b54c9c28cab923c41f6979949376ff9746ee7`); the bounded 2026-12-30 C-shim probe in PR CI run `52712164667` Linux job `163136865138` (artifact `18223719921`) drove the Sun C shim's own `GtkIMContext` via its probe-only context/state hooks and `moui_linux_ime_native_reset` through real X11 key events and IBus `Simple` engine in four private sessions with preedit/commit/entry changes, Escape/reset cancel without committing, mapped shim statuses, identical observations checksum `c284351f32cd6dc8e5d25835cfa40f60ae578edd9b5fd02171936e6e4323abac`, and complete cleanup; candidate UI, physical-desktop L3, external macOS/Windows sessions, mobile input parity, timing, gate pass, superiority, and full IME/GTK parity remain unobserved |
| iOS | `UITextInput` adapter, Objective-C++ UIKit bridge, portable unavailable stub, iOS simulator build/proof route, Node runner/validator/schema | Partial; PR #188 code-head CI run `53208989464` iOS job `164773307114` at head `0629b3e886f60a9d073a2ff1ee96a6db98083f90` compiled `imeBridgeObject` with Xcode `26.6`/iPhoneSimulator `26.5` for `arm64-apple-ios15.0-simulator`, excluded `sun_ios_ime_unavailable.o` from the simulator archive, and validated two repeat-identical in-process proof runs on `com.apple.CoreSimulator.SimRuntime.iOS-26-2` / `iPhone 16e` with observation checksum `fnv1a64:404225164164305194`, repeat digest `fnv1a64:15118638128340577010`, zero retained/disposed handles and objects, zero callback/cleanup errors, adapter/bridge create-dispose-attach-detach lifecycle, shared engine platform code `4`, `UITextInput` responder conformance `true`, marked/preedit/commit/cancel/insertText/unmark facts, selection/marked queries, geometry/anchor queries, candidate UI not rendered, and artifact `moui-sun-ios-ime-evidence` ID `18429497990` with matching API/downloaded-zip SHA-256 `b1096f0d7816b9ca5b4b85e6e52c6536e31f9ac6cdc0e64c074b403764debbfc`; pass boundary `ios-hosted-simulator-sun-uikit-text-input-ime-bridge-in-process-composition-not-system-keyboard-not-external-ime-not-physical-device-L3`, honest-skip boundary `ios-uikit-text-input-ime-runtime-not-observed-on-host`; this is in-process simulator protocol composition only, not system keyboard/external IME delivery, VoiceOver, candidate-window UI, OS keyboard focus, physical-device L3, timing, gate pass, full mobile parity, or superiority |
| Android | `moui_sun_renderer/input/ime/android` InputConnection/EditorInfo adapter, C/JNI ABI shim, Java bridge, portable native-stub fallback, additive in-process emulator composition proof Activity, Node runner/validator/schema | Partial; bounded adapter and proof seam are present; declared pass boundary `android-emulator-software-tcg-sun-inputconnection-ime-bridge-in-process-composition-not-system-keyboard-not-external-ime-not-physical-device-L3` requires two repeat-identical validated managed-emulator runs with observed bridge/composition facts and zero-retained cleanup, while the honest skip boundary `android-inputconnection-ime-runtime-not-observed-on-host` applies when Android runtime or bridge prerequisites are unavailable; local Linux Android runtime checks are honest SKIP and no Android runtime composition, system keyboard/external IME delivery, candidate-window UI, physical-device/emulator hardware-GPU claim, timing, gate pass, superiority, or full mobile parity is claimed |
| HarmonyOS | None | Mobile IME bridge absent |

The matrix, parity cells, and capability statuses remain unchanged; `inputIme`
and scorecard `inputImage` stay `partial`. The bounded Linux observations, the
Windows prerequisite SKIP, the bounded iOS in-process UIKit `UITextInput`
simulator observation, and the bounded Android adapter/proof route do not
promote a full parity cell. Promotion of `inputIme` or any capability cell
requires broader observed platform composition evidence with the corresponding
host route, input method, and anchor/commit behavior; a compiled shim,
API-only HWND/HIMC/shim observation, deterministic report, or in-process
simulator protocol responder is not a system-keyboard, external-IME,
candidate-UI, or physical-device claim. Likewise, the bounded Android
adapter/proof route does not claim system keyboard/external IME delivery,
candidate-window UI, physical-device/emulator hardware-GPU, timing, gate pass,
superiority, or full mobile input parity, and keeps `inputIme` partial.
