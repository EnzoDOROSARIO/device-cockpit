import type { UiContribution } from '@notrecode/runtime-contracts/ui'
import { buildDeviceCockpitPlugin } from './src/device-cockpit-plugin.ts'
import { deviceCockpitPluginId } from './src/domain/device-cockpit-identity.ts'
import { layerFakeDeviceService } from './src/testing/fake-device-service.ts'

const livePreviewPanel: UiContribution = {
  _tag: 'PanelKind',
  plugin: deviceCockpitPluginId,
  id: 'deviceCockpit.livePreview',
  title: 'Live preview',
  description: 'A trial panel showing the live screen component with the fake device service.',
  icon: 'monitor',
  multiple: false,
  opensIn: 'main',
  pageColumn: false,
  keywords: 'live screen device preview trial',
  source: {
    _tag: 'Island',
    module: `${deviceCockpitPluginId}/ui/live-preview`,
    path: 'ui/live-preview.js',
    style: 'ui/live-preview.css',
  },
}

export default buildDeviceCockpitPlugin({ deviceServiceLayer: layerFakeDeviceService, extraUiContributions: [livePreviewPanel] })
