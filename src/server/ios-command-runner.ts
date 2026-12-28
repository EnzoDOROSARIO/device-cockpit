import { constants } from 'node:fs'
import { access, stat } from 'node:fs/promises'
import { delimiter, join } from 'node:path'
import { Effect } from 'effect'
import { DeviceOperationFailed } from '../domain/device-errors.ts'
import type { DeviceCockpitOperationError } from '../domain/device-errors.ts'
import { makeSpawnCommandRunner as makeRawSpawnCommandRunner, pickCommandEnvironment } from './command-runner.ts'
import type { CommandEnvironment, CommandOptions } from './command-runner.ts'

export type { CommandEnvironment, CommandOptions }

export interface CommandResult {
  readonly stdout: string
  readonly stderr: string
  readonly exitCode: number | null
  readonly signal: NodeJS.Signals | null
}

export interface CommandRunner {
  readonly run: (command: string, args: ReadonlyArray<string>, options: CommandOptions) => Effect.Effect<CommandResult, DeviceCockpitOperationError>
}

const decoder = new TextDecoder()

const withoutDetail = (args: ReadonlyArray<string>): string => {
  const visible = args.slice(0, 4).join(' ')
  return args.length > 4 ? `${visible} …` : visible
}

export const makeSpawnCommandRunner = (env: CommandEnvironment): CommandRunner => {
  const raw = makeRawSpawnCommandRunner(env, {
    describeCommand: (command, args) => `${command} ${withoutDetail(args)}`,
  })
  return {
    run: (command, args, options) =>
      Effect.gen(function* () {
        const result = yield* raw.run(command, args, options)
        if (result.exitCode !== 0) {
          const detail = result.stderr.trim() || (result.signal !== null ? `stopped by ${result.signal}` : `exit code ${result.exitCode ?? 'unknown'}`)
          return yield* Effect.fail(new DeviceOperationFailed({ message: `\`${command} ${withoutDetail(args)}\` failed: ${detail}` }))
        }
        return {
          stdout: decoder.decode(result.stdout),
          stderr: result.stderr,
          exitCode: result.exitCode,
          signal: result.signal,
        }
      }),
  }
}

export interface XcrunEnvironment {
  readonly platform?: NodeJS.Platform
  readonly env?: CommandEnvironment
  readonly runner?: CommandRunner
}

export const environmentOf = (environment: XcrunEnvironment): { readonly platform: NodeJS.Platform; readonly env: CommandEnvironment } => ({
  platform: environment.platform ?? process.platform,
  env: environment.env ?? process.env,
})

const COMMAND_ENVIRONMENT_KEYS = [
  'HOME',
  'PATH',
  'TMPDIR',
  'LANG',
  'DEVELOPER_DIR',
  'SERVE_SIM_STATE_DIR',
  'SERVE_SIM_SIMPB_DIR',
  'SERVE_SIM_CAPTURE_CA_DIR',
] as const

export const commandEnvironmentOf = (env: CommandEnvironment): CommandEnvironment => pickCommandEnvironment(env, COMMAND_ENVIRONMENT_KEYS)

export const findExecutableOnPath = (name: string, env: CommandEnvironment): Effect.Effect<string | null> =>
  Effect.promise(async () => {
    const searchPath = env.PATH ?? ''
    for (const segment of searchPath.split(delimiter)) {
      if (segment === '') {
        continue
      }
      const candidate = join(segment, name)
      const usable = await Promise.all([access(candidate, constants.X_OK), stat(candidate)])
        .then(([, details]) => details.isFile())
        .catch(() => false)
      if (usable) {
        return candidate
      }
    }
    return null
  })
