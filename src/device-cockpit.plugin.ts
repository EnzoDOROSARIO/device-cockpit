import { Effect, Layer, Path } from 'effect'
import { buildDeviceCockpitPlugin } from './device-cockpit-plugin.ts'
import { layerAgentCommands } from './server/agent-commands-layer.ts'
import { DevicePlatformAndroid } from './server/device-platform.ts'
import { layerDevicePlatformIos } from './server/device-platform-ios.ts'
import { resolveDeviceDataDir, layerRealDeviceHub, layerRealDeviceService, layerRealDeviceTools } from './server/device-service-layer.ts'
import { makeUnavailablePlatform } from './server/device-service-real.ts'
import { DeviceTools } from './server/device-tools.ts'

const baseLayer = layerRealDeviceHub.pipe(Layer.provideMerge(layerRealDeviceTools))

const agentCommandsLayer = Layer.unwrap(
  Effect.gen(function* () {
    const path = yield* Path.Path
    const tools = yield* DeviceTools
    const dataDir = yield* resolveDeviceDataDir(path)
    return layerAgentCommands({
      dataDir,
      agentEntryPath: tools.entryPath('agent'),
    })
  }),
)

const platformsLayer = Layer.provideMerge(
  Layer.mergeAll(layerDevicePlatformIos, Layer.succeed(DevicePlatformAndroid, makeUnavailablePlatform('android')), agentCommandsLayer),
  baseLayer,
)

const deviceServiceLayer = layerRealDeviceService.pipe(Layer.provide(platformsLayer))

export default buildDeviceCockpitPlugin({ deviceServiceLayer })
