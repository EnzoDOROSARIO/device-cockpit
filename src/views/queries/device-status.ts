import { KernelClient } from '@notrecode/web-plugin/client'
import { explainError } from '@notrecode/web-plugin/errors'
import { Effect, Schema } from 'effect'
import { deviceCockpitServiceStatus } from '../../contracts/device-service-contract.ts'

export class DeviceStatusUnreadable extends Schema.TaggedError<DeviceStatusUnreadable, { readonly brand: unique symbol }>()('DeviceStatusUnreadable', {
  message: Schema.String,
}) {}

export const readDeviceStatus = Effect.fn('readDeviceStatus')(function* () {
  const client = yield* KernelClient
  return yield* client.invoke(deviceCockpitServiceStatus, {}).pipe(Effect.mapError(error => new DeviceStatusUnreadable({ message: explainError(error).text })))
})
