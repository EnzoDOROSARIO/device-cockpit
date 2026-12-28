import { Layer } from 'effect'
import { buildDeviceCockpitPlugin } from './device-cockpit-plugin.ts'
import { AgentCommands } from './server/agent-commands.ts'
import { DevicePlatformAndroid } from './server/device-platform.ts'
import { layerDevicePlatformIos } from './server/device-platform-ios.ts'
import { layerRealDeviceHub, layerRealDeviceService, layerRealDeviceTools } from './server/device-service-layer.ts'
import { makeNoopAgentCommands, makeUnavailablePlatform } from './server/device-service-real.ts'

const baseLayer = layerRealDeviceHub.pipe(Layer.provideMerge(layerRealDeviceTools))

const platformsLayer = Layer.provideMerge(
  Layer.mergeAll(
    layerDevicePlatformIos,
    Layer.succeed(DevicePlatformAndroid, makeUnavailablePlatform('android')),
    Layer.succeed(AgentCommands, makeNoopAgentCommands()),
  ),
  baseLayer,
)

const deviceServiceLayer = layerRealDeviceService.pipe(Layer.provide(platformsLayer))

export default buildDeviceCockpitPlugin({ deviceServiceLayer })
