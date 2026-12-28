import type { DeviceAutoShowMemory } from '../../domain/device-auto-show.ts'
import { emptyDeviceAutoShowMemory } from '../../domain/device-auto-show.ts'
import type { FloatingRect } from '../../domain/device-floating-layout.ts'
import type { DevicePlatform } from '../../domain/device-values.ts'

export interface StoredFloatingActive {
  readonly key: string
  readonly threadId: string
  readonly platform: DevicePlatform
  readonly deviceId: string
  readonly openedAt: number
  readonly name: string
  readonly version: string
}

export interface StoredFloatingThread {
  readonly memory: DeviceAutoShowMemory
  readonly active: StoredFloatingActive | null
  readonly rect: FloatingRect | null
}

const stores = new Map<string, StoredFloatingThread>()

const emptyThread = (): StoredFloatingThread => ({
  memory: emptyDeviceAutoShowMemory,
  active: null,
  rect: null,
})

export const readDeviceFloatingStore = (threadId: string): StoredFloatingThread => stores.get(threadId) ?? emptyThread()

export const writeDeviceFloatingStore = (threadId: string, value: StoredFloatingThread): void => {
  if (threadId !== '') {
    stores.set(threadId, value)
  }
}

export const resetDeviceFloatingStores = (): void => {
  stores.clear()
}
