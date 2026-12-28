import { HtmlLocator, HtmlScene } from '@effect/ui/html/testing'
import { Locator } from '@effect/ui/testing'
import { describe, it } from '@effect/vitest'
import { Effect } from 'effect'
import { DeviceStatusUnreadable } from '../queries/device-status.ts'
import { DevicePanel, ReadDevicePanelParams, ReadDeviceStatus } from './device-panel.ts'
import { DevicePanelMessage } from './device-panel-message.ts'

const statusOff = DevicePanelMessage.SucceededReadDeviceStatus({ status: { state: 'off' } })

const openedScene = (params: Readonly<Record<string, string>> = { threadId: 'thread-1' }) =>
  Effect.gen(function* () {
    const s = yield* HtmlScene.make(DevicePanel, {})
    return s.resolve(ReadDevicePanelParams, DevicePanelMessage.CompletedReadPanelParams({ params }))
  })

describe('DevicePanel scene', () => {
  it.effect('shows a loading state, then the off service status and the empty state once the status arrives', () =>
    Effect.gen(function* () {
      const s = yield* HtmlScene.make(DevicePanel, {})
      s.expect(HtmlLocator.role('status', { name: 'Loading the Device panel' }))
        .toExist()
        .resolve(ReadDevicePanelParams, DevicePanelMessage.CompletedReadPanelParams({ params: { threadId: 'thread-1' } }))
        .expectExact(ReadDeviceStatus)
        .expect(HtmlLocator.role('status', { name: 'Loading the device service status' }))
        .toExist()
        .resolve(ReadDeviceStatus, statusOff)
        .expect(HtmlLocator.role('status'))
        .toBeAbsent()
        .expect(HtmlLocator.role('heading', { level: 1 }))
        .toHaveText('Device')
        .expect(Locator.attr('data-device-service-status', 'off'))
        .toHaveText('Off')
        .expect(Locator.attr('data-device-empty'))
        .toHaveText(/No devices yet.*iOS simulators, Android emulators and Android phones/)
    }),
  )

  it.effect('asks for nothing and says to open it beside a thread when no thread is named', () =>
    Effect.gen(function* () {
      const s = yield* openedScene({})
      s.expectNone()
        .expect(Locator.attr('data-device-service-status'))
        .toBeAbsent()
        .expect(Locator.attr('data-device-no-thread'))
        .toHaveText(/Open beside a thread.*thread header/)
    }),
  )

  it.effect('shows a failed read with Retry, and clears it once the status reads again', () =>
    Effect.gen(function* () {
      const s = yield* openedScene()
      s.resolve(ReadDeviceStatus, DevicePanelMessage.FailedReadDeviceStatus({ failure: new DeviceStatusUnreadable({ message: 'The connection dropped.' }) }))
        .expect(HtmlLocator.role('alert'))
        .toHaveText(/The connection dropped/)
        .click(HtmlLocator.role('button', { name: 'Retry' }))
        .expectExact(ReadDeviceStatus)
        .resolve(ReadDeviceStatus, statusOff)
        .expect(HtmlLocator.role('alert'))
        .toBeAbsent()
        .expect(Locator.attr('data-device-service-status', 'off'))
        .toExist()
        .expect(Locator.attr('data-device-empty'))
        .toExist()
    }),
  )
})
