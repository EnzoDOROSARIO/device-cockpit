import { KernelClient } from '@notrecode/web-plugin/client'
import { explainError } from '@notrecode/web-plugin/errors'
import { Effect, Schema, Stream } from 'effect'
import type { Stream as EffectStream } from 'effect'
import {
  deviceCockpitSettingsRead,
  deviceCockpitSettingsSave,
  deviceCockpitStateRefresh,
  deviceCockpitStateWatch,
  deviceCockpitToolsCancel,
  deviceCockpitToolsInstall,
  deviceCockpitToolsPlan,
} from '../../contracts/operations/index.ts'
import type { DeviceCockpitSettings, DeviceCockpitSettingsPatch } from '../../domain/device-settings.ts'
import type { DeviceCockpitState } from '../../domain/device-state.ts'
import type { DeviceToolCancelResult, DeviceToolFailureCode, DeviceToolInstallResult, DeviceToolName, DeviceToolPlan } from '../../domain/device-tools.ts'
import { DeviceToolFailureCode as DeviceToolFailureCodeSchema, DeviceToolFailureCodeValues, deviceToolFailure } from '../../domain/device-tools.ts'

export class DeviceSetupUnreadable extends Schema.TaggedError<DeviceSetupUnreadable, { readonly brand: unique symbol }>()('DeviceSetupUnreadable', {
  message: Schema.String,
}) {}

export class DeviceToolSetupFailed extends Schema.TaggedError<DeviceToolSetupFailed, { readonly brand: unique symbol }>()('DeviceToolSetupFailed', {
  tool: Schema.Literals(['hub', 'agent', 'androidPhoneHelper']),
  code: DeviceToolFailureCodeSchema,
  message: Schema.String,
  hint: Schema.String,
}) {}

const unreadable = (error: unknown): DeviceSetupUnreadable => new DeviceSetupUnreadable({ message: explainError(error).text })

const isFailureCode = (value: unknown): value is DeviceToolFailureCode =>
  typeof value === 'string' && (DeviceToolFailureCodeValues as ReadonlyArray<string>).includes(value)

const toolFailure = (tool: DeviceToolName, error: unknown): DeviceToolSetupFailed => {
  if (typeof error === 'object' && error !== null && '_tag' in error && error._tag === 'DeviceToolInstallFailed') {
    const code = 'code' in error ? error.code : undefined
    const message = 'message' in error ? error.message : undefined
    const hint = 'hint' in error ? error.hint : undefined
    if (isFailureCode(code) && typeof message === 'string' && typeof hint === 'string') {
      return new DeviceToolSetupFailed({ tool, code, message, hint })
    }
  }
  const fallback = deviceToolFailure(tool, 'other')
  return new DeviceToolSetupFailed({ tool, code: 'other', message: explainError(error).text, hint: fallback.hint })
}

export const readDeviceSetupSettings = Effect.fn('readDeviceSetupSettings')(function* () {
  const client = yield* KernelClient
  return yield* client.invoke(deviceCockpitSettingsRead, {}).pipe(Effect.mapError(unreadable))
})

export const saveDeviceSetupSettings = Effect.fn('saveDeviceSetupSettings')(function* (patch: DeviceCockpitSettingsPatch) {
  const client = yield* KernelClient
  return yield* client.invoke(deviceCockpitSettingsSave, patch).pipe(Effect.mapError(unreadable))
})

export const readDeviceToolPlan = Effect.fn('readDeviceToolPlan')(function* () {
  const client = yield* KernelClient
  return yield* client.invoke(deviceCockpitToolsPlan, {}).pipe(Effect.mapError(unreadable))
})

export const installDeviceTool = Effect.fn('installDeviceTool')(function* (tool: DeviceToolName) {
  const client = yield* KernelClient
  return yield* client.invoke(deviceCockpitToolsInstall, { tool, confirm: true }).pipe(Effect.mapError(error => toolFailure(tool, error)))
})

export const cancelDeviceTool = Effect.fn('cancelDeviceTool')(function* (tool: DeviceToolName) {
  const client = yield* KernelClient
  return yield* client.invoke(deviceCockpitToolsCancel, { tool }).pipe(Effect.mapError(unreadable))
})

export const refreshDeviceSetupState = Effect.fn('refreshDeviceSetupState')(function* () {
  const client = yield* KernelClient
  return yield* client.invoke(deviceCockpitStateRefresh, {}).pipe(Effect.mapError(unreadable))
})

const failedStateStream = (message: string): Effect.Effect<EffectStream.Stream<DeviceCockpitState, DeviceSetupUnreadable>, DeviceSetupUnreadable> =>
  Effect.fail(new DeviceSetupUnreadable({ message }))

export const deviceSetupStateChanges = Stream.unwrap(
  Effect.gen(function* () {
    const client = yield* KernelClient
    return client.stream(deviceCockpitStateWatch, {}).pipe(Stream.catch(error => Stream.unwrap(failedStateStream(unreadable(error).message))))
  }),
)

export type SetupSettings = DeviceCockpitSettings
export type SetupPlan = DeviceToolPlan
export type SetupInstallResult = DeviceToolInstallResult
export type SetupCancelResult = DeviceToolCancelResult
