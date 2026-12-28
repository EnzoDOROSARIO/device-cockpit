import type { UiContribution } from '@notrecode/runtime-contracts/ui'
import { deviceCockpitPluginId } from '../domain/device-cockpit-identity.ts'

export const floatingWindowContributions: ReadonlyArray<UiContribution> = [
  {
    _tag: 'SlotItem',
    plugin: deviceCockpitPluginId,
    slot: 'thread.body',
    id: `${deviceCockpitPluginId}.floating`,
    title: 'Floating device preview',
    after: ['core:timeline'],
    rank: 450,
    source: {
      _tag: 'Island',
      module: `${deviceCockpitPluginId}/ui/device-floating`,
      path: 'ui/device-floating.js',
      style: 'ui/device-floating.css',
    },
  },
]
