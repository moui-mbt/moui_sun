# Sun lab tooling

- `capabilities/` is a MoonBit test package that checks
  `sun_feature_capabilities()` against the catalog owned by this repository.
- `validate-release-closure.mjs` checks the release catalog, workspace
  members, module metadata, the exact vendored MoUI base dependency, and the
  no-publish boundary. It rejects sibling workspace members, commit pins,
  Skia workspace members, and Skia resolution in the production runtime
  closure. Non-workspace vendor modules are treated as source-only and are not
  scanned as production dependencies.
- `validate-release-closure.test.mjs` tests the validator and the checked-in
  release closure.

Run them from the repository root:

```sh
moon update
moon test tools/capabilities --target native
node --test tools/validate-release-closure.test.mjs
node tools/validate-release-closure.mjs
```

The example and benchmark directories are not workspace members because their
MoUI example modules are not selected by the default workspace. See the
repository README and `vendor/MoUI/VENDOR.md` for the vendor and workspace
boundary.
