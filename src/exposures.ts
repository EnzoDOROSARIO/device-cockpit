import type { ViewExposure } from '@notrecode/runtime-contracts/exposure'
import { deviceCockpitServiceStatus } from './contracts/device-service-contract.ts'

export const deviceCockpitViewExposures: ReadonlyArray<ViewExposure> = [
  { _tag: 'View', operation: deviceCockpitServiceStatus.id, reason: 'The Device panel reads the device service status with it.' },
]
