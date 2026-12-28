import { deviceCockpitPluginId } from '../domain/device-cockpit-identity.ts'

export const DEVICE_PANEL_KIND = `${deviceCockpitPluginId}.device`

export const DEVICE_PANEL_TITLE = 'Device'

export const DEVICE_PANEL_PARAMS = ['threadId'] as const
export type DevicePanelParam = (typeof DEVICE_PANEL_PARAMS)[number]

export const DEVICE_PANEL_MODULE = `${deviceCockpitPluginId}/ui/device-panel`
