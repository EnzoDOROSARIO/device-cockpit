import { describe, expect, it } from '@effect/vitest'
import { Context, Effect, Layer } from 'effect'
import { DeviceService, layerDeviceService } from './device-service.ts'

describe('DeviceService', () => {
  it.effect('answers the service is off', () =>
    Effect.gen(function* () {
      const services = yield* Effect.scoped(Layer.build(layerDeviceService))
      const deviceService = Context.get(services, DeviceService)

      expect(yield* deviceService.status).toEqual({ state: 'off' })
    }),
  )
})
