import { KernelClient } from '@notrecode/web-plugin/client'
import { Effect, Schema, Stream } from 'effect'
import type { Stream as EffectStream } from 'effect'
import {
  deviceCockpitOpen,
  deviceCockpitSettingsRead,
  deviceCockpitShutdown,
  deviceCockpitStateRefresh,
  deviceCockpitStateWatch,
} from '../../contracts/operations/index.ts'
import type { OpenDeviceRequest, ShutDownDeviceRequest } from '../../domain/device-agent.ts'
import type { DeviceCockpitState } from '../../domain/device-state.ts'
import { failureMessage } from '../device/device-list.ts'

export class DeviceCockpitUnreadable extends Schema.TaggedError<DeviceCockpitUnreadable, { readonly brand: unique symbol }>()('DeviceCockpitUnreadable', {
  message: Schema.String,
}) {}

const unreadable = (error: unknown, fallback: string): DeviceCockpitUnreadable => new DeviceCockpitUnreadable({ message: failureMessage(error, fallback) })

const failedStateStream = (message: string): Effect.Effect<EffectStream.Stream<DeviceCockpitState, DeviceCockpitUnreadable>, DeviceCockpitUnreadable> =>
  Effect.fail(new DeviceCockpitUnreadable({ message }))

export const deviceStateChanges = Stream.unwrap(
  Effect.gen(function* () {
    const client = yield* KernelClient
    return client
      .stream(deviceCockpitStateWatch, {})
      .pipe(Stream.catch(error => Stream.unwrap(failedStateStream(unreadable(error, 'The device state could not be read.').message))))
  }),
)

export const refreshDeviceState = Effect.fn('refreshDeviceState')(function* () {
  const client = yield* KernelClient
  return yield* client.invoke(deviceCockpitStateRefresh, {}).pipe(Effect.mapError(error => unreadable(error, 'The device list could not be refreshed.')))
})

export const openDevice = Effect.fn('openDevice')(function* (input: OpenDeviceRequest) {
  const client = yield* KernelClient
  return yield* client.invoke(deviceCockpitOpen, input).pipe(Effect.mapError(error => unreadable(error, 'The device could not be opened.')))
})

export const shutdownDevice = Effect.fn('shutdownDevice')(function* (input: ShutDownDeviceRequest) {
  const client = yield* KernelClient
  return yield* client.invoke(deviceCockpitShutdown, input).pipe(Effect.mapError(error => unreadable(error, 'The device could not be stopped.')))
})

export const readDeviceSettings = Effect.fn('readDeviceSettings')(function* () {
  const client = yield* KernelClient
  return yield* client.invoke(deviceCockpitSettingsRead, {}).pipe(Effect.mapError(error => unreadable(error, 'The device settings could not be read.')))
})
