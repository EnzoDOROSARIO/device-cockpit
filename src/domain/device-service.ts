import { Schema } from 'effect'

/** The state of the device service: there are no devices yet, so the service is off. */
export const DeviceServiceState = Schema.Literals(['off'])
export type DeviceServiceState = typeof DeviceServiceState.Type

export const DeviceServiceStatus = Schema.Struct({ state: DeviceServiceState })
export type DeviceServiceStatus = typeof DeviceServiceStatus.Type

export const offDeviceServiceStatus: DeviceServiceStatus = { state: 'off' }
