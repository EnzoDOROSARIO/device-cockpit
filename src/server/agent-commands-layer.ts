import { Effect, FileSystem, Layer, Path } from 'effect'
import { ChildProcessSpawner } from 'effect/process'
import type { DeviceCockpitOperationError } from '../domain/device-errors.ts'
import { AgentCommands } from './agent-commands.ts'
import { allowedHostEnvironment, makeEffectCommandHost } from './agent-command-host.ts'
import type { AgentCommandsOptions } from './agent-commands-real.ts'
import { makeAgentCommands } from './agent-commands-real.ts'

export const layerAgentCommands = (
  options: AgentCommandsOptions,
): Layer.Layer<AgentCommands, DeviceCockpitOperationError, FileSystem.FileSystem | Path.Path | ChildProcessSpawner.ChildProcessSpawner> =>
  Layer.effect(
    AgentCommands,
    Effect.gen(function* () {
      const fs = yield* FileSystem.FileSystem
      const path = yield* Path.Path
      const spawner = yield* ChildProcessSpawner.ChildProcessSpawner
      const proc = (globalThis as { process?: { env?: Record<string, string | undefined> } }).process
      const host = makeEffectCommandHost({
        fs,
        path,
        spawner,
        env: options.env ?? allowedHostEnvironment(proc?.env ?? {}),
      })
      return yield* makeAgentCommands(host, options)
    }),
  )
