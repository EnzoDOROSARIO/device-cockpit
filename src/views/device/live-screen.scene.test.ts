import { HtmlLocator, HtmlScene } from '@effect/ui/html/testing'
import { Locator, Story } from '@effect/ui/testing'
import { describe, expect, it } from '@effect/vitest'
import { Effect } from 'effect'
import { liveScreenAccessibleName } from '../../domain/device-live-copy.ts'
import { initialLiveScreenState } from './live-screen-state.ts'
import type { LiveScreenState } from './live-screen-state.ts'
import { LiveScreen, LiveScreenMessage, LiveScreenMount } from './live-screen.ts'

const props = {
  threadId: 'thread-1',
  deviceId: 'fake-ios-phone',
  platform: 'ios' as const,
  deviceName: 'Fake iPhone 17',
  deviceDescription: 'localhost · Fake iOS 1.0',
  reserveRail: true,
}

const mountArgs = (generation = 0, overrides: Partial<{ readonly platform: 'ios' | 'android' }> = {}) => ({
  threadId: props.threadId,
  deviceId: props.deviceId,
  platform: overrides.platform ?? props.platform,
  generation,
  onPictureSource: null,
  onInputControl: null,
})

const streamingState = (overrides: Partial<LiveScreenState> = {}): LiveScreenState => ({
  ...initialLiveScreenState,
  phase: 'streaming',
  hasPicture: true,
  inputConnected: true,
  orientation: 'landscape_left',
  media: 'h264',
  ...overrides,
})

describe('LiveScreen scene', () => {
  it.effect('shows the connecting view, then a live canvas, pills and the alert with Reconnect', () =>
    Effect.gen(function* () {
      const s = yield* HtmlScene.make(LiveScreen, props)
      s.expect(HtmlLocator.role('status'))
        .toExist()
        .expect(Locator.text('Fake iPhone 17'))
        .toExist()
        .expect(Locator.text('localhost · Fake iOS 1.0'))
        .toExist()
        .expect(Locator.text('Connecting video…'))
        .toExist()
        .expect(Locator.attr('data-live-loading-tile'))
        .toExist()
        .expect(Locator.attr('data-live-spinner'))
        .toExist()
        .expect(HtmlLocator.role('progressbar', { name: 'Step 2 of 2: connect video' }))
        .toExist()
        .expect(HtmlLocator.role('application', { name: liveScreenAccessibleName('ios') }))
        .toExist()
        .expect(Locator.attr('data-live-frame'))
        .toExist()
        .expect(Locator.attr('data-live-phase', 'connecting'))
        .toExist()
        .expectMount(LiveScreenMount(mountArgs()))

      s.mounted(LiveScreenMount, streamingState())
        .expect(HtmlLocator.role('status'))
        .toBeAbsent()
        .expect(Locator.attr('data-live-phase', 'streaming'))
        .toExist()
        .expect(Locator.attr('data-live-orientation', 'landscape_left'))
        .toExist()
        .expect(Locator.attr('data-live-media', 'h264'))
        .toExist()
        .expect(Locator.attr('data-live-input-connected', 'true'))
        .toExist()
        .expect(Locator.attr('data-live-waiting'))
        .toBeAbsent()
        .expectMount(LiveScreenMount(mountArgs()))

      s.mounted(
        LiveScreenMount,
        streamingState({
          phase: 'connecting',
          inputConnected: false,
          waitingPill: 'Waiting for device video…',
          inputPill: 'Input disconnected (Simulator input is unavailable), reconnecting…',
        }),
      )
        .expect(Locator.attr('data-live-waiting'))
        .toHaveText('Waiting for device video…')
        .expect(Locator.attr('data-live-input-pill'))
        .toHaveText('Input disconnected (Simulator input is unavailable), reconnecting…')
        .expect(HtmlLocator.role('status'))
        .toBeAbsent()
        .expectMount(LiveScreenMount(mountArgs()))

      s.mounted(
        LiveScreenMount,
        streamingState({
          phase: 'error',
          hasPicture: false,
          error: 'No video received from the device. Reconnect to try again.',
          orientation: null,
          media: null,
        }),
      )
        .expect(HtmlLocator.role('status'))
        .toBeAbsent()
        .expect(HtmlLocator.role('alert'))
        .toHaveText(/No video received from the device/)
        .click(HtmlLocator.role('button', { name: 'Reconnect' }))
        .expect(HtmlLocator.role('alert'))
        .toBeAbsent()
        .expect(HtmlLocator.role('status'))
        .toExist()
        .expect(Locator.attr('data-live-phase', 'connecting'))
        .toExist()
        .expectMount(LiveScreenMount(mountArgs(1)))
    }),
  )

  it.effect('names the Android screen and shows a loading retry detail', () =>
    Effect.gen(function* () {
      const s = yield* HtmlScene.make(LiveScreen, {
        threadId: props.threadId,
        deviceId: props.deviceId,
        platform: 'android',
        reserveRail: true,
      })
      s.expect(HtmlLocator.role('application', { name: liveScreenAccessibleName('android') }))
        .toExist()
        .expectMount(LiveScreenMount(mountArgs(0, { platform: 'android' })))
      s.mounted(LiveScreenMount, {
        ...initialLiveScreenState,
        retryDetail: 'Device stream connection failed. Reconnecting…',
      })
        .expect(Locator.text('Device stream connection failed. Reconnecting…'))
        .toExist()
        .expect(Locator.attr('data-live-loading'))
        .toExist()
        .expectMount(LiveScreenMount(mountArgs(0, { platform: 'android' })))
    }),
  )
  it.effect('renders overlay slot content inside the picture frame', () =>
    Effect.gen(function* () {
      const s = yield* HtmlScene.make(LiveScreen, props, {
        slots: h => ({ overlay: h.div.attr('data-test-overlay', '') }),
      })
      s.expect(Locator.inside(Locator.attr('data-live-frame'), Locator.attr('data-test-overlay'))).toExist()
      s.expectMount(LiveScreenMount(mountArgs()))
    }),
  )
})

describe('LiveScreen story', () => {
  it.effect('keeps the latest state and restarts its mount when Reconnect is pressed', () =>
    Effect.gen(function* () {
      const s = yield* Story.make(LiveScreen, props)
      expect(s.model).toEqual({ state: initialLiveScreenState, generation: 0 })
      expect(s.subscriptions).toEqual([])
      s.send(LiveScreenMessage.ChangedState({ state: streamingState() }))
      expect(s.model.state).toEqual(streamingState())
      s.send(LiveScreenMessage.ClickedReconnect())
      expect(s.model).toEqual({ state: initialLiveScreenState, generation: 1 })
    }),
  )
})
