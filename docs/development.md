# Development

## Checks

Needs Node 24 and pnpm.

```sh
pnpm install
node --run check
```

`node --run check` checks formatting, lints, typechecks, builds the islands into `src/ui/`, and runs the tests; `node --run fmt` applies the formatting. `node --run build` builds the islands only.

## Load the plugin in NOTREcode

`notre config set plugins.directories '["/absolute/path/to/device-cockpit/src"]'` replaces the whole list, so keep the folders already in it and add this one; do not use `notre config unset plugins.directories`, which removes the list. The setting lives in `<NOTRECODE_HOME>/config.json`. Point it at the clone's `src` folder: it holds `device-cockpit.plugin.ts` and the built `ui/` folder.

The plugin loads with the default `plugins.imports` setting (`file`): a reload re-imports only the plugin file, so changed helper files and rebuilt views need a NOTREcode restart. `plugins.imports: "closure"` is optional; it reloads changed helper files and rebuilt views of `src/ui/` without a restart. NOTREcode's page loads plugin views as prebuilt islands through `ui.module`, and the plugin serves its `ui/` folder with `serveUiFolder`.

For screen work without a simulator, emulator or phone, point `plugins.directories` at a copy of this repository without `node_modules`: its root holds `fake-device-cockpit.plugin.ts`, which runs the same plugin over a fake device service (invented devices, settings and state, H.264/JPEG fixtures). Copying without `node_modules` matters because NOTREcode writes its `@notrecode/*` shims into the plugin directory's `node_modules`, and the sources under `src/` only find them as a descendant. Nothing in the real entry can switch the fake on. See `test/README.md`.

## Data, settings and isolation

The plugin keeps everything in `<NOTRECODE_HOME>/plugins/device-cockpit/data`: `settings/settings.json`, `tools/` (`expo-device-hub-0.26.1`, `agent-device-0.22.0`, and the Android phone helper inside the hub), `npm-home/`, `npm-cache/`, `hub/` and `agent/`. Directories are created mode `0700` and files `0600`; anything in it is readable by the same user. Settings are saved atomically.

`useDevices` and `agentAccess` default to `false`; `autoShowFloating` defaults to `true`. Turning `useDevices` off clears agent access and drops allowed per-project overrides (denied overrides stay), ends live streams and agent sessions, and stops the hub; running simulators and emulators are left alone. The hub reads the Android SDK and `ffmpeg` when it starts. The floating preview's place and open device are per thread in the browser tab's `sessionStorage`.

Installing Device Cockpit as an isolated plugin is not supported: isolated plugins cannot run in-page Effect UI islands (they get a `Frame` only) and its agent tools need `CurrentInvocation`'s caller identity and thread scope.

## Outside tools and downloads

`src/server/device-tool-packages/` holds pinned manifests and lock files for `expo-device-hub` 0.26.1 (MIT) and `agent-device` 0.22.0 (MIT). They are installed with `npm ci --ignore-scripts --no-audit --no-fund` from the npm registry after the person confirms in Device setup. The Android phone helper (`scrcpy-server` 4.0, Apache-2.0) is downloaded from the Genymobile/scrcpy GitHub release after its own consent, checked against the fixed SHA-256 in `src/domain/device-tools.ts` (and `device-tool-packages/README.md`), and put inside the hub package. The hub never fetches the phone helper itself; there is a test for that.

`agent-device` starts its daemon on `127.0.0.1` (`AGENT_DEVICE_DAEMON_SERVER_MODE=http`) under `<dataDir>/agent`, with `AGENT_DEVICE_NO_UPDATE_NOTIFIER=1`. A preload guard checks any download of `agent-device-ios-local-runner-0.22.0.tar.gz` against the recorded SHA-256 in `src/domain/agent-ios-helper.ts`, records the received digest in `<dataDir>/agent/ios-helper-received.json`, and refuses a changed file. When no matching release artifact is used, agent-device builds its XCTest runner with Xcode on first iOS use, which can take a few minutes.

To attach `device.screenshot` pictures directly to the next model step, set `artifacts.toolAttachments` to the complete list `["artifacts.put", "artifacts.get", "artifacts.list", "tweets.context", "animations.frames", "device.screenshot"]` (that setting replaces the default list, which is the same list without `device.screenshot`).

## Live view and keyboard

The hub is started with `--port 0 --host 127.0.0.1 --require-token --hide-sidebar --hide-boot-device`. It sends H.264 decoder and key frames only when a stream starts, not periodically; if a frame is lost the page waits one second (`LIVE_KEY_WAIT_MS`) for a key and then reconnects. A slow viewer whose queue overflows ends with `stream-failed` and reconnects without touching another viewer. Streams last 60 seconds (`LIVE_STREAM_MAX_MS`); the page renews its ticket before the end and re-sends held input (a held drag keeps its finger). Two viewers of one device are independent, so closing one panel leaves the other running. iOS falls back to JPEG when WebCodecs is unavailable or the decoder fails; Android live view is H.264 only and rejects JPEG. WebCodecs is available only in a secure context (localhost or HTTPS), so on a plain HTTP page from another machine Android has no live view while iOS uses JPEG. 3D view needs WebGL and H.264 and is disabled while the accessibility overlay is on (`src/domain/device-3d.ts`).

On iOS, the Simulator's keyboard layout is read once when the device opens (first entry of `AppleKeyboards`, else the first language). French AZERTY uses the French key table; any other layout sends physical key positions and the Simulator's layout applies. Only US and French layouts are mapped; a layout change inside iOS needs the device opened again, and the first configured keyboard is used. On French, characters that need a dead key then Space are sent as that pair; a single accented letter built from one base letter and one mark is sent as the dead key then the base key; other dead-key combinations are not composed. Android types characters by meaning, and pasted text is split at 300 UTF-8 bytes (at most 64 chunks).

## Agents

The four agent tools are `device.list`, `device.open`, `device.screenshot` and `device.close` (`device_*` in MCP). The server refuses them when devices are off, agent access is off, or the project choice is off, and hides them live. `device.open` returns a bound `agent-device` launcher that adds `--platform`, the device id, config and session; `agent-device` runs only on `127.0.0.1` and its cloud/auth commands are disabled. `device.screenshot` stores the PNG through `artifacts.put` and returns its artifact URI, workspace path and dimensions. **Agents can use devices** stops normal agent use only; it is not a security lock.

## Android emulators

Android emulator video needs `ffmpeg` with libx264 (searched on `PATH`, in `/opt/homebrew/bin`, in `/usr/local/bin`, or set `SERVE_EMU_FFMPEG`). Older Android emulators that refuse the `-no-metrics` option are handled on macOS and Linux with a small shim folder under `<dataDir>/hub/android-sdk` (`emulator` and `avdmanager` wrappers); nothing is written in the Android SDK, and their camera shows no hub picture (`SERVE_EMU_CAMERA_DIR` points at an empty file). On Windows the emulator must be updated in Android Studio's SDK Manager.
