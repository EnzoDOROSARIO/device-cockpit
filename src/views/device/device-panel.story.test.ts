import { Story } from '@effect/ui/testing'
import { describe, expect, it } from '@effect/vitest'
import { Effect } from 'effect'
import { DeviceStatusUnreadable } from '../queries/device-status.ts'
import { DevicePanel, ReadDevicePanelParams, ReadDeviceStatus } from './device-panel.ts'
import { DevicePanelMessage } from './device-panel-message.ts'

describe('DevicePanel story', () => {
  it.effect('reads its thread then the service status, and retries after a failure', () =>
    Effect.gen(function* () {
      const s = yield* Story.make(DevicePanel, {})
      s.expectExact(ReadDevicePanelParams)
      expect(s.model.status).toEqual({ _tag: 'Initial', waiting: false })
      expect(s.subscriptions).toEqual([])

      s.resolve(ReadDevicePanelParams, DevicePanelMessage.CompletedReadPanelParams({ params: { threadId: 'thread-1' } })).expectExact(ReadDeviceStatus)
      expect(s.model).toMatchObject({ restored: true, threadId: 'thread-1', status: { _tag: 'Initial', waiting: true } })

      s.resolve(ReadDeviceStatus, DevicePanelMessage.FailedReadDeviceStatus({ failure: new DeviceStatusUnreadable({ message: 'The connection dropped.' }) }))
      expect(s.model.status).toMatchObject({ _tag: 'Failure', previous: null, waiting: false })

      s.send(DevicePanelMessage.ClickedRetry()).expectExact(ReadDeviceStatus)
      expect(s.model.status).toMatchObject({ _tag: 'Failure', waiting: true })

      s.resolve(ReadDeviceStatus, DevicePanelMessage.SucceededReadDeviceStatus({ status: { state: 'off' } })).expectNone()
      expect(s.model.status).toEqual({ _tag: 'Success', value: { state: 'off' }, waiting: false })
    }),
  )

  it.effect('asks for nothing when opened without a thread', () =>
    Effect.gen(function* () {
      const s = yield* Story.make(DevicePanel, {})
      s.resolve(ReadDevicePanelParams, DevicePanelMessage.CompletedReadPanelParams({ params: {} })).expectNone()
      expect(s.model).toMatchObject({ restored: true, threadId: null, status: { _tag: 'Initial', waiting: false } })
    }),
  )
})
