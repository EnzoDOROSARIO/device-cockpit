# Device Cockpit

A [NOTREcode](https://github.com/astahmer/NOTREcode) plugin that will show iOS simulators, Android emulators and
connected Android phones live beside a NOTREcode thread, and let agents drive them when allowed. Each thread gets its own
**Device** panel, opened from the thread header or the palette, drawn with [Effect UI](https://github.com/Effect-TS/ui)
and [YumCSS](https://github.com/astahmer/yumcss).

## State

Shared contracts, pure domain functions, thin page operation handlers and a fake device service live under `src/`. The
shipped entry `src/device-cockpit.plugin.ts` builds the real device service: tool installs from the locked package files
under `src/server/device-tool-packages/` (after the person's yes), the local hub process, in-memory sessions, live
tickets and viewers, atomic settings in the plugin data folder, and the configured platform services. The real iOS and
Android platform layers are plugged in as `DevicePlatformIos` and `DevicePlatformAndroid` services, and the real agent
command layer as `AgentCommands`. Turning off **Agents can use devices** stops normal agent use through the tools, but it
is not a security lock: an agent with a free shell on this machine can get around it. The real parts are built by the
layers `layerRealDeviceTools`, `layerRealDeviceHub` and `layerRealDeviceService`.

A real trial on 2026-12-28 installed `expo-device-hub@0.26.1` and `agent-device@0.22.0` into a temporary home, started
the hub and read the iOS simulator list (`/api/devices`) without starting any simulator, then stopped the hub. The
received integrity values and the checksum source for the Android phone helper are recorded in
`src/server/device-tool-packages/README.md`.

A second entry, `fake-device-cockpit.plugin.ts`, uses the fake device service (three invented iOS simulators, two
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
notre plugins list device-cockpit    # shows the shipped plugin with the real device service
```

Open **Device** beside a thread from the thread header or the palette. `features.json` lists the one feature with the
operations it uses and the tests that prove it.

Installing Device Cockpit as an isolated plugin is not supported: an isolated plugin process receives no caller identity
or thread scope, so agent-access refusals would fail open and commands could not be bound to a thread.

The plugin installs and runs two outside tools on this machine after the person agrees: `expo-device-hub` 0.26.1 (MIT,
<https://github.com/expo/expo-device-hub/tree/main/packages/expo-device-hub>), which discovers, starts, stops and streams
iOS Simulators and Android Emulators, and `agent-device` 0.22.0 (MIT,
<https://github.com/callstack/agent-device>), which drives app UI, accessibility snapshots and screenshots. Their
licences and bundled notices are in `THIRD_PARTY_NOTICES.md`.
