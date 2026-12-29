# Device Cockpit

> [!IMPORTANT]
> Device Cockpit is now built into [NOTREcode](https://github.com/astahmer/NOTREcode); this repository is archived and gets no more updates. Development continues in the [`plugins/device-cockpit`](https://github.com/astahmer/NOTREcode/tree/main/plugins/device-cockpit) folder of [NOTREcode](https://github.com/astahmer/NOTREcode). The built-in version also has fixes that this repository does not have.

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

Turn on **Allow agent control** in the **Agent access** setup step to let new agent sessions use devices. **Agents can use devices** in **Settings**, under **Devices**, switches them on per project but does not install the agent tools. If you skipped it, turn **Use devices** off in **Settings** and press **Device** in a thread header. The setup returns at **Device hub**, and turning the hub on lets you continue to **Agent access** to download the tools (the same setup offers the Android phone helper under **Simulators** when a phone is connected). Agents can list, open, screenshot and close devices, and launch apps, tap, type, change settings, snapshot and record the screen. The built-in version asks a person before an agent opens a device or powers one off, when the thread's approval mode asks. The setting is off by default and is not a security lock, because an agent with a free shell on this computer can get around it.

![Device settings showing Agents can use devices and its note that it is not a security lock](docs/images/agents.webp)

## Turn it on

Device Cockpit is built into NOTREcode and is off by default. NOTREcode 0.2.0 and older do not have the plugin; use a later version or a checkout of `main`. Turn it on with:

```sh
notre plugins enable device-cockpit
```

From a NOTREcode source checkout, run the commands on this page from that checkout with `node apps/cli/src/main.ts` in place of `notre`; follow [Work from a checkout](https://github.com/astahmer/NOTREcode/blob/main/CONTRIBUTING.md#work-from-a-checkout).

Requirements:

- For iOS Simulators: macOS with Xcode and at least one installed iOS Simulator runtime (Xcode Settings → Components).
- For Android emulators: the Android SDK with Platform-Tools and the Emulator, at least one virtual device, and `ffmpeg` with libx264. The SDK is found through `ANDROID_HOME` or `ANDROID_SDK_ROOT`, the default Android SDK folder, or beside `adb` on `PATH`; `ffmpeg` is found on `PATH`, in `/opt/homebrew/bin` or `/usr/local/bin`, or through `SERVE_EMU_FFMPEG`.
- For Android phones: Platform-Tools (`adb`), USB debugging on the phone, and the Android phone helper the setup offers when a phone is connected and the hub is on.
- To install the device hub and agent tools: Node 24 with `npm` beside it, and network access for the first downloads. The single-file `notre` binary does not find `npm`; run NOTREcode with Node for this plugin.

Devices stay off until you turn them on in setup, and each download asks before it starts. First use: open a thread and press **Device** in its header. The **Set up devices** dialog has three steps:

- **Device hub**: turn on **Enable the device hub**, review the download, press **Download and install**, wait for **Device hub is ready.**, then press **Continue**.
- **Simulators**: check the **iOS** and **Android** cards, press **Check again** after fixing anything a card names, then press **Continue**.
- **Agent access**: turn on **Allow agent control** if new agent sessions may use devices, agree to the agent tools download, then press **Done**.

In the device list, press **Start** beside a simulator or emulator (or **Open** if it is already running). A first cold start takes about half a minute while the device boots and video starts: the panel shows **Starting device…**, then **Connecting video…**, then the live picture.

### Turn it off

To turn the whole plugin off, run:

```sh
notre plugins disable device-cockpit
```

In **Settings**, under **Devices**, turn off **Use devices**. Live streams close, the device hub stops, and agent access is turned off; the projects you had allowed are cleared (refused ones stay), so allow them again when you turn it back on. Simulators and emulators keep running until you press **Stop** or **Stop all devices** in the Device panel.

To remove everything, turn the plugin off, stop any simulator or emulator you started, close the tabs that held a floating preview, and delete the data folder, `<NOTRECODE_HOME>/plugins/device-cockpit/data` (usually `~/.notrecode/plugins/device-cockpit/data`). That folder holds the downloaded tools, settings, logs and state.

## Coming from this folder version

1. Update NOTREcode to a later version that has the plugin, or use a checkout of `main`. NOTREcode 0.2.0 and older do not have it.
2. Take this plugin's `src` folder out of `plugins.directories`, and keep your other folders. Check the list:

```sh
notre config get plugins.directories
```

If this plugin's folder was the only one, run:

```sh
notre config set plugins.directories '[]'
```

If there are other folders, keep them, for example:

```sh
notre config set plugins.directories '["/folder/already/there"]'
```

`notre config set plugins.directories` replaces the whole list.

3. Turn on the built-in plugin:

```sh
notre plugins enable device-cockpit
```

4. Reload the page.

Your settings are kept. While this plugin's folder is still in `plugins.directories`, the built-in one is refused.

## What it downloads and stores

Device Cockpit downloads three outside tools to this computer, each only after you agree:

- `expo-device-hub` 0.26.1 (MIT, <https://github.com/expo/expo-device-hub/tree/main/packages/expo-device-hub>): discovers, starts, stops and streams simulators and emulators. Downloaded after you agree in the **Device hub** setup step.
- `agent-device` 0.22.0 (MIT, <https://github.com/callstack/agent-device>): lets agents drive devices. Downloaded after you agree in the **Agent access** setup step.
- The Android phone helper, `scrcpy-server` 4.0 (Apache-2.0, <https://github.com/Genymobile/scrcpy>): offered in the **Simulators** setup step when an Android phone is connected and the hub is on. Its checksum is verified; a mismatch stops it.

Everything Device Cockpit saves stays in `<NOTRECODE_HOME>/plugins/device-cockpit/data` (usually `~/.notrecode/plugins/device-cockpit/data`): the downloaded tools, a private npm home and cache, `settings/settings.json`, the hub's logs and state, and the agent tools' state and private files. The floating preview's place and open device are kept in the browser tab. **Save screenshot** downloads the picture with your browser, and a screenshot an agent takes is stored by NOTREcode as an artifact and goes to that agent, so to its model provider.

The device hub runs on this computer only. After those downloads, the plugin itself sends nothing to other servers; the only outside requests are the tool downloads above and, when an agent first uses an iOS Simulator, its helper (`agent-device-ios-local-runner-0.22.0.tar.gz`), whose checksum is checked. The built-in [README](https://github.com/astahmer/NOTREcode/blob/main/plugins/device-cockpit/README.md) lists every file and checksum.

## Limits

- Typing on an iOS Simulator is mapped for French and US keyboard layouts; other layouts send physical key positions, and a layout change needs the device opened again.
- Android emulators need `ffmpeg` with libx264 for live view; Android phones need the Android phone helper for live view and input.
- The event log is iOS only.
- After installing or updating the Android SDK or `ffmpeg` while devices are on, turn **Use devices** off in **Settings** and press **Device** again: the setup returns at **Device hub**, and the hub reads them again; you must also turn **Allow agent control** and your allowed projects back on.
- The first time an agent uses an iOS Simulator, its helper is prepared and can take a few minutes.
- Closing the whole right panel does not float the device; press **Float device over chat** in the device menu first.
- On a page opened over plain HTTP from another machine, Android shows no live picture; use HTTPS or this computer.
- 3D view needs WebGL, which nearly every browser has, and is off while accessibility frames are shown.
- Installing the device hub and the agent tools needs `npm` beside the `node` that runs NOTREcode. With the single-file `notre` binary they are not found; run NOTREcode with Node for this plugin.
- Taking agent access away from one project ends the agent commands running in every project.
- After the plugin is reloaded while the hub runs, the device list may stay empty until you refresh it.
- A viewer on a very slow connection falls behind the live picture instead of skipping frames, then reconnects.
- **Agents can use devices** is not a security lock: an agent with a free shell on this computer can get around it.

Third-party notices are in [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md).

To read or run the old code, see [docs/development.md](docs/development.md).
