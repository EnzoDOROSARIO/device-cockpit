import { contribute } from '@notrecode/kernel/contribution'
import { definePlugin } from '@notrecode/kernel/plugin'
import { whenLoaded } from '@notrecode/kernel/when-loaded'
import { exposeTools } from '@notrecode/runtime-contracts/exposure'
import { contributeUi } from '@notrecode/runtime-contracts/ui'
import { serveUiFolder } from '@notrecode/runtime-contracts/ui-host'
import { Context, Effect, Layer } from 'effect'
import { deviceCockpitOperations } from './contracts/device-cockpit-operations.ts'
import { deviceCockpitServiceStatus } from './contracts/device-service-contract.ts'
import { deviceCockpitPluginId } from './domain/device-cockpit-identity.ts'
import { deviceCockpitViewExposures } from './exposures.ts'
import { DeviceService, layerDeviceService } from './server/device-service.ts'
import { deviceCockpitUiContributions } from './ui-metadata.ts'

/** The installation provides NOTREcode's modules and `effect` at load time, through the shims it writes into src/node_modules/. */
export default definePlugin({
  id: deviceCockpitPluginId,
  version: '0.1.0',
  operations: deviceCockpitOperations,
  setup: Effect.gen(function* () {
    const services = yield* Layer.build(layerDeviceService)
    const deviceService = Context.get(services, DeviceService)
    return [
      contribute(deviceCockpitServiceStatus).impl({ name: deviceCockpitPluginId, run: () => deviceService.status }),
      whenLoaded(exposeTools({ name: deviceCockpitPluginId, entries: deviceCockpitViewExposures })),
      yield* serveUiFolder({ plugin: deviceCockpitPluginId, root: import.meta.dirname }),
      contributeUi({ plugin: deviceCockpitPluginId, entries: deviceCockpitUiContributions }),
    ]
  }),
})
