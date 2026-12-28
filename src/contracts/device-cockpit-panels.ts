import { deviceCockpitPluginId } from '../domain/device-cockpit-identity.ts'
import type { DevicePlatform } from '../domain/device-values.ts'

export const DEVICE_PANEL_KIND = `${deviceCockpitPluginId}.device`

export const DEVICE_PANEL_TITLE = 'Device'

export const DEVICE_PANEL_PARAMS = ['threadId', 'platform', 'deviceId', 'panelKey'] as const
export type DevicePanelParam = (typeof DEVICE_PANEL_PARAMS)[number]

export const DEVICE_PANEL_MODULE = `${deviceCockpitPluginId}/ui/device-panel`

export interface DevicePanelTarget {
  readonly threadId: string
  readonly platform?: DevicePlatform
  readonly deviceId?: string
}

export interface DevicePanelParams {
  readonly threadId: string
  readonly panelKey: string
  readonly platform?: DevicePlatform
  readonly deviceId?: string
}

const part = (value: string): string => encodeURIComponent(value)

export const devicePanelKey = (target: DevicePanelTarget): string => {
  const head = part(target.threadId)
  if (target.deviceId === undefined) {
    return target.platform === undefined ? `${head}:picker` : `${head}:picker:${target.platform}`
  }
  return target.platform === undefined ? `${head}:${part(target.deviceId)}` : `${head}:${target.platform}:${part(target.deviceId)}`
}

export const buildDevicePanelParams = (target: DevicePanelTarget): DevicePanelParams => ({
  threadId: target.threadId,
  panelKey: devicePanelKey(target),
  ...(target.platform === undefined ? null : { platform: target.platform }),
  ...(target.deviceId === undefined ? null : { deviceId: target.deviceId }),
})
