# Sun lab tooling

- `capabilities/` is a MoonBit test package that checks
  `sun_feature_capabilities()` against the catalog owned by this repository.
- `validate-release-closure.mjs` checks the release catalog, workspace
  members, module metadata, pinned base, and the no-publish boundary.
- `check-sibling-mo-ui.mjs` fails with setup instructions when the relative
  `../MoUI` checkout is missing or the wrong commit is used.

Run them from the repository root:

```sh
moon test tools/capabilities --target native
node tools/validate-release-closure.mjs
node scripts/check-sibling-mo-ui.mjs --require-pinned
```
