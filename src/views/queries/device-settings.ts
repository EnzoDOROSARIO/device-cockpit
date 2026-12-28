import { KernelClient } from '@notrecode/web-plugin/client'
import { explainError } from '@notrecode/web-plugin/errors'
import { Effect, Schema } from 'effect'
import { deviceCockpitSettingsRead, deviceCockpitSettingsSave, deviceCockpitToolsPlan } from '../../contracts/operations/index.ts'
import type { DeviceCockpitSettingsPatch } from '../../domain/device-settings.ts'
import { DeviceProject } from '../settings/device-settings-model.ts'

const DeviceProjectsAnswer = Schema.Struct({ projects: Schema.Array(DeviceProject) })

export class DeviceSettingsUnreadable extends Schema.TaggedError<DeviceSettingsUnreadable, { readonly brand: unique symbol }>()('DeviceSettingsUnreadable', {
  message: Schema.String,
}) {}

export class DeviceSettingsSaveFailed extends Schema.TaggedError<DeviceSettingsSaveFailed, { readonly brand: unique symbol }>()('DeviceSettingsSaveFailed', {
  message: Schema.String,
}) {}

export class DeviceToolsUnreadable extends Schema.TaggedError<DeviceToolsUnreadable, { readonly brand: unique symbol }>()('DeviceToolsUnreadable', {
  message: Schema.String,
}) {}

export class DeviceProjectsUnreadable extends Schema.TaggedError<DeviceProjectsUnreadable, { readonly brand: unique symbol }>()('DeviceProjectsUnreadable', {
  message: Schema.String,
}) {}

const unreadable = (error: unknown) => new DeviceSettingsUnreadable({ message: explainError(error).text })
const saveFailed = (error: unknown) => new DeviceSettingsSaveFailed({ message: explainError(error).text })
const toolsUnreadable = (error: unknown) => new DeviceToolsUnreadable({ message: explainError(error).text })
const projectsUnreadable = (error: unknown) => new DeviceProjectsUnreadable({ message: explainError(error).text })

export const readDeviceSettings = Effect.fn('readDeviceSettings')(function* () {
  const client = yield* KernelClient
  return yield* client.invoke(deviceCockpitSettingsRead, {}).pipe(Effect.mapError(unreadable))
})

export const saveDeviceSettings = Effect.fn('saveDeviceSettings')(function* (patch: DeviceCockpitSettingsPatch) {
  const client = yield* KernelClient
  const saved = yield* client.invoke(deviceCockpitSettingsSave, patch).pipe(Effect.mapError(saveFailed))
  return yield* client.invoke(deviceCockpitSettingsRead, {}).pipe(
    Effect.mapError(saveFailed),
    Effect.orElseSucceed(() => saved),
  )
})

export const readDeviceToolsPlan = Effect.fn('readDeviceToolsPlan')(function* () {
  const client = yield* KernelClient
  return yield* client.invoke(deviceCockpitToolsPlan, {}).pipe(Effect.mapError(toolsUnreadable))
})

export const readDeviceProjects = Effect.fn('readDeviceProjects')(function* () {
  const client = yield* KernelClient
  const listed = yield* client.invokeById('projects.list', { images: false }).pipe(Effect.mapError(projectsUnreadable))
  const answer = yield* Schema.decodeUnknownEffect(DeviceProjectsAnswer)(listed).pipe(Effect.mapError(projectsUnreadable))
  return answer.projects
})
