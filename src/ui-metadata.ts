import type { UiContribution } from '@notrecode/runtime-contracts/ui'
import { DEVICE_PANEL_KIND, DEVICE_PANEL_MODULE, DEVICE_PANEL_PARAMS, DEVICE_PANEL_TITLE } from './contracts/device-cockpit-panels.ts'
import { deviceCockpitPluginId, deviceCockpitPluginName } from './domain/device-cockpit-identity.ts'

const devicePanelKind = {
  _tag: 'PanelKind',
  plugin: deviceCockpitPluginId,
  id: DEVICE_PANEL_KIND,
  title: DEVICE_PANEL_TITLE,
  description: `The devices of one NOTREcode thread, in ${deviceCockpitPluginName}, still being built.`,
  icon: 'monitor',
  multiple: true,
  params: DEVICE_PANEL_PARAMS,
  threadLauncher: true,
  opensIn: 'beside',
  keywords: 'device devices ios simulator android emulator phone mobile',
  source: {
    _tag: 'Island',
    module: DEVICE_PANEL_MODULE,
    path: 'ui/device-panel.js',
    style: 'ui/device-panel.css',
  },
} satisfies UiContribution

export const deviceCockpitUiContributions: ReadonlyArray<UiContribution> = [devicePanelKind]
