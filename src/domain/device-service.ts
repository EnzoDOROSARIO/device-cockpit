import { Schema } from 'effect'

/** The state of the device service as the legacy status reports it. */
export const DeviceServiceState = Schema.Literals(['off', 'idle', 'installing', 'starting', 'ready', 'failed'])
export type DeviceServiceState = typeof DeviceServiceState.Type

export const DeviceServiceStatus = Schema.Struct({ state: DeviceServiceState })
export type DeviceServiceStatus = typeof DeviceServiceStatus.Type

export const offDeviceServiceStatus: DeviceServiceStatus = { state: 'off' }
