# Device Cockpit

A [NOTREcode](https://github.com/astahmer/NOTREcode) plugin that shows iOS simulators, Android emulators and connected
Android phones live beside a NOTREcode thread, and lets agents drive them when allowed. Each thread gets its own
**Device** panel, opened from the thread header or the palette, drawn with [Effect UI](https://github.com/Effect-TS/ui)
and [YumCSS](https://github.com/astahmer/yumcss).

## State

Shared contracts, pure domain functions, thin page operation handlers and a fake device service live under `src/`. The
shipped entry `src/device-cockpit.plugin.ts` still provides the off service: it discovers, starts and drives no device.
The server, platform and screen chunks build on these contracts. Turning on **Agents can use devices** stops normal agent
use through the tools, but it is not a security lock: an agent with a free shell on this machine can get around it.

A second entry, `test/fake-device-cockpit.plugin.ts`, uses the fake device service (three invented iOS simulators, two
invented Android devices, one of them physical, a real H.264 test pattern and a JPEG fallback) so every screen can be
tried in an isolated NOTREcode without a simulator, emulator or phone. Nothing in the shipped entry can switch the fake
on.

## Build and load

```sh
pnpm install
node --run check
```

`node --run check` formats, lints, typechecks, builds the island into `src/ui/`, and runs the tests.

To try it in NOTREcode:

```sh
node --run build
notre config set plugins.directories '["/absolute/path/to/device-cockpit/src"]'
notre plugins list device-cockpit    # shows the shipped plugin with the off service
```

For the fake entry point `plugins.directories` at `/absolute/path/to/device-cockpit/test` instead. Open **Device** beside
a thread from the thread header or the palette. `features.json` lists the features with the operations they use and the
tests that prove them.
