# Sun lab tooling

- `capabilities/` is a MoonBit test package that checks
  `sun_feature_capabilities()` against the catalog owned by this repository.
- `validate-release-closure.mjs` checks the release catalog, workspace
  members, module metadata, the exact registry MoUI base dependency, and the
  no-publish boundary. It rejects sibling workspace members, commit pins,
  Skia workspace members, and Skia resolution in the production runtime
  closure.
- `validate-release-closure.test.mjs` tests the validator and the checked-in
  release closure.
- `validate-release-readiness.mjs` checks changelog/version consistency,
  release documentation, the exact `wzzc-dev/moui@0.11.2` base dependency,
  the exact root workspace, forbidden runtime dependencies, and the
  machine-readable maturity scorecard.
- `validate-release-readiness.test.mjs` tests the readiness checks and
  checked-in status values.

Run them from the repository root:

```sh
moon update
moon test tools/capabilities --target native
node --test tools/validate-release-closure.test.mjs
node tools/validate-release-closure.mjs
node --test tools/validate-release-readiness.test.mjs
node tools/validate-release-readiness.mjs
scripts/check-release.sh --quick
```

The example and benchmark directories are not workspace members because their
MoUI example modules are not selected by the default workspace. See the
repository README, `CHANGELOG.md`, `docs/releases/`, and
`docs/compatibility.md` for the registry, workspace, and release boundary.
