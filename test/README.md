# Fake device plugin

`../fake-device-cockpit.plugin.ts` runs Device Cockpit over the fake service (invented devices, invented settings and
state, the H.264/JPEG fixtures) for trying screens in an isolated NOTREcode without a simulator, emulator or phone.
Point `plugins.directories` at this repository root, not at `test/`: NOTREcode writes its `@notrecode/*` shims into the
plugin directory's `node_modules`, and the sources under `src/` only find them when that directory is their ancestor.

```sh
NOTRECODE_HOME=/tmp/device-cockpit-fake notre serve --port 17600
```

with `plugins.directories` set to the absolute repository path in that home's `config.json`. The shipped entry
`../src/device-cockpit.plugin.ts` is the off service and never loads this fake.
