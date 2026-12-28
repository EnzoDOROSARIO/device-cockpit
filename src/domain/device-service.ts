import { Schema } from 'effect'

export const ServiceStatusState = Schema.Literals(['off', 'idle', 'installing', 'starting', 'ready', 'failed'])
export type ServiceStatusState = typeof ServiceStatusState.Type

export const DeviceServiceStatus = Schema.Struct({ state: ServiceStatusState })
export type DeviceServiceStatus = typeof DeviceServiceStatus.Type

export const offDeviceServiceStatus: DeviceServiceStatus = { state: 'off' }
