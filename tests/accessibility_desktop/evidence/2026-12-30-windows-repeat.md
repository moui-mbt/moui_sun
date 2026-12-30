# Double-run repeat record: 2026-12-30 Windows UIA in-process provider query/invoke probe

PR CI run `52679872413` (Windows Sun lab job `163031105159`, head
`7eac8e903becd112b6bd9556b8578ae094930fc4`, base
`880de9fe0e1360e1be3cc4cc961d453b81406e75`, CI checkout test merge
`36fb4196083725dfd49a34f0f6da6dc61f94b23b`) ran the bounded Windows UIA probe
twice, with each invocation executing the compiled
`windows-uia-roundtrip-probe.exe` twice. All four reports passed with identical
normalized observations and FNV-1a64 checksum `13073673111437357295`. The
Windows job completed `success`; the full run completed `success`, with iOS
job `163031104941` also `success` (started `2026-12-30T04:38:52Z`, completed
`2026-12-30T04:43:30Z`).

The Windows accessibility build, seam, probe, and artifact-upload steps passed:

| Step | Started (UTC) | Completed (UTC) |
| --- | --- | --- |
| Build Windows UIA bridge and run deterministic host-engine test | `2026-12-30T04:35:59Z` | `2026-12-30T04:36:08Z` |
| Validate Windows accessibility build report | `2026-12-30T04:36:08Z` | `2026-12-30T04:36:09Z` |
| Run desktop accessibility seam tests and proof twice | `2026-12-30T04:36:09Z` | `2026-12-30T04:36:23Z` |
| Run Windows UIA in-process provider query/invoke probe twice and require repeat identity | `2026-12-30T04:36:23Z` | `2026-12-30T04:36:24Z` |
| Upload Windows UIA round-trip evidence | `2026-12-30T04:36:24Z` | `2026-12-30T04:36:25Z` |

The Windows Sun lab job started `2026-12-30T04:33:51Z` and completed
`2026-12-30T04:37:45Z`. Artifact
`moui-sun-windows-uia-roundtrip-evidence` (`18211775845`) contains the four
passed reports, summaries, and raw logs; artifact
`moui-sun-windows-accessibility-evidence` (`18211161988`) contains the build
report, deterministic host-engine test report (`209/209` checks), host proof
(`80/80` checks), seam test results (`18/18` tests), and the compiled bridge and
probe objects. The build report records compile/link success with system
libraries `UIAutomationCore.lib`, `OleAut32.lib`, `Ole32.lib`, `User32.lib`,
`Kernel32.lib`, `Version.lib`, and `Advapi32.lib`.

| | Invocation 1 | Invocation 2 |
| --- | --- | --- |
| Artifact directory | `windows-runtime-ci` | `windows-runtime-ci-repeat` |
| Checked-in reports | `2026-12-30-windows-ci-run1.json` + `2026-12-30-windows-ci-run2.json` | CI artifact pair, not checked in |
| Generated at (UTC) | `2026-12-30T04:36:23.591Z`, `2026-12-30T04:36:23.592Z` | `2026-12-30T04:36:23.810Z`, `2026-12-30T04:36:23.810Z` |
| Probe process IDs | `4696`, `7248` | `4576`, `4708` |
| Runs | 2 (`run-1`, `run-2`) | 2 (`run-1`, `run-2`) |
| Probe status | `passed` / `passed` | `passed` / `passed` |
| Normalized observations | identical | identical |
| FNV-1a64 checksum | `13073673111437357295` | `13073673111437357295` |
| Repeat stable | `true` | `true` |

Observed runtime identities were Windows Server 2022 Datacenter,
DisplayVersion `21H2`, version `10.0.20348`, build `20348.6019`, architecture
`x64`; COM initialized `true` in apartment `STA` with `CoInitializeEx` result
`S_OK`; `OleAut32.dll` loadable `true`, file version `6.2.20348.5866`, module
path `C:\Windows\System32\OLEAUT32.dll`; `UIAutomationCore.dll` loadable `true`,
file version `7.2.20348.3692`, product version `10.0.20348.3692`, module path
`C:\Windows\SYSTEM32\UIAutomationCore.dll`.

Provider property queries through the real COM provider objects returned
`S_OK` for every property and bounding rectangle:

| Node (engine role) | AutomationId | Name | ControlType | Enabled / focusable | Bounds |
| --- | --- | --- | --- | --- | --- |
| root (`dialog`) | `root` | `MoUI Sun UIA Probe` | `50032` | `true` / `true` | `[0,0,360,140]` |
| button (`button`) | `button.invoke` | `Activate probe` | `50000` | `true` / `true` | `[0,0,360,34]` |
| toggle (`toggle`) | `node.toggle` | `Probe toggle` | `50000` | `true` / `true` | `[0,40,360,28]` |
| value (`text_field`) | `node.value` | `Probe value` | `50004` | `true` / `true` | `[0,72,360,28]` |

`QueryInterface` returned `S_OK` for root fragment-root, fragment, and simple
interfaces; `E_NOINTERFACE` for button fragment-root plus `S_OK` for button
fragment, simple, and `IInvokeProvider`; `S_OK` for toggle `IToggleProvider`
and value `IValueProvider`. Fragment navigation returned `S_OK` with root first
child `button.invoke`, button next sibling `node.toggle`, toggle next sibling
`node.value`, toggle parent `root`, button/value fragment root `root`, and
value next sibling `null` (automationId `null`).

Pattern availability and invocation results were:

| Pattern | Id | Available / provider | HRESULTs | Observed effect |
| --- | --- | --- | --- | --- |
| Invoke | `10000` | available on button, provider returned | `GetPatternProvider S_OK`, `Invoke S_OK` | invoked `true` |
| Toggle | `10015` | available on toggle, provider returned | `GetPatternProvider S_OK`, `Toggle S_OK`, state queries `S_OK` | toggled `true`; state `Off` -> `Off` |
| Value | `10002` | available on value, provider returned | `GetPatternProvider S_OK`, `SetValue S_OK`, value queries `S_OK` | `SetValue("updated")` called; value `initial` -> `initial` |
| Invoke on root | `10000` | unavailable, provider `null` | `GetPatternProvider S_OK` | no provider returned |

The shared engine action queue changed from `0` records before invocation to
`1` after Invoke, `2` after Toggle, and `3` after SetValue, with final delta
`3`. The exact records were revision `1`, index `0` node `button.invoke` action
code `0` action name `invoke`; revision `1` index `1` node `node.toggle` action
code `2` action name `toggle`; and revision `1` index `2` node `node.value`
action code `3` action name `setValue` with `hasValue=true`, value `updated`.
Focus request count stayed `0` before and after (delta `0`), so no focus request
was enqueued. The portable tree stayed unchanged: revision `1` -> `1`, publish
count `1` -> `1`, node count `4` -> `4`, and before/after node snapshots were
identical. The pattern calls therefore recorded portable actions in the shared
engine queue without mutating the published tree; they did not assert OS focus,
host-HWND wiring, or screen-reader-visible state mutation.

Host boundary checks kept the host attachment absent: root and button
`get_HostRawElementProvider` returned `S_OK` with `null`; the host focus request
returned code `10`, was rejected, and reported the exact reason
`focus request was validated, but this bounded UIA provider has no attached host HWND and does not fabricate OS keyboard focus`.
No focus request was enqueued (`focusRequestsEnqueued=0`), `hostHwndAttached=false`,
and `osFocusDelivered=false`.

The checked-in pair passes:

```sh
node scripts/accessibility-desktop/validate-windows-uia-report.mjs \
  tests/accessibility_desktop/evidence/2026-12-30-windows-ci-run1.json \
  --repeat tests/accessibility_desktop/evidence/2026-12-30-windows-ci-run2.json
```

with `repeatStable=true`; the independent CI artifact pair also validates with
`repeatStable=true` and the same checksum. Evidence boundary:
`windows-uia-provider-in-process-query-invoke-not-uia-client-not-inspector-not-screen-reader-not-physical-desktop-L3`.
Flags observed in the reports were `platformAccessibilityRoundtripObserved=true`
and `uiaClientObserved=false`, `screenReaderObserved=false`,
`inspectorObserved=false`, `hostHwndAttached=false`, `osFocusDelivered=false`,
`physicalDesktopL3Observed=false`, `timingClaimed=false`,
`gatePassClaimed=false`, and `superiorityClaimed=false`.

This proves only a bounded in-process Windows UIA COM provider property,
fragment-navigation, typed-pattern, and shared-engine action-queue round trip
on the hosted Windows runner. It does not claim a separate UIA client,
accessibility inspector, screen-reader certification or interaction, host HWND,
OS focus delivery, announcement delivery, physical-desktop L3, timing, gate
pass, or superiority. `accessibility` remains **partial**.
