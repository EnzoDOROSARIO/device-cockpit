# Device Cockpit

A [NOTREcode](https://github.com/astahmer/NOTREcode) plugin that shows iOS Simulators and Android devices live beside a
NOTREcode thread and lets a person touch them. Each thread gets its own **Device** panel, opened from the **Device**
button in the thread header, drawn with [Effect UI](https://github.com/Effect-TS/ui) and [YumCSS](https://github.com/astahmer/yumcss).

## What it does today

- **First-use setup** with consent before every download: enable the device hub, check iOS Simulator and Android
  support, and choose whether agents may control devices. The hub and Android phone helper downloads show their
  package, source, size and destination; installing can be cancelled and retried. The progress bar has three steps and
  finishes with **Done**.
- **Device list**: iOS Simulators found by the hub and completed with `xcrun simctl`, and Android emulators and phones
  found by the hub, `adb` and `emulator -list-avds`, grouped by platform. Each row can be started/opened or stopped;
  **Refresh devices** and **Stop all devices** are there too.
- **Live screen**: the started iOS Simulator or Android emulator/phone streams over H.264 on a canvas fitted to the
  panel. You can tap, long-press, drag and scroll with touch gestures; iOS adds a bottom-edge swipe for Home, while
  Android has Home, Back and Recents buttons, rotate and text input. On iOS, when the Simulator's hardware keyboard
  layout is French AZERTY (read once when the device opens), each typed character is sent as that character with the
  French key and modifiers, so US and AZERTY Mac keyboards both type what was typed; on any other layout, physical key
  positions are sent and the Simulator's own layout applies. Only US and French layouts are mapped; after changing the
  keyboard layout inside iOS the device must be opened again, and when several keyboards are configured inside iOS the
  first keyboard of the list is used. Characters such as `^`, `~`, `´`, `¨` and backquote that the French layout gives
  only by a dead key then Space are sent as that dead key then Space; a single accented letter built from one base
  letter and one mark with a dead key on the French layout is sent as that dead key then the base key, while other
  dead-key combinations are not composed. Android types characters by meaning, including paste chunks split at 300
  UTF-8 bytes. Two panels can watch the same device; closing one leaves the other running. The stream renews before its
  60-second lifetime while a held drag keeps its finger.
- **Controls rail and tools**: Home, Back and Recents, rotate, appearance, text size, save screenshot, 3D/flat view and
  the device menus, plus Duo and Android fold controls. Tools has App, Simulator or Emulator, Accessibility overlay
  frames, Location, Permissions, Push notification and the iOS event log.
- **3D view**: a plain WebGL device with the live picture on its screen. Drag the screen to touch it, drag outside or use
  the wheel to turn the device, and pinch or use the controls to change a Duo hinge. When a picture is not ready yet the
  flat live layer stays visible; 3D returns by itself when the picture arrives.
- **Devices settings**: **Use devices**, **Agents can use devices** with per-project choices, outside tool versions and
  **Auto-show floating preview**, updated when settings change elsewhere. The agent text says plainly that it is not a
  security lock.
- **Agents can drive devices**: when **Agents can use devices** is on for the project, agents list, open, screenshot
  and close devices in their thread, then use the bound `agent-device` command for app launches, deep links, taps,
  typing, alerts, settings, snapshots, recordings and screenshots. Screenshots are stored as artifacts and returned as
  a PNG path the agent can open with its image tool or pass to `artifacts.get` by its id.
- **What is not there yet**: Android live view uses H.264 only, and the event log is iOS-only.

## What you need

- For iOS Simulators: macOS with Xcode and at least one installed iOS Simulator runtime (Xcode Settings → Components).
- For Android emulators: Android Studio / Android SDK with Platform-Tools and the Emulator program, a virtual device,
  and `ffmpeg` with libx264 on `PATH` (or in `/opt/homebrew/bin` or `/usr/local/bin`, or set `SERVE_EMU_FFMPEG`).
- For Android phones: Platform-Tools (`adb`) and USB debugging on; setup offers the checksummed
  `scrcpy-server` 4.0 helper download after asking.
- Node.js 24 with npm beside it (used to install the hub package into the plugin's data folder) and network access the
  first time an outside tool is downloaded.

## Build and load

```sh
pnpm install
node --run check
```

`node --run check` formats, lints, typechecks, builds the islands into `src/ui/`, and runs the tests.

To try the real plugin in NOTREcode:

```sh
node --run build
notre config set plugins.directories '["/absolute/path/to/device-cockpit/src"]'
notre plugins list device-cockpit
```

NOTREcode loads plugins from the folders in the `plugins.directories` setting in
`<NOTRECODE_HOME>/config.json` (the `notre config set` line above writes it): point that line at the plugin's `src`
folder, exactly `/absolute/path/to/device-cockpit/src`, which holds `device-cockpit.plugin.ts` and the built `ui/`
folder. `notre config set plugins.directories` replaces the whole list, so keep the folders already in your list and
add this one to them; going back is setting the list again without this folder. Do not use
`notre config unset plugins.directories`, which removes every folder. For the fake device service used for screen work,
point it at the repository root `/absolute/path/to/device-cockpit`, which holds `fake-device-cockpit.plugin.ts`; nothing
in the real entry can switch the fake on. The plugin loads with the default `plugins.imports` setting (`file`);
`plugins.imports: "closure"` is optional and only reloads changed helper files and rebuilt views without a restart.

## First use

1. Open a thread and click **Device** in the thread header. It docks the thread's floating preview when one is open,
   showing its device back in the right panel; otherwise one Device list tab opens per thread; device tabs stay separate.
   A floating preview is dragged by its grab bar above the picture, keeps its place and open device when switching
   thread and reloading the page in the same browser tab until the device is closed, and can be docked again from the
   same header button.
2. On **Device hub**, turn on **Enable the device hub**. Review the download details and press **Download and
   install**. When it says **Device hub is ready.**, press **Continue**.
3. On **Simulators**, check the iOS card (Xcode and iOS Simulator) and the Android card. The Android card says exactly
   what is missing and how to fix it: the SDK, Platform-Tools, the Emulator program, a virtual device, `ffmpeg`, or
   `ffmpeg` with libx264. When an Android phone is connected, setup also offers the Android phone helper download.
   **Check again** re-lists. Press **Continue**. The hub reads the Android SDK and `ffmpeg` when it starts; after
   installing or updating the Android SDK or `ffmpeg` while devices are on, switch **Enable the device hub** off and on
   again in Device setup, then press **Check again**.
4. On **Agent access**, turn on **Agents can use devices** if new agent sessions may control devices; after consent
   this downloads `agent-device` 0.22.0. Leave it off for manual control. Press **Done**.
5. In the list press **Start** beside a Simulator or Android emulator. The first cold start can take around half a
   minute while the device boots and capture starts; the panel shows **Starting device…** then **Connecting video…**
   and then the live picture. A connected Android phone opens without starting an emulator.

## How to switch it off

The hub can be switched off before **Done** with the **Enable device hub** switch in the setup dialog: turning it off
also clears agent access, stops sessions, and closes the hub. After setup, turn **Use devices** off in the **Devices**
section of Settings, or with the page operation:

```sh
notre ops run deviceCockpit.settings.save '{"useDevices":false}' --remote-url http://127.0.0.1:<port>
```

That ends open streams, stops the hub (and any simulator capture helper it started) and keeps the saved settings.
Switching off leaves running simulators and emulators on; use **Stop** or **Stop all devices** to power a device off. The
hub package and the plugin's data stay in `<NOTRECODE_HOME>/plugins/device-cockpit/data` (`tools/`, `hub/`, `settings/`,
`npm-cache/`); delete that folder after stopping NOTREcode to remove everything the plugin saved.

To attach `device.screenshot` pictures directly to the next model step, set `plugins.builtin.artifacts.config.toolAttachments` to the complete list `["artifacts.put", "artifacts.get", "artifacts.list", "tweets.context", "animations.frames", "device.screenshot"]` (that setting replaces the default list).

## Known limits

- Installing Device Cockpit as an isolated plugin is not supported: an isolated plugin process receives no caller
  identity or thread scope, so agent-access refusals would fail open and commands could not be bound to a thread.
- **Agents can use devices** is not a security lock: turning it off stops normal agent use of devices, but an agent
  with a free shell on this computer can get around it.
- Closing the whole right panel does not float the device; use **Float device over chat** in the device rail menu
  first.
- A hub stream sends decoder and key frames only when it starts, not periodically; if a frame is lost the page waits one
  second for a key and then reconnects (a slow server viewer ends with `stream-failed` and reconnects).
- Android emulator video needs `ffmpeg` with libx264, and Android phone input needs the checksummed helper.
- Older Android emulators that refuse the `-no-metrics` option are handled on macOS and Linux with a small folder of
  our own; nothing is written in the Android SDK, and their camera shows no hub picture. On Windows the emulator must
  be updated in Android Studio's SDK Manager.
- The plugin data folder is readable by the same user and is wiped by `notre plugins remove`; do not store secrets there.

The plugin installs outside tools on this machine after the person agrees: `expo-device-hub` 0.26.1 (MIT,
<https://github.com/expo/expo-device-hub/tree/main/packages/expo-device-hub>), which discovers, starts, stops and
streams iOS Simulators and Android emulators and phones; `scrcpy-server` 4.0 (Apache-2.0,
<https://github.com/Genymobile/scrcpy>), downloaded by the plugin only after consent and checked against its fixed
SHA-256 checksum, for connected Android phones; and `agent-device` 0.22.0 (MIT,
<https://github.com/callstack/agent-device>), which drives app UI, accessibility snapshots and screenshots and is
downloaded when agent access is switched on. The first iOS use builds an XCTest runner and can take a few minutes;
later commands are fast. Their licences and bundled notices are in `THIRD_PARTY_NOTICES.md`.
