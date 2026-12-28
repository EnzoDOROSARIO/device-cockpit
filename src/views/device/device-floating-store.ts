import type { DeviceAutoShowMemory } from '../../domain/device-auto-show.ts'
import { emptyDeviceAutoShowMemory } from '../../domain/device-auto-show.ts'
import type { FloatingChoice } from '../../domain/device-floating-layout.ts'
import { emptyFloatingChoice } from '../../domain/device-floating-layout.ts'
import type { DevicePlatform } from '../../domain/device-values.ts'

export interface StoredFloatingActive {
  readonly key: string
  readonly threadId: string
  readonly platform: DevicePlatform
  readonly deviceId: string
  readonly openedAt: number
  readonly name: string
  readonly version: string
  readonly aspect: number
}

export interface StoredFloatingThread {
  readonly memory: DeviceAutoShowMemory
  readonly active: StoredFloatingActive | null
  readonly choice: FloatingChoice
}

const stores = new Map<string, StoredFloatingThread>()

const emptyThread = (): StoredFloatingThread => ({
  memory: emptyDeviceAutoShowMemory,
  active: null,
  choice: emptyFloatingChoice,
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
