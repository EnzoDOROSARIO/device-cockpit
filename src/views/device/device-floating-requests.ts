import { Mount } from '@effect/ui'
import { Effect, Option, Queue, Schema, Stream } from 'effect'
import { deviceCockpitPluginId } from '../../domain/device-cockpit-identity.ts'
import { DevicePlatform } from '../../domain/device-values.ts'
import { DeviceFloatingMessage } from './device-floating-message.ts'

export const DEVICE_FLOATING_REQUEST_EVENT = `${deviceCockpitPluginId}/floating-request`

export const DeviceFloatingRequest = Schema.Union([
  Schema.TaggedStruct('float', {
    threadId: Schema.NonEmptyString,
    platform: DevicePlatform,
    deviceId: Schema.NonEmptyString,
    name: Schema.String,
    version: Schema.String,
  }),
  Schema.TaggedStruct('docked', {
    threadId: Schema.NonEmptyString,
    platform: DevicePlatform,
    deviceId: Schema.NonEmptyString,
  }),
])
export type DeviceFloatingRequest = typeof DeviceFloatingRequest.Type

const decodeRequest = Schema.decodeUnknownOption(DeviceFloatingRequest)

export const decodeDeviceFloatingRequest = (value: unknown): DeviceFloatingRequest | null => {
  const decoded = decodeRequest(value)
  return Option.isSome(decoded) ? decoded.value : null
}

const defaultTarget = (): EventTarget | null => (typeof window === 'undefined' ? null : window)

export const emitDeviceFloatingRequest = (request: DeviceFloatingRequest, target: EventTarget | null = defaultTarget()): void => {
  if (target === null) {
    return
  }
  target.dispatchEvent(new CustomEvent(DEVICE_FLOATING_REQUEST_EVENT, { detail: request }))
}

export const listenDeviceFloatingRequests = (
  threadId: string,
  listener: (request: DeviceFloatingRequest) => void,
  target: EventTarget | null = defaultTarget(),
): (() => void) => {
  if (target === null) {
    return () => undefined
  }
  const handler = (event: Event): void => {
    if (!('detail' in event)) {
      return
    }
    const request = decodeDeviceFloatingRequest(event.detail)
    if (request === null || request.threadId !== threadId) {
      return
    }
    listener(request)
  }
  target.addEventListener(DEVICE_FLOATING_REQUEST_EVENT, handler)
  return () => {
    target.removeEventListener(DEVICE_FLOATING_REQUEST_EVENT, handler)
  }
}

export const DeviceFloatingRequestsMount = Mount.makeStream(
  'DeviceFloatingRequests',
  {
    args: {
      threadId: Schema.String,
    },
  },
  (_node: HTMLElement, initialArgs, changes) =>
    Stream.callback<DeviceFloatingMessage>(queue =>
      Effect.gen(function* () {
        let args = { ...initialArgs }
        let unlisten: (() => void) | null = null
        const listen = (): void => {
          unlisten?.()
          unlisten = listenDeviceFloatingRequests(args.threadId, request => {
            if (request._tag === 'float') {
              Queue.offerUnsafe(
                queue,
                DeviceFloatingMessage.FloatingRequested({
                  threadId: request.threadId,
                  platform: request.platform,
                  deviceId: request.deviceId,
                  name: request.name,
                  version: request.version,
                }),
              )
              return
            }
            Queue.offerUnsafe(queue, DeviceFloatingMessage.DockedRequested({ platform: request.platform, deviceId: request.deviceId }))
          })
        }
        yield* changes.pipe(
          Stream.runForEach(next =>
            Effect.sync(() => {
              args = { ...next }
              listen()
            }),
          ),
          Effect.forkScoped,
        )
        yield* Effect.acquireRelease(
          Effect.sync(() => {
            listen()
            return () => {
              unlisten?.()
              unlisten = null
            }
          }),
          cleanup => Effect.sync(cleanup),
        )
        return yield* Effect.never
      }),
    ),
)
