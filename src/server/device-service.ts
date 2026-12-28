import { Context, Effect, Layer } from 'effect'
import { deviceCockpitPluginId } from '../domain/device-cockpit-identity.ts'
import { offDeviceServiceStatus } from '../domain/device-service.ts'
import type { DeviceServiceStatus } from '../domain/device-service.ts'

export interface DeviceServiceShape {
  readonly status: Effect.Effect<DeviceServiceStatus>
}

export class DeviceService extends Context.Service<DeviceService, DeviceServiceShape>()(`${deviceCockpitPluginId}/server/DeviceService`) {}

export const makeDeviceService = (status: DeviceServiceStatus = offDeviceServiceStatus): DeviceServiceShape =>
  DeviceService.of({ status: Effect.succeed(status) })

export const layerDeviceService = Layer.succeed(DeviceService, makeDeviceService())
