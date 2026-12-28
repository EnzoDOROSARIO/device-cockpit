import type { UiContribution } from '@notrecode/runtime-contracts/ui'
import { deviceCockpitPluginId } from '../domain/device-cockpit-identity.ts'

export const deviceHeaderContributions: ReadonlyArray<UiContribution> = [
  {
    _tag: 'SlotItem',
    plugin: deviceCockpitPluginId,
    slot: 'thread.header.actions',
    id: `${deviceCockpitPluginId}.header`,
    title: 'Device',
    pinned: true,
    source: {
      _tag: 'Island',
      module: `${deviceCockpitPluginId}/ui/device-header`,
      path: 'ui/device-header.js',
      style: 'ui/device-header.css',
    },
  },
]
