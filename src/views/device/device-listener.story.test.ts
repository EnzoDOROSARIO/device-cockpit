import { HtmlScene } from '@effect/ui/html/testing'
import { Locator, Story } from '@effect/ui/testing'
import { describe, expect, it } from '@effect/vitest'
import { Effect } from 'effect'
import { IslandEvents } from '@notrecode/web-plugin'
import { DEVICE_PANEL_KIND } from '../../contracts/device-cockpit-panels.ts'
import { iosPhone, iosTablet, readyState, sessionOf, targetParams } from '../testing/device-fixtures.ts'
import { ConfigureListener, DeviceListener, DeviceListenerMessage, ReadListenerSettings } from './device-listener.ts'

const agentSession = (deviceId: ReturnType<typeof sessionOf>['deviceId'], openedAs?: ReturnType<typeof sessionOf>['deviceId']) =>
  sessionOf({
    threadId: 'thread-1',
    deviceId,
    platform: 'ios',
    openedBy: 'agent',
    ...(openedAs === undefined ? null : { openedAs }),
  })

const panelOpen = (threadId: string, platform: 'ios' | 'android', deviceId: string, threadLabel = threadId) =>
  IslandEvents.RunCommand({
    command: 'panel.open',
    input: {
      kind: DEVICE_PANEL_KIND,
      params: targetParams(threadLabel, platform, deviceId),
      background: true,
    },
  })

const mounted = () =>
  Effect.gen(function* () {
    const s = yield* Story.make(DeviceListener, {})
    return s.expectExact(ConfigureListener).resolve(ConfigureListener, DeviceListenerMessage.Configured({ threadId: 'thread-1' }))
  })

describe('DevicePanelListener story', () => {
  it.effect('takes the first state as a baseline and opens background panels for new agent sessions only when floating previews are off', () =>
    Effect.gen(function* () {
      const s = yield* mounted()
      expect(s.subscriptions).toEqual(['device-listener-state'])
      const existing = agentSession(iosPhone)
      s.subscription('device-listener-state', DeviceListenerMessage.ReceivedState({ state: readyState({ sessions: [existing] }) }))
      expect(s.model).toMatchObject({ baseline: true, knownSessions: ['ios:fake-ios-phone:'] })
      expect(s.pending).toEqual([])
      expect(s.current.emitted).toEqual([])

      const next = agentSession(iosTablet)
      s.subscription(
        'device-listener-state',
        DeviceListenerMessage.ReceivedState({ state: readyState({ revision: 2, sessions: [existing, next] }) }),
      ).expectExact(ReadListenerSettings.make({ sessions: [next] }))
      s.resolve(
        ReadListenerSettings.make({ sessions: [next] }),
        DeviceListenerMessage.ListenerSettingsRead({ sessions: [next], autoShowFloating: false }),
      ).emitted(panelOpen('thread-1', 'ios', iosTablet))
      expect(s.model.knownSessions).toEqual(['ios:fake-ios-phone:', 'ios:fake-ios-tablet:'])

      const third = agentSession(iosTablet, iosTablet)
      s.subscription(
        'device-listener-state',
        DeviceListenerMessage.ReceivedState({ state: readyState({ revision: 3, sessions: [existing, next, third] }) }),
      ).expectExact(ReadListenerSettings.make({ sessions: [third] }))
      s.resolve(ReadListenerSettings.make({ sessions: [third] }), DeviceListenerMessage.ListenerSettingsRead({ sessions: [third], autoShowFloating: true }))
      expect(s.current.emitted).toEqual([])

      const person = sessionOf({ threadId: 'thread-1', deviceId: iosTablet, platform: 'ios', openedBy: 'person' })
      s.subscription(
        'device-listener-state',
        DeviceListenerMessage.ReceivedState({ state: readyState({ revision: 4, sessions: [existing, next, third, person] }) }),
      )
      expect(s.pending).toEqual([])
      expect(s.current.emitted).toEqual([])
    }),
  )

  it.effect('opens every new agent device in one state change and ignores settings failures', () =>
    Effect.gen(function* () {
      const s = yield* mounted()
      s.subscription('device-listener-state', DeviceListenerMessage.ReceivedState({ state: readyState({ sessions: [] }) }))
      const first = agentSession(iosPhone)
      const second = agentSession(iosTablet)
      s.subscription(
        'device-listener-state',
        DeviceListenerMessage.ReceivedState({ state: readyState({ revision: 2, sessions: [first, second] }) }),
      ).expectExact(ReadListenerSettings.make({ sessions: [first, second] }))
      s.resolve(
        ReadListenerSettings.make({ sessions: [first, second] }),
        DeviceListenerMessage.ListenerSettingsRead({ sessions: [first, second], autoShowFloating: false }),
      ).emitted(panelOpen('thread-1', 'ios', iosPhone), panelOpen('thread-1', 'ios', iosTablet))

      const third = agentSession(iosPhone, iosPhone)
      s.subscription(
        'device-listener-state',
        DeviceListenerMessage.ReceivedState({ state: readyState({ revision: 3, sessions: [first, second, third] }) }),
      ).expectExact(ReadListenerSettings.make({ sessions: [third] }))
      s.resolve(ReadListenerSettings.make({ sessions: [third] }), DeviceListenerMessage.ListenerSettingsFailed())
      expect(s.current.emitted).toEqual([])
    }),
  )

  it.effect('draws a hidden span and asks for no stream without a thread', () =>
    Effect.gen(function* () {
      const s = yield* HtmlScene.make(DeviceListener, {})
      s.resolve(ConfigureListener, DeviceListenerMessage.Configured({ threadId: '' }))
        .expect(Locator.attr('data-device-listener'))
        .toExist()
        .expect(Locator.attr('hidden'))
        .toExist()
      expect(s.subscriptions).toEqual([])
    }),
  )
})
