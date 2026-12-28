# Device Cockpit

A NOTREcode plugin built with Effect, Effect UI and YumCSS. `node --run check` must pass before you are done: it runs
the formatter, lint, typecheck, island build and tests, and the tests enforce this repository's rules.

The read-only copies under `repos/` are the exact upstream trees at the versions `package.json` installs. Update one
only when its dependency changes: bump `package.json`, replace that copy with the matching upstream tree, and update its
recorded split commit and tree hash in `scripts/vendored-repos.test.ts`.
