# Sun accessibility core

Sun accessibility is currently **partial**. The repository contains a portable
semantic-tree core, action and announcement policy, an immutable structural
diff, and a revisioned host-bridge contract with a deterministic mock. It does
not contain a native platform accessibility adapter, and no platform
accessibility inspector or screen reader has been observed. Those missing
platform routes are listed at the end of this document.

## Core model

The implementation lives in `moui_sun/accessibility`. It is part of the
existing `wzzc-dev/moui_sun` module, so no root `moon.work` member is needed.
The package reuses MoUI's `@core.Rect`, `@core.Point`, and the exact registry
dependency `wzzc-dev/moui@0.11.2` instead of introducing a parallel geometry or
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

## Executable evidence

The focused unit suite is `tests/accessibility`:

```sh
moon test moui_sun/accessibility --target native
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

## Evidence boundary

The matrix and scorecard record **partial**, not supported. The local evidence
covers the portable core, the mock host contract, and a reproducible proof. It
does not cover:

- a platform accessibility adapter or native tree publication;
- an accessibility-inspector observation on any platform;
- a real screen-reader run, announcement, focus event, or action round trip;
- platform-specific role/state mapping, event threading, or native node
  lifetimes; or
- screen-reader certification of any kind.

Do not promote an accessibility parity platform cell from this evidence.

## Remaining platform routes

These bridges are future work and are not observed:

| Platform | Expected bridge | Current status |
| --- | --- | --- |
| macOS | NSAccessibility | Not implemented or observed |
| Windows | UI Automation (UIA) | Not implemented or observed |
| Linux | AT-SPI | Not implemented or observed |
| iOS | UIKit accessibility | Not implemented or observed |
| Android | Android accessibility APIs | Not implemented or observed |
| HarmonyOS | ArkUI accessibility | Not implemented or observed |

Before claiming supported accessibility, a platform route needs a real adapter,
an observed accessibility-tree inspection, and an observed screen-reader
interaction that covers focus, actions, announcements, and state changes.
