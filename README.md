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
