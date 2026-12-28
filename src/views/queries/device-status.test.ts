import { describe, expect, it } from '@effect/vitest'
import { Effect } from 'effect'
import { makeFakeKernelClient } from '../testing/fake-kernel-client.ts'
import { deviceCockpitKernel } from '../testing/device-cockpit-kernel.ts'
import { DeviceStatusUnreadable, readDeviceStatus } from './device-status.ts'

describe('readDeviceStatus', () => {
  it.effect('reads the service status through the kernel', () =>
    Effect.gen(function* () {
      const kernel = yield* deviceCockpitKernel

      const status = yield* readDeviceStatus().pipe(Effect.provide(kernel.layer))

      expect(status).toEqual({ state: 'off' })
      expect(kernel.calls()).toEqual([{ operation: 'deviceCockpit.service.status', input: {} }])
    }),
  )

  it.effect('fails in the page’s words when the call itself does not go through', () =>
    Effect.gen(function* () {
      const error = yield* Effect.flip(readDeviceStatus().pipe(Effect.provide(makeFakeKernelClient([]).layer)))

      expect(error).toBeInstanceOf(DeviceStatusUnreadable)
      expect(error.message).toMatch(/^Fake kernel client answers no deviceCockpit\.service\.status/u)
    }),
  )
})
