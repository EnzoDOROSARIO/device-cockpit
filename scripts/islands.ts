export interface IslandEntry {
  readonly entry: string
  readonly name: string
}

export const ISLANDS: ReadonlyArray<IslandEntry> = [
  { entry: 'src/views/device/device-panel.ts', name: 'device-panel' },
  { entry: 'src/views/device/device-header.ts', name: 'device-header' },
  { entry: 'src/views/device/device-listener.ts', name: 'device-listener' },
  { entry: 'src/views/device/device-floating.ts', name: 'device-floating' },
  { entry: 'src/views/device/live-preview.ts', name: 'live-preview' },
  { entry: 'src/views/settings/device-settings.ts', name: 'settings' },
]
