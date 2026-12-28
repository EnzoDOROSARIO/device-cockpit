# Fake device plugin

`../fake-device-cockpit.plugin.ts` runs Device Cockpit over the fake service (invented devices, invented settings and
state, the H.264/JPEG fixtures) for trying screens in an isolated NOTREcode without a simulator, emulator or phone.
Copy this repository, without `node_modules`, to a separate directory and point `plugins.directories` at that copy's
root: NOTREcode writes its `@notrecode/*` shims into the plugin directory's `node_modules`, and the sources under `src/`
only find them when that directory is their ancestor.

```sh
rsync -a --exclude node_modules ./ /tmp/device-cockpit-fake-repo/
NOTRECODE_HOME=/tmp/device-cockpit-fake notre serve --port 17600
```

with `plugins.directories` set to `["/tmp/device-cockpit-fake-repo"]` in that home's `config.json`. The repository root
folder loads the FAKE devices; the real plugin is loaded from `src/`.
