import { Context, Effect, Layer } from 'effect'
import { deviceCockpitServiceStatus } from '../../contracts/device-service-contract.ts'
import { DeviceService, layerDeviceService } from '../../server/device-service.ts'
import { answerOperation, makeFakeKernelClient } from './fake-kernel-client.ts'
import type { FakeKernelClient } from './fake-kernel-client.ts'

/** The plugin's real operations behind the page's kernel client, as the views read them. */
export const deviceCockpitKernel: Effect.Effect<FakeKernelClient> = Effect.gen(function* () {
  const services = yield* Effect.scoped(Layer.build(layerDeviceService))
  const deviceService = Context.get(services, DeviceService)
  return makeFakeKernelClient([answerOperation(deviceCockpitServiceStatus, () => deviceService.status)])
})
