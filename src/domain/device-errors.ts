import { Schema } from 'effect'
import { DeviceToolFailureCode } from './device-tools.ts'

export class DeviceCockpitPersonOnly extends Schema.TaggedError<DeviceCockpitPersonOnly, { readonly brand: unique symbol }>()('DeviceCockpitPersonOnly', {
  message: Schema.String,
}) {}

export class DevicesOff extends Schema.TaggedError<DevicesOff, { readonly brand: unique symbol }>()('DevicesOff', {
  message: Schema.String,
}) {}

export class AgentAccessOff extends Schema.TaggedError<AgentAccessOff, { readonly brand: unique symbol }>()('AgentAccessOff', {
  message: Schema.String,
}) {}

export class DeviceNotOpen extends Schema.TaggedError<DeviceNotOpen, { readonly brand: unique symbol }>()('DeviceNotOpen', {
  message: Schema.String,
}) {}

export class DeviceChoiceNeeded extends Schema.TaggedError<DeviceChoiceNeeded, { readonly brand: unique symbol }>()('DeviceChoiceNeeded', {
  message: Schema.String,
}) {}

export class DeviceNotFound extends Schema.TaggedError<DeviceNotFound, { readonly brand: unique symbol }>()('DeviceNotFound', {
  message: Schema.String,
}) {}

export class DevicePlatformUnavailable extends Schema.TaggedError<DevicePlatformUnavailable, { readonly brand: unique symbol }>()('DevicePlatformUnavailable', {
  message: Schema.String,
}) {}

export class DeviceBootFailed extends Schema.TaggedError<DeviceBootFailed, { readonly brand: unique symbol }>()('DeviceBootFailed', {
  message: Schema.String,
}) {}

export class DeviceActionUnavailable extends Schema.TaggedError<DeviceActionUnavailable, { readonly brand: unique symbol }>()('DeviceActionUnavailable', {
  message: Schema.String,
}) {}

export class DeviceOperationFailed extends Schema.TaggedError<DeviceOperationFailed, { readonly brand: unique symbol }>()('DeviceOperationFailed', {
  message: Schema.String,
}) {}

export class DeviceInputInvalid extends Schema.TaggedError<DeviceInputInvalid, { readonly brand: unique symbol }>()('DeviceInputInvalid', {
  message: Schema.String,
}) {}

export class LiveTicketRefused extends Schema.TaggedError<LiveTicketRefused, { readonly brand: unique symbol }>()('LiveTicketRefused', {
  reason: Schema.Literals(['unknown', 'expired', 'not-open', 'ended', 'used']),
  message: Schema.String,
}) {}

export class LiveInputRefused extends Schema.TaggedError<LiveInputRefused, { readonly brand: unique symbol }>()('LiveInputRefused', {
  reason: Schema.Literals(['unknown-viewer', 'viewer-ended', 'expired', 'stale-batch', 'session-gone']),
  message: Schema.String,
}) {}

export class DeviceToolInstallFailed extends Schema.TaggedError<DeviceToolInstallFailed, { readonly brand: unique symbol }>()('DeviceToolInstallFailed', {
  tool: Schema.String,
  code: DeviceToolFailureCode,
  message: Schema.String,
  hint: Schema.String,
}) {}

export class LiveFrameTooLarge extends Schema.TaggedError<LiveFrameTooLarge, { readonly brand: unique symbol }>()('LiveFrameTooLarge', {
  length: Schema.Int,
  limit: Schema.Int,
  message: Schema.String,
}) {}

export class LiveFrameMalformed extends Schema.TaggedError<LiveFrameMalformed, { readonly brand: unique symbol }>()('LiveFrameMalformed', {
  message: Schema.String,
}) {}

export const DeviceCockpitOperationError = Schema.Union([
  DeviceCockpitPersonOnly,
  DevicesOff,
  AgentAccessOff,
  DeviceNotOpen,
  DeviceChoiceNeeded,
  DeviceNotFound,
  DevicePlatformUnavailable,
  DeviceBootFailed,
  DeviceActionUnavailable,
  DeviceOperationFailed,
  DeviceInputInvalid,
  LiveTicketRefused,
  LiveInputRefused,
  DeviceToolInstallFailed,
  LiveFrameTooLarge,
  LiveFrameMalformed,
])
export type DeviceCockpitOperationError = typeof DeviceCockpitOperationError.Type

export const personOnlyError = () =>
  new DeviceCockpitPersonOnly({ message: 'Only a person can use the Device panel. Agents use the device tools when agent access is on.' })

export const devicesOffError = () => new DevicesOff({ message: 'Devices are off. Turn on Use devices in Device settings before using the device tools.' })

export const agentAccessOffError = () =>
  new AgentAccessOff({
    message:
      'Agent access to devices is off. Ask the person to turn on Agents can use devices in Device settings. This stops normal agent use; an agent with a free shell can get around it.',
  })

export const deviceNotOpenError = (deviceId?: string) =>
  new DeviceNotOpen({
    message:
      deviceId === undefined
        ? 'No device is open in this thread. Call device_open first.'
        : `Device ${deviceId} is not open in this thread. Call device_open first.`,
  })

export const deviceChoiceNeededError = () => new DeviceChoiceNeeded({ message: 'Both iOS and Android devices are available. Choose a platform or a device.' })

export const deviceNotFoundError = (deviceId?: string) =>
  new DeviceNotFound({
    message:
      deviceId === undefined
        ? 'No device was found. Call device.list to see the available devices.'
        : `Device ${deviceId} was not found. Call device.list to see the available devices.`,
  })
