import { Subscription } from '@effect/ui'
import { HtmlLocator, HtmlScene } from '@effect/ui/html/testing'
import { Locator } from '@effect/ui/testing'
import { describe, it } from '@effect/vitest'
import { Effect } from 'effect'
import type { DeviceDetail } from '../../domain/device-detail.ts'
import { asDeviceId } from '../../domain/device-values.ts'
import { ThreeDCanvasMount } from './device-3d-mount.ts'
import { DeviceWorkspace, ReadDeviceDetail, RunAction } from './device-workspace.ts'
import { DeviceWorkspaceMessage } from './device-workspace-message.ts'
import type { DeviceWorkspaceProps } from './device-workspace-types.ts'

const iosId = asDeviceId('fake-ios-phone')
const androidId = asDeviceId('emulator-5554')
const iosProps: DeviceWorkspaceProps = { threadId: 'thread-1', deviceId: iosId, platform: 'ios', deviceName: 'Fake iPhone 17' }
const androidProps: DeviceWorkspaceProps = { threadId: 'thread-1', deviceId: androidId, platform: 'android', deviceName: 'Fake Pixel AVD' }

const detailOf = (platform: 'ios' | 'android', overrides: Partial<DeviceDetail> = {}): DeviceDetail => ({
  deviceId: platform === 'ios' ? iosId : androidId,
  platform,
  foregroundApp: 'com.fake.app',
  appearance: platform === 'ios' ? 'light' : 'dark',
  textSize: 'default',
  reduceMotion: false,
  increaseContrast: platform === 'ios' ? false : null,
  reduceTransparency: platform === 'ios' ? false : null,
  showBorders: platform === 'ios' ? false : null,
  voiceOver: platform === 'ios' ? false : null,
  networkEnabled: platform === 'ios' ? null : true,
  liquidGlass: platform === 'ios' ? 'clear' : null,
  colorFilter: platform === 'ios' ? 'none' : null,
  orientation: 'portrait',
  location: null,
  fold: platform === 'ios' ? { shape: null, stance: null, posture: null } : { shape: null, stance: null, posture: 'open' },
  ...overrides,
})

const threeDArgs = (props: DeviceWorkspaceProps, detail: DeviceDetail, restoreSeq = 0) => ({
  deviceName: props.deviceName,
  platform: props.platform,
  orientation: detail.orientation ?? 'portrait',
  restoreSeq,
  pictureSource: null,
  pictureRef: null,
  control: null,
})

const loaded = (props: DeviceWorkspaceProps, detail: DeviceDetail) =>
  Effect.gen(function* () {
    const s = yield* HtmlScene.make(DeviceWorkspace, props)
    s.resolve(ReadDeviceDetail, DeviceWorkspaceMessage.CompletedReadDetail({ detail }))
    if (props.platform === 'ios' && props.deviceName.endsWith('iPhone Duo')) {
      s.expectMount(ThreeDCanvasMount(threeDArgs(props, detail)))
    }
    s.expect(HtmlLocator.role('heading', { level: 1 })).toBeAbsent()
    return s
  })

describe('DeviceWorkspace scene', () => {
  it.effect('shows the iOS rail in order with its menus and the Tools panel sections and labels', () =>
    Effect.gen(function* () {
      const s = yield* loaded(iosProps, detailOf('ios'))
      s.expect(HtmlLocator.role('complementary', { name: 'Device controls' }))
        .toExist()
        .expect(HtmlLocator.role('button', { name: 'Home' }))
        .toExist()
        .expect(HtmlLocator.role('button', { name: 'Rotate device' }))
        .toExist()
        .expect(HtmlLocator.role('button', { name: 'Switch device to dark mode' }))
        .toExist()
        .expect(HtmlLocator.role('button', { name: 'Device text size' }))
        .toExist()
        .expect(HtmlLocator.role('button', { name: 'Device tools' }))
        .toExist()
        .expect(HtmlLocator.role('button', { name: 'Save screenshot' }))
        .toExist()
        .expect(HtmlLocator.role('button', { name: 'More device actions' }))
        .toExist()
        .expect(HtmlLocator.role('button', { name: 'Back' }))
        .toBeAbsent()
        .expect(HtmlLocator.role('button', { name: 'Recents' }))
        .toBeAbsent()
        .click(HtmlLocator.role('button', { name: 'More device actions' }))
        .expect(HtmlLocator.role('menu', { name: 'More device actions' }))
        .toExist()
        .expect(HtmlLocator.role('menuitem', { name: 'Float device over chat' }))
        .toExist()
        .expect(HtmlLocator.role('menuitem', { name: 'Close device panel' }))
        .toExist()
        .expect(HtmlLocator.role('menuitem', { name: 'Power off device' }))
        .toExist()
        .click(HtmlLocator.role('button', { name: 'More device actions' }))
        .expect(HtmlLocator.role('menu', { name: 'More device actions' }))
        .toBeAbsent()
        .click(HtmlLocator.role('button', { name: 'Device tools' }))
        .expect(Locator.attr('aria-label', 'Tools'))
        .toExist()
        .expect(Locator.text('Reading device settings…'))
        .toBeAbsent()
        .expect(HtmlLocator.role('heading', { level: 3, name: 'App' }))
        .toExist()
        .expect(HtmlLocator.role('heading', { level: 3, name: 'Simulator' }))
        .toExist()
        .expect(HtmlLocator.role('heading', { level: 3, name: 'Accessibility' }))
        .toExist()
        .expect(HtmlLocator.role('heading', { level: 3, name: 'Location' }))
        .toExist()
        .expect(HtmlLocator.role('heading', { level: 3, name: 'Permissions' }))
        .toExist()
        .expect(HtmlLocator.role('heading', { level: 3, name: 'Push notification' }))
        .toExist()
        .expect(HtmlLocator.role('button', { name: 'Event log' }))
        .toExist()
        .expect(HtmlLocator.placeholder('Bundle ID to launch'))
        .toExist()
        .expect(HtmlLocator.label('Permission'))
        .toExist()
        .expect(HtmlLocator.role('option', { name: 'Face ID' }))
        .toExist()
        .expect(HtmlLocator.role('option', { name: 'Physical activity' }))
        .toBeAbsent()
        .expect(HtmlLocator.role('button', { name: 'Reset' }))
        .toExist()
        .expect(HtmlLocator.role('button', { name: 'Clear' }))
        .toExist()
    }),
  )

  it.effect('keeps the confirmed appearance pressed while pending and after a failure, then applies the answer', () =>
    Effect.gen(function* () {
      const s = yield* loaded(iosProps, detailOf('ios'))
      s.click(HtmlLocator.role('button', { name: 'Device tools' }))
        .expect(HtmlLocator.role('button', { name: 'Light' }))
        .toHaveAttribute('aria-pressed', 'true')
        .click(HtmlLocator.role('button', { name: 'Dark' }))
        .expectExact(RunAction)
        .expect(HtmlLocator.role('button', { name: 'Light' }))
        .toHaveAttribute('aria-pressed', 'true')
        .expect(HtmlLocator.role('button', { name: 'Dark' }))
        .toHaveAttribute('aria-pressed', 'false')
        .expect(HtmlLocator.role('button', { name: 'Dark' }))
        .toBeDisabled()
        .resolve(RunAction, DeviceWorkspaceMessage.FailedAction({ action: { _tag: 'setAppearance', value: 'dark' }, message: 'The device refused.' }))
        .expect(Locator.text('The device refused.'))
        .toExist()
        .expect(HtmlLocator.role('button', { name: 'Light' }))
        .toHaveAttribute('aria-pressed', 'true')
        .expect(HtmlLocator.role('button', { name: 'Dark' }))
        .toHaveAttribute('aria-pressed', 'false')
        .click(HtmlLocator.role('button', { name: 'Dark' }))
        .resolve(
          RunAction,
          DeviceWorkspaceMessage.CompletedAction({ action: { _tag: 'setAppearance', value: 'dark' }, detail: detailOf('ios', { appearance: 'dark' }) }),
        )
        .expect(Locator.text('The device refused.'))
        .toBeAbsent()
        .expect(HtmlLocator.role('button', { name: 'Dark' }))
        .toHaveAttribute('aria-pressed', 'true')
        .expect(HtmlLocator.role('button', { name: 'Switch device to light mode' }))
        .toExist()
    }),
  )

  it.effect('shows the Android rail, rotate and text-size radio menus, and the Android-only Tools panel pieces', () =>
    Effect.gen(function* () {
      const s = yield* loaded(androidProps, detailOf('android'))
      s.expect(HtmlLocator.role('button', { name: 'Home' }))
        .toExist()
        .expect(HtmlLocator.role('button', { name: 'Back' }))
        .toExist()
        .expect(HtmlLocator.role('button', { name: 'Recents' }))
        .toExist()
        .expect(HtmlLocator.role('button', { name: 'Switch device to light mode' }))
        .toExist()
        .click(HtmlLocator.role('button', { name: 'Rotate device' }))
        .expect(HtmlLocator.role('menu', { name: 'Rotate device' }))
        .toExist()
        .expect(HtmlLocator.role('menuitem', { name: 'Portrait' }))
        .toExist()
        .expect(HtmlLocator.role('menuitem', { name: 'Landscape' }))
        .toExist()
        .click(HtmlLocator.role('menuitem', { name: 'Landscape' }))
        .expectExact(RunAction)
        .expect(HtmlLocator.role('menu', { name: 'Rotate device' }))
        .toBeAbsent()
        .resolve(
          RunAction,
          DeviceWorkspaceMessage.CompletedAction({
            action: { _tag: 'setOrientation', value: 'landscape_left' },
            detail: detailOf('android', { orientation: 'landscape_left' }),
          }),
        )
        .click(HtmlLocator.role('button', { name: 'Device text size' }))
        .expect(HtmlLocator.role('menu', { name: 'Device text size' }))
        .toExist()
        .expect(HtmlLocator.role('menuitemradio', { name: 'Default' }))
        .toHaveAttribute('aria-checked', 'true')
        .click(HtmlLocator.role('menuitemradio', { name: 'Large' }))
        .expectExact(RunAction)
        .resolve(
          RunAction,
          DeviceWorkspaceMessage.CompletedAction({ action: { _tag: 'setTextSize', value: 'large' }, detail: detailOf('android', { textSize: 'large' }) }),
        )
        .click(HtmlLocator.role('button', { name: 'Device tools' }))
        .expect(HtmlLocator.role('heading', { level: 3, name: 'Emulator' }))
        .toExist()
        .expect(HtmlLocator.placeholder('Package name to launch'))
        .toExist()
        .expect(Locator.text('Liquid Glass'))
        .toBeAbsent()
        .expect(Locator.text('Color filter'))
        .toBeAbsent()
        .expect(Locator.text('Push notification'))
        .toBeAbsent()
        .expect(Locator.text('Event log'))
        .toBeAbsent()
        .expect(HtmlLocator.label('Orientation'))
        .toExist()
        .expect(HtmlLocator.role('switch', { name: 'Network' }))
        .toHaveAttribute('aria-checked', 'true')
        .expect(HtmlLocator.role('button', { name: 'Reset' }))
        .toBeAbsent()
        .expect(HtmlLocator.role('button', { name: 'Clear' }))
        .toBeAbsent()
        .expect(HtmlLocator.role('button', { name: 'Set' }))
        .toBeDisabled()
    }),
  )

  it.effect('submits forms through the kernel, clears on success, and shows the floating overlay boxes', () =>
    Effect.gen(function* () {
      const s = yield* loaded(iosProps, detailOf('ios'))
      s.click(HtmlLocator.role('button', { name: 'Device tools' }))
        .type(HtmlLocator.label('Open URL'), 'https://example.test')
        .click(HtmlLocator.role('button', { name: 'Open' }))
        .expectExact(RunAction)
        .resolve(RunAction, DeviceWorkspaceMessage.CompletedAction({ action: { _tag: 'openUrl', url: 'https://example.test' }, detail: detailOf('ios') }))
        .expect(HtmlLocator.label('Open URL'))
        .toHaveValue('')
        .expect(Locator.attr('data-accessibility-overlay'))
        .toBeAbsent()
        .click(HtmlLocator.role('switch', { name: 'Overlay element frames' }))
        .subscription(
          Subscription.keyOf('accessibility-overlay', ['thread-1', iosId]),
          DeviceWorkspaceMessage.AccessibilityRead({
            snapshot: {
              screen: { width: 300, height: 650 },
              elements: [
                { id: 'title', label: 'Fake iOS title', role: 'text', value: null, enabled: true, frame: { x: 0.08, y: 0.12, width: 0.84, height: 0.08 } },
                { id: 'button', label: 'Fake button', role: 'button', value: null, enabled: true, frame: { x: 0.25, y: 0.5, width: 0.5, height: 0.1 } },
              ],
            },
          }),
        )
        .expect(Locator.attr('data-accessibility-overlay', ''))
        .toExist()
        .expect(Locator.text('Fake iOS title'))
        .toExist()
        .expect(Locator.text('Fake button'))
        .toExist()
    }),
  )

  it.effect('shows Duo fold controls and Android fold controls, keeps the old value on a failed fold, and opens the event log', () =>
    Effect.gen(function* () {
      const duoProps: DeviceWorkspaceProps = { ...iosProps, deviceId: asDeviceId('fake-ios-duo'), deviceName: 'Fake iPhone Duo' }
      const duoDetail = detailOf('ios', { deviceId: asDeviceId('fake-ios-duo'), fold: { shape: 'open', stance: 'laptop', posture: null } })
      const s = yield* loaded(duoProps, duoDetail)
      s.expect(HtmlLocator.role('group', { name: 'iPhone Duo stands' }))
        .toExist()
        .expect(HtmlLocator.role('group', { name: 'Fold shape' }))
        .toExist()
        .expect(HtmlLocator.role('group', { name: 'Device stance' }))
        .toExist()
        .expect(HtmlLocator.role('button', { name: 'Closed' }))
        .toExist()
        .expect(HtmlLocator.role('button', { name: 'Open' }))
        .toHaveAttribute('aria-pressed', 'true')
        .expect(HtmlLocator.role('button', { name: 'Laptop' }))
        .toExist()
        .expect(HtmlLocator.role('button', { name: 'Laptop stand' }))
        .toHaveAttribute('aria-pressed', 'true')
        .expect(HtmlLocator.role('button', { name: 'Tent stand' }))
        .toExist()
        .click(HtmlLocator.role('button', { name: 'Closed' }))
        .expectExact(RunAction)
        .resolve(RunAction, DeviceWorkspaceMessage.FailedAction({ action: { _tag: 'setDuoFoldShape', shape: 'closed' }, message: 'The hinge refused.' }))
        .expect(HtmlLocator.role('img', { name: 'The hinge refused.' }))
        .toExist()
        .expect(HtmlLocator.role('button', { name: 'Open' }))
        .toHaveAttribute('aria-pressed', 'true')
        .click(HtmlLocator.role('button', { name: 'Device tools' }))
        .click(HtmlLocator.role('button', { name: 'Event log' }))
        .expect(HtmlLocator.role('button', { name: 'Event log' }))
        .toHaveAttribute('aria-expanded', 'true')
        .expect(Locator.text('No events yet.'))
        .toExist()
        .subscription(
          Subscription.keyOf('event-log', ['thread-1', asDeviceId('fake-ios-duo')]),
          DeviceWorkspaceMessage.EventLogRead({ log: { entries: [{ at: 1000, summary: 'App launched' }] } }),
        )
        .expect(Locator.text('App launched'))
        .toExist()
        .expect(Locator.text('No events yet.'))
        .toBeAbsent()

      const android = yield* loaded(androidProps, detailOf('android'))
      android
        .expect(HtmlLocator.role('group', { name: 'Android fold controls' }))
        .toExist()
        .expect(HtmlLocator.role('button', { name: 'Fold device' }))
        .toExist()
        .expect(HtmlLocator.role('button', { name: 'Unfold device' }))
        .toHaveAttribute('aria-pressed', 'true')
        .click(HtmlLocator.role('button', { name: 'Fold device' }))
        .expectExact(RunAction)
        .resolve(RunAction, DeviceWorkspaceMessage.FailedAction({ action: { _tag: 'setFoldPosture', posture: 'closed' }, message: 'Fold command timed out.' }))
        .expect(HtmlLocator.role('img', { name: 'Fold command timed out.' }))
        .toExist()
        .expect(HtmlLocator.role('button', { name: 'Unfold device' }))
        .toHaveAttribute('aria-pressed', 'true')
    }),
  )

  it.effect('switches between the flat screen and the 3D view and shows each unavailable reason', () =>
    Effect.gen(function* () {
      const s = yield* loaded(iosProps, detailOf('ios'))
      s.expect(HtmlLocator.role('button', { name: '3D view' }))
        .toHaveAttribute('aria-pressed', 'false')
        .expect(HtmlLocator.role('button', { name: 'Flat view' }))
        .toHaveAttribute('aria-pressed', 'true')
        .expect(HtmlLocator.role('button', { name: 'Restore 3D view' }))
        .toBeAbsent()
        .click(HtmlLocator.role('button', { name: '3D view' }))
        .expect(HtmlLocator.role('button', { name: '3D view' }))
        .toHaveAttribute('aria-pressed', 'true')
        .expect(HtmlLocator.role('button', { name: 'Flat view' }))
        .toHaveAttribute('aria-pressed', 'false')
        .expect(
          HtmlLocator.role('application', {
            name: 'Interactive 3D device. Drag the screen to interact. Drag outside it or swipe with two fingers to turn.',
          }),
        )
        .toExist()
        .expect(HtmlLocator.role('button', { name: 'Restore 3D view' }))
        .toExist()
        .expectMount(ThreeDCanvasMount(threeDArgs(iosProps, detailOf('ios'))))
        .click(HtmlLocator.role('button', { name: 'Flat view' }))
        .expect(HtmlLocator.role('img', { name: 'Fake iPhone 17 screen' }))
        .toExist()
        .expect(HtmlLocator.role('button', { name: 'Restore 3D view' }))
        .toBeAbsent()

      const noH264 = yield* loaded({ ...iosProps, streamH264: false }, detailOf('ios'))
      noH264
        .expect(HtmlLocator.role('button', { name: '3D view' }))
        .toBeDisabled()
        .expect(HtmlLocator.role('group', { name: '3D requires the H.264 stream' }))
        .toExist()

      const noWebgl = yield* loaded({ ...iosProps, webglAvailable: false }, detailOf('ios'))
      noWebgl
        .expect(HtmlLocator.role('button', { name: '3D view' }))
        .toBeDisabled()
        .expect(HtmlLocator.role('group', { name: '3D is unavailable on this browser' }))
        .toExist()

      const overlay = yield* loaded(iosProps, detailOf('ios'))
      overlay
        .click(HtmlLocator.role('button', { name: '3D view' }))
        .expectMount(ThreeDCanvasMount(threeDArgs(iosProps, detailOf('ios'))))
        .click(HtmlLocator.role('button', { name: 'Device tools' }))
        .click(HtmlLocator.role('switch', { name: 'Overlay element frames' }))
        .expect(HtmlLocator.role('img', { name: 'Fake iPhone 17 screen' }))
        .toExist()
        .expect(HtmlLocator.role('group', { name: 'Turn off accessibility frames to use 3D' }))
        .toExist()
        .expect(HtmlLocator.role('button', { name: '3D view' }))
        .toBeDisabled()
    }),
  )

  it.effect('opens the Duo in 3D with its named canvas and shows the restore control', () =>
    Effect.gen(function* () {
      const duoProps: DeviceWorkspaceProps = { ...iosProps, deviceId: asDeviceId('fake-ios-duo'), deviceName: 'Fake iPhone Duo' }
      const s = yield* loaded(duoProps, detailOf('ios', { deviceId: asDeviceId('fake-ios-duo'), fold: { shape: 'open', stance: 'laptop', posture: null } }))
      s.expect(HtmlLocator.role('button', { name: '3D view' }))
        .toHaveAttribute('aria-pressed', 'true')
        .expect(
          HtmlLocator.role('application', {
            name: 'Interactive 3D iPhone Duo. Drag the screen to interact. Drag outside it or swipe with two fingers to turn. Pinch over the device to open or close its hinge.',
          }),
        )
        .toExist()
        .expect(HtmlLocator.role('button', { name: 'Restore 3D view' }))
        .toExist()
    }),
  )
})
