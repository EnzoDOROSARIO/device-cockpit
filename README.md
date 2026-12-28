# Device Cockpit

A [NOTREcode](https://github.com/astahmer/notrecode) plugin that keeps iOS Simulators and Android devices live beside a thread, for you and your agents to use.

![A live iPhone Simulator beside a thread in NOTREcode](docs/images/panel.webp)

## What you see

### A live device beside the thread

Open a thread and press **Device** in its header to see its iOS Simulators, Android emulators and connected Android phones. Press **Start** or **Open** to show a live screen beside the thread, with a rail of controls along its side. **Stop** powers off a virtual device and **Stop all devices** powers off all running virtual devices.

### A floating device

Choose **Float device over chat** in the device rail menu to keep the device over the conversation; **Device** in the thread header docks it back in the panel. Drag the grab bar above the picture to move it, drag its edges to resize it, and hover to show its buttons. It keeps its place and open device when you change thread or reload the page in the same browser tab, until you close the device.

![A floating iPhone Simulator with its grab bar over a conversation](docs/images/floating.webp)

### Controls and tools

The rail beside the picture has Home, Back and Recents (Android), rotate, appearance, text size, save screenshot, 3D and flat view, and **Tools**. Tools opens apps and URLs, overlays accessibility frames, sets a location or permissions, and on iOS sends push notifications and shows the event log. Tap, long-press, drag and scroll on the picture and type with your keyboard; fold controls appear for foldable devices.

![The Device panel with the Tools open beside a live iPhone Simulator](docs/images/tools.webp)

### 3D view

**3D view** draws the device as a model with the live screen on its front. Drag the screen to touch it, drag outside it or scroll to turn the device, and pinch or use the fold controls to change a hinge. **Flat view** returns to the plain picture.

![The iPhone Simulator turned at an angle in 3D view](docs/images/three-d.webp)

### Agents who use devices

Turn on **Allow agent control** in the **Agent access** setup step to let new agent sessions use devices; **Agents can use devices** in **Settings**, under **Devices**, switches them on per project but does not install the agent tools. If you skipped it, turn **Use devices** off in **Settings** and press **Device** in a thread header: the setup returns at **Device hub**, and turning the hub on lets you continue to **Agent access** to download the tools (the same setup offers the Android phone helper under **Simulators** when a phone is connected). Agents can list, open, screenshot and close devices, and launch apps, tap, type, change settings, snapshot and record the screen; the setting is off by default and is not a security lock, because an agent with a free shell on this computer can get around it.

![Device settings showing Agents can use devices and its note that it is not a security lock](docs/images/agents.webp)

## Install

Requirements:

- NOTREcode from its `main` branch, run from source. Follow [Work from a checkout](https://github.com/astahmer/NOTREcode/blob/main/CONTRIBUTING.md#work-from-a-checkout); run the commands on this page from that checkout with `node apps/cli/src/main.ts` in place of `notre`.
- Node 24.11 or newer with npm beside it, and pnpm.
- For iOS Simulators: macOS with Xcode and at least one installed iOS Simulator runtime (Xcode Settings → Components).
- For Android emulators: the Android SDK with Platform-Tools and the Emulator, a virtual device, and `ffmpeg` with libx264.
- For Android phones: Platform-Tools (`adb`), USB debugging on the phone, and the Android phone helper the setup offers.
- Network access for the first downloads.

Devices stay off until you turn them on in setup, and each download asks before it starts.

1. Get and build:

```sh
git clone https://github.com/EnzoDOROSARIO/device-cockpit.git
cd device-cockpit
pnpm install
node --run build
```

Keep the clone where it is: NOTREcode loads the plugin from it.

2. Add the clone's `src` folder. Check the list:

```sh
notre config get plugins.directories
```

When nothing is set, it prints `plugins.directories = []`. In that case, run:

```sh
notre config set plugins.directories '["/path/to/device-cockpit/src"]'
```

If the list already has a folder, keep it and add the new one, for example:

```sh
notre config set plugins.directories '["/folder/already/there", "/path/to/device-cockpit/src"]'
```

Replace `/path/to/device-cockpit/src` with the full path to the clone's `src` folder.

3. First use. Open a thread and press **Device** in its header. The **Set up devices** dialog has three steps:

   - **Device hub**: turn on **Enable the device hub**, review the download, press **Download and install**, wait for **Device hub is ready.**, then press **Continue**.
   - **Simulators**: check the **iOS** and **Android** cards, press **Check again** after fixing anything a card names, then press **Continue**.
   - **Agent access**: turn on **Allow agent control** if new agent sessions may use devices, agree to the agent tools download, then press **Done**.

   In the device list, press **Start** beside a simulator or emulator (or **Open** if it is already running). A first cold start takes about half a minute while the device boots and video starts: the panel shows **Starting device…**, then **Connecting video…**, then the live picture.

### Update

```sh
git -C device-cockpit pull
cd device-cockpit
pnpm install
node --run build
```

Restart NOTREcode and reload the page.

### Turn it off

In **Settings**, under **Devices**, turn off **Use devices**. Live streams close, the device hub stops, and agent access is turned off; the projects you had allowed are cleared (refused ones stay), so allow them again when you turn it back on. Simulators and emulators keep running until you press **Stop** or **Stop all devices** in the Device panel.

### Remove

Check the list:

```sh
notre config get plugins.directories
```

If Device Cockpit was the only folder, run:

```sh
notre config set plugins.directories '[]'
```

If there are other folders, keep them, for example:

```sh
notre config set plugins.directories '["/folder/already/there"]'
```

Stop NOTREcode, then delete the clone and the plugin's data folder, `<NOTRECODE_HOME>/plugins/device-cockpit/data` (usually `~/.notrecode/plugins/device-cockpit/data`). The data folder holds the downloaded tools, settings, logs and state.

## What it downloads and stores

Device Cockpit downloads three outside tools to this computer, each only after you agree:

- `expo-device-hub` 0.26.1 (MIT, <https://github.com/expo/expo-device-hub/tree/main/packages/expo-device-hub>): discovers, starts, stops and streams simulators and emulators. Downloaded after you agree in the **Device hub** setup step.
- `agent-device` 0.22.0 (MIT, <https://github.com/callstack/agent-device>): lets agents drive devices. Downloaded after you agree in the **Agent access** setup step.
- The Android phone helper, `scrcpy-server` 4.0 (Apache-2.0, <https://github.com/Genymobile/scrcpy>): offered in the **Simulators** setup step when an Android phone is connected and the hub is on. Its checksum is verified; a mismatch stops it.

Everything Device Cockpit saves stays in `<NOTRECODE_HOME>/plugins/device-cockpit/data` (usually `~/.notrecode/plugins/device-cockpit/data`): the downloaded tools, settings, logs and state. The floating preview's place and open device are kept in the browser tab. **Save screenshot** downloads the picture with your browser, and a screenshot an agent takes is stored by NOTREcode as an artifact and goes to that agent, so to its model provider.

The device hub runs on this computer only. After those downloads, the plugin itself sends nothing to other servers; the only outside requests are the tool downloads above and, when an agent first uses an iOS Simulator, its helper, whose checksum is checked.

## Limits

- Typing on an iOS Simulator is mapped for French and US keyboard layouts; other layouts send physical key positions, and a layout change needs the device opened again.
- Android emulators need `ffmpeg` with libx264 for live view; Android phones need the Android phone helper for live view and input.
- The event log is iOS only.
- After installing or updating the Android SDK or `ffmpeg` while devices are on, turn **Use devices** off in **Settings** and press **Device** again: the setup returns at **Device hub**, and the hub reads them again; you must also turn **Allow agent control** and your allowed projects back on.
- The first time an agent uses an iOS Simulator, its helper is prepared and can take a few minutes.
- Closing the whole right panel does not float the device; press **Float device over chat** in the device rail menu first.
- On a page opened over plain HTTP from another machine, Android shows no live picture; use HTTPS or this computer.
- 3D view needs WebGL, which nearly every browser has, and is off while accessibility frames are shown.
- Installing Device Cockpit as an isolated plugin is not supported; load it from a folder in `plugins.directories` as above.
- **Agents can use devices** is not a security lock: an agent with a free shell on this computer can get around it.

Third-party notices are in [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md).

To work on the plugin, see [docs/development.md](docs/development.md).
