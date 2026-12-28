import { Schema } from 'effect'

export const DeviceServiceState = Schema.Literals(['off'])
export type DeviceServiceState = typeof DeviceServiceState.Type

export const DeviceServiceStatus = Schema.Struct({ state: DeviceServiceState })
export type DeviceServiceStatus = typeof DeviceServiceStatus.Type

export const offDeviceServiceStatus: DeviceServiceStatus = { state: 'off' }
