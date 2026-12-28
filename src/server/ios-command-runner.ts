import { spawn } from 'node:child_process'
import { constants } from 'node:fs'
import { access, stat } from 'node:fs/promises'
import { delimiter, join } from 'node:path'
import { Effect } from 'effect'
import { DeviceOperationFailed } from '../domain/device-errors.ts'
import type { DeviceCockpitOperationError } from '../domain/device-errors.ts'

export interface CommandOptions {
  readonly stdin?: string
  readonly timeoutMs: number
  readonly maxOutputBytes?: number
}

export interface CommandResult {
  readonly stdout: string
  readonly stderr: string
  readonly exitCode: number | null
  readonly signal: NodeJS.Signals | null
}

export interface CommandRunner {
  readonly run: (command: string, args: ReadonlyArray<string>, options: CommandOptions) => Effect.Effect<CommandResult, DeviceCockpitOperationError>
}

export type CommandEnvironment = Readonly<Record<string, string | undefined>>

const DEFAULT_MAX_OUTPUT_BYTES = 4 * 1024 * 1024

const withoutDetail = (args: ReadonlyArray<string>): string => {
  const visible = args.slice(0, 4).join(' ')
  return args.length > 4 ? `${visible} …` : visible
}

const outcomeOf = (
  command: string,
  args: ReadonlyArray<string>,
  result: CommandResult,
  timedOut: boolean,
  timeoutMs: number,
  spawnError: Error | null,
): Effect.Effect<CommandResult, DeviceCockpitOperationError> => {
  if (spawnError !== null) {
    return Effect.fail(new DeviceOperationFailed({ message: `Could not run ${command}: ${spawnError.message}` }))
  }
  if (timedOut) {
    const seconds = timeoutMs >= 1000 ? Math.round(timeoutMs / 100) / 10 : timeoutMs / 1000
    return Effect.fail(new DeviceOperationFailed({ message: `\`${command} ${withoutDetail(args)}\` timed out after ${seconds} s` }))
  }
  if (result.exitCode !== 0) {
    const detail = result.stderr.trim() || (result.signal !== null ? `stopped by ${result.signal}` : `exit code ${result.exitCode ?? 'unknown'}`)
    return Effect.fail(new DeviceOperationFailed({ message: `\`${command} ${withoutDetail(args)}\` failed: ${detail}` }))
  }
  return Effect.succeed(result)
}

export const makeSpawnCommandRunner = (env: CommandEnvironment): CommandRunner => ({
  run: (command, args, options) =>
    Effect.callback<CommandResult, DeviceCockpitOperationError>(resume => {
      let settled = false
      let timedOut = false
      let outputTooLarge = false
      let outputBytes = 0
      let spawnError: Error | null = null
      const stdoutParts: Array<Buffer> = []
      const stderrParts: Array<Buffer> = []
      const maxOutputBytes = options.maxOutputBytes ?? DEFAULT_MAX_OUTPUT_BYTES

      const child = spawn(command, [...args], {
        env: { ...env },
        shell: false,
        stdio: ['pipe', 'pipe', 'pipe'],
      })

      const timer = setTimeout(() => {
        timedOut = true
        child.kill('SIGKILL')
      }, options.timeoutMs)

      const settle = (exitCode: number | null, signal: NodeJS.Signals | null) => {
        if (settled) {
          return
        }
        settled = true
        clearTimeout(timer)
        const stdout = Buffer.concat(stdoutParts).toString('utf8')
        const stderr = outputTooLarge ? 'output was too large' : Buffer.concat(stderrParts).toString('utf8')
        const result: CommandResult = { stdout, stderr, exitCode, signal }
        const outcome = outputTooLarge
          ? Effect.fail(new DeviceOperationFailed({ message: `\`${command} ${withoutDetail(args)}\` wrote too much output` }))
          : outcomeOf(command, args, result, timedOut, options.timeoutMs, spawnError)
        resume(outcome)
      }

      const collect = (parts: Array<Buffer>) => (chunk: Buffer) => {
        outputBytes += chunk.length
        if (outputBytes > maxOutputBytes) {
          outputTooLarge = true
          child.kill('SIGKILL')
          return
        }
        parts.push(chunk)
      }

      child.stdout.on('data', collect(stdoutParts))
      child.stderr.on('data', collect(stderrParts))
      child.on('error', error => {
        spawnError = error
        settle(null, null)
      })
      child.on('close', (code, signal) => settle(code, signal))
      child.stdin.on('error', () => {})
      child.stdin.end(options.stdin ?? '')

      return Effect.sync(() => {
        if (!settled) {
          clearTimeout(timer)
          child.kill('SIGKILL')
        }
      })
    }),
})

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

export const commandEnvironmentOf = (env: CommandEnvironment): CommandEnvironment => {
  const result: Record<string, string> = {}
  for (const key of COMMAND_ENVIRONMENT_KEYS) {
    const value = env[key]
    if (value !== undefined && value !== '') {
      result[key] = value
    }
  }
  return result
}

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
