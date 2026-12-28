import { HtmlLocator, HtmlScene } from '@effect/ui/html/testing'
import { Locator } from '@effect/ui/testing'
import { describe, expect, it } from '@effect/vitest'
import { Effect } from 'effect'
import { IslandEvents } from '@notrecode/web-plugin'
import { DEVICE_PANEL_KIND } from '../../contracts/device-cockpit-panels.ts'
import { floatingAspect } from '../../domain/device-floating-layout.ts'
import type { DeviceCockpitState, DeviceSession } from '../../domain/device-state.ts'
import { asDeviceId } from '../../domain/device-values.ts'
import { makeFakeDeviceService } from '../../testing/fake-device-service.ts'
import { DeviceFloating, ReadFloatingParams, ReadFloatingSettings } from './device-floating.ts'
import { DeviceFloatingBehavior } from './device-floating-behavior.ts'
import { DeviceFloatingMessage } from './device-floating-message.ts'
import { floatingPictureKey } from './device-floating-picture.ts'
import { DeviceFloatingRequestsMount } from './device-floating-requests.ts'
import { resetDeviceFloatingStores } from './device-floating-store.ts'

const threadSession = (state: DeviceCockpitState, threadId: string, deviceId: string): DeviceSession => {
  const session = state.sessions.find(candidate => candidate.threadId === threadId && candidate.deviceId === deviceId)
  if (session === undefined) {
    throw new Error(`Missing session for ${threadId} ${deviceId}`)
  }
  return session
}

const floatingScene = (threadId: string) =>
  Effect.gen(function* () {
    resetDeviceFloatingStores()
    const fake = yield* makeFakeDeviceService()
    yield* fake.saveSettings({ useDevices: true })
    const baseline = yield* fake.state
    const s = yield* HtmlScene.make(DeviceFloating, {})
    s.resolve(ReadFloatingParams, DeviceFloatingMessage.Configured({ threadId }))
    s.expectMount(DeviceFloatingRequestsMount({ threadId }))
    s.subscription('device-floating-state', DeviceFloatingMessage.ReceivedState({ state: baseline }))
    yield* fake.open({ threadId, platform: 'ios', deviceId: asDeviceId('fake-ios-phone'), openedBy: 'agent' })
    const state = yield* fake.state
    const session = threadSession(state, threadId, 'fake-ios-phone')
    s.subscription('device-floating-state', DeviceFloatingMessage.ReceivedState({ state }))
    s.resolve(ReadFloatingSettings, DeviceFloatingMessage.SettingsRead({ requestId: 1, sessions: [session], autoShowFloating: true }))
    s.expectMount(
      DeviceFloatingBehavior({
        pictureKey: floatingPictureKey(threadId, 'ios:fake-ios-phone'),
        aspect: floatingAspect('ios'),
        rect: null,
        pillOpen: false,
      }),
    )
    s.mounted(DeviceFloatingBehavior, DeviceFloatingMessage.WindowBounds({ bounds: { left: 40, top: 60, width: 1000, height: 700 } }))
    return { s, fake, threadId }
  })

describe('DeviceFloating scene', () => {
  it.effect('shows the floating screen for a new agent device with the fake service and closes it without closing the session', () =>
    Effect.gen(function* () {
      const { s, fake, threadId } = yield* floatingScene('thread-1')
      s.expect(Locator.attr('data-floating-preview'))
        .toExist()
        .expect(Locator.attr('aria-label', 'Floating device preview'))
        .toExist()
        .expect(Locator.attr('data-floating-device-key', 'ios:fake-ios-phone'))
        .toExist()
        .expect(Locator.attr('data-floating-platform', 'ios'))
        .toExist()
        .expect(Locator.attr('data-placed', 'true'))
        .toExist()
        .expect(Locator.attr('data-floating-resize'))
        .toHaveCount(8)
        .expect(Locator.attr('data-floating-surface'))
        .toExist()
        .expect(HtmlLocator.role('button', { name: 'Open preview in right panel' }))
        .toExist()
        .expect(HtmlLocator.role('button', { name: 'Close floating preview' }))
        .toExist()
        .expect(Locator.attr('data-floating-pill'))
        .toExist()
      s.click(HtmlLocator.role('button', { name: 'Close floating preview' }))
      s.expect(Locator.attr('data-floating-preview')).toBeAbsent()
      const after = yield* fake.state
      expect(after.sessions.some(session => session.threadId === threadId && session.deviceId === 'fake-ios-phone')).toBe(true)
      expect(after.devices.find(device => device.id === 'fake-ios-phone')?.booted).toBe(true)
      expect(s.current.pending).toEqual([])
      expect(s.current.emitted).toEqual([])
    }),
  )

  it.effect('opens the device in the right panel from the pill and hides the float', () =>
    Effect.gen(function* () {
      const { s, threadId } = yield* floatingScene('thread-2')
      s.click(HtmlLocator.role('button', { name: 'Open preview in right panel' })).emitted(
        IslandEvents.OpenPanel({
          kind: DEVICE_PANEL_KIND,
          params: {
            threadId,
            panelKey: `device:${threadId}:ios:fake-ios-phone`,
            platform: 'ios',
            deviceId: 'fake-ios-phone',
          },
          beside: true,
        }),
      )
      s.expect(Locator.attr('data-floating-preview')).toBeAbsent()
    }),
  )

  it.effect('shows and docks a float from the page requests', () =>
    Effect.gen(function* () {
      resetDeviceFloatingStores()
      const fake = yield* makeFakeDeviceService()
      yield* fake.saveSettings({ useDevices: true })
      const baseline = yield* fake.state
      const threadId = 'thread-3'
      const s = yield* HtmlScene.make(DeviceFloating, {})
      s.resolve(ReadFloatingParams, DeviceFloatingMessage.Configured({ threadId }))
      s.expectMount(DeviceFloatingRequestsMount({ threadId }))
      s.subscription('device-floating-state', DeviceFloatingMessage.ReceivedState({ state: baseline }))
      s.mounted(
        DeviceFloatingRequestsMount,
        DeviceFloatingMessage.FloatingRequested({
          threadId,
          platform: 'ios',
          deviceId: 'fake-ios-phone',
          name: 'Fake iPhone 17',
          version: 'Fake iOS 1.0',
        }),
      )
      s.expectMount(
        DeviceFloatingBehavior({
          pictureKey: floatingPictureKey(threadId, 'ios:fake-ios-phone'),
          aspect: floatingAspect('ios'),
          rect: null,
          pillOpen: false,
        }),
      )
      s.mounted(DeviceFloatingBehavior, DeviceFloatingMessage.WindowBounds({ bounds: { left: 40, top: 60, width: 1000, height: 700 } }))
      s.expect(Locator.attr('data-floating-preview')).toExist().expect(Locator.attr('data-floating-device-key', 'ios:fake-ios-phone')).toExist()
      s.mounted(DeviceFloatingRequestsMount, DeviceFloatingMessage.DockedRequested({ platform: 'ios', deviceId: 'fake-ios-phone' }))
      s.expect(Locator.attr('data-floating-preview')).toBeAbsent()
    }),
  )
})
