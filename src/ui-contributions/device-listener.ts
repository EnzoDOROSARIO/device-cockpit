import type { UiContribution } from '@notrecode/runtime-contracts/ui'
import { deviceCockpitPluginId } from '../domain/device-cockpit-identity.ts'

export const deviceListenerContributions: ReadonlyArray<UiContribution> = [
  {
    _tag: 'SlotItem',
    plugin: deviceCockpitPluginId,
    slot: 'thread.header.actions',
    id: `${deviceCockpitPluginId}.listener`,
    title: 'Device panel listener',
    pinned: true,
    source: {
      _tag: 'Island',
      module: `${deviceCockpitPluginId}/ui/device-listener`,
      path: 'ui/device-listener.js',
    },
  },
]
