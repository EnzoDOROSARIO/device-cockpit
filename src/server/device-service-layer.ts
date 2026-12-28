import { Effect, FileSystem, Layer, Option, Path } from 'effect'
import { ChildProcessSpawner } from 'effect/process'
import { PluginControl, RuntimeConfig } from '@notrecode/runtime-contracts/services'
import { AgentCommands } from './agent-commands.ts'
import { DevicePlatformAndroid, DevicePlatformIos } from './device-platform.ts'
import { DeviceService } from './device-service.ts'
import type { DeviceOperationFailed } from '../domain/device-errors.ts'
import { makeRealDeviceService } from './device-service-real.ts'

export interface LayerRealDeviceServiceOptions {
  readonly dataDir?: string
  readonly nodePath?: string
  readonly npmPath?: string
  readonly packageDir?: string
  readonly env?: Readonly<Record<string, string | undefined>>
  readonly fetchImpl?: (url: string) => Promise<Response>
}

export const makeLayerRealDeviceService = (
  options: LayerRealDeviceServiceOptions = {},
): Layer.Layer<DeviceService, DeviceOperationFailed, FileSystem.FileSystem | Path.Path | ChildProcessSpawner.ChildProcessSpawner> =>
  Layer.effect(
    DeviceService,
    Effect.gen(function* () {
      const fs = yield* FileSystem.FileSystem
      const path = yield* Path.Path
      const spawner = yield* ChildProcessSpawner.ChildProcessSpawner
      const control = yield* Effect.serviceOption(PluginControl)
      const runtimeConfig = yield* Effect.serviceOption(RuntimeConfig)
      const home = Option.isSome(control) ? control.value.home : Option.isSome(runtimeConfig) ? runtimeConfig.value.home : ''
      const dataDir = options.dataDir ?? path.join(home, 'plugins', 'device-cockpit', 'data')
      const ios = yield* Effect.serviceOption(DevicePlatformIos)
      const android = yield* Effect.serviceOption(DevicePlatformAndroid)
      const commands = yield* Effect.serviceOption(AgentCommands)
      const service = yield* makeRealDeviceService({
        dataDir,
        fs,
        path,
        spawner,
        ...(options.nodePath === undefined ? null : { nodePath: options.nodePath }),
        ...(options.npmPath === undefined ? null : { npmPath: options.npmPath }),
        ...(options.packageDir === undefined ? null : { packageDir: options.packageDir }),
        ...(options.env === undefined ? null : { env: options.env }),
        ...(options.fetchImpl === undefined ? null : { fetchImpl: options.fetchImpl }),
        ...(Option.isSome(ios) ? { platformIos: ios.value } : null),
        ...(Option.isSome(android) ? { platformAndroid: android.value } : null),
        ...(Option.isSome(commands) ? { agentCommands: commands.value } : null),
      })
      return service
    }),
  )

export const layerRealDeviceService = makeLayerRealDeviceService()
