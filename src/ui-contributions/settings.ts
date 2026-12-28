import type { UiContribution } from '@notrecode/runtime-contracts/ui'
import { deviceCockpitPluginId } from '../domain/device-cockpit-identity.ts'

export const settingsContributions: ReadonlyArray<UiContribution> = [
  {
    _tag: 'SettingsSection',
    plugin: deviceCockpitPluginId,
    id: `${deviceCockpitPluginId}.devices`,
    title: 'Devices',
    group: 'plugins',
    category: 'models',
    icon: 'monitor',
    keywords: 'devices ios simulator android emulator phone hub agent access project floating preview',
    description: 'Simulators, emulators and devices beside a thread.',
    source: {
      _tag: 'Island',
      module: `${deviceCockpitPluginId}/ui/settings`,
      path: 'ui/settings.js',
      style: 'ui/settings.css',
    },
  },
]
