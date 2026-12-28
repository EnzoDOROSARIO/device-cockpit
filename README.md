# Device Cockpit

A [NOTREcode](https://github.com/astahmer/NOTREcode) plugin that will show iOS simulators, Android emulators and
connected Android phones live beside a NOTREcode thread, and let agents drive them when allowed. Each thread gets its own
**Device** panel, opened from the thread header or the palette, drawn with [Effect UI](https://github.com/Effect-TS/ui)
and [YumCSS](https://github.com/astahmer/yumcss).

## State

Being built. This frame has one query operation, `deviceCockpit.service.status`, which answers `{ state: 'off' }` through
an Effect service. The Device panel shows that service status and its empty state; it does not discover, start or drive
any device yet. No simulator, emulator or phone is touched.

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
notre plugins list device-cockpit    # shows the loaded plugin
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
