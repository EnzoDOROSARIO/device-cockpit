import { Effect } from 'effect'
import { pageHandlerEntries } from '../../server/handlers/index.ts'
import { makeFakeDeviceService } from '../../testing/fake-device-service.ts'
import type { FakeDeviceServiceShape } from '../../testing/fake-device-service.ts'
import { kernelForEntries } from '../../testing/handler-kernel.ts'
import type { FakeKernelClient } from './fake-kernel-client.ts'
export const deviceWorkspaceKernel: Effect.Effect<{ readonly service: FakeDeviceServiceShape; readonly kernel: FakeKernelClient }> = Effect.gen(function* () {
  const service = yield* makeFakeDeviceService()
  const kernel = kernelForEntries(pageHandlerEntries(service))
  return { service, kernel }
})
