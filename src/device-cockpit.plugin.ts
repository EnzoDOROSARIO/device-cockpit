import { Layer } from 'effect'
import { buildDeviceCockpitPlugin } from './device-cockpit-plugin.ts'
import { AgentCommands } from './server/agent-commands.ts'
import { DevicePlatformAndroid, DevicePlatformIos } from './server/device-platform.ts'
import { layerRealDeviceHub, layerRealDeviceService, layerRealDeviceTools } from './server/device-service-layer.ts'
import { makeNoopAgentCommands, makeUnavailablePlatform } from './server/device-service-real.ts'

const baseLayer = layerRealDeviceHub.pipe(Layer.provideMerge(layerRealDeviceTools))

const fallbackServices = Layer.mergeAll(
  Layer.succeed(DevicePlatformIos, makeUnavailablePlatform('ios')),
  Layer.succeed(DevicePlatformAndroid, makeUnavailablePlatform('android')),
  Layer.succeed(AgentCommands, makeNoopAgentCommands()),
)

const deviceServiceLayer = layerRealDeviceService.pipe(Layer.provide(fallbackServices), Layer.provide(baseLayer))

export default buildDeviceCockpitPlugin({ deviceServiceLayer })
