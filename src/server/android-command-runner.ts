import { spawn } from 'node:child_process'
import { Effect } from 'effect'
import { DeviceOperationFailed } from '../domain/device-errors.ts'
import type { DeviceCockpitOperationError } from '../domain/device-errors.ts'

interface CommandOptions {
  readonly timeoutMs: number
  readonly maxOutputBytes?: number
}

export interface CommandResult {
  readonly stdout: Uint8Array
  readonly stderr: string
  readonly exitCode: number | null
  readonly signal: NodeJS.Signals | null
}

export interface CommandRunner {
  readonly run: (command: string, args: ReadonlyArray<string>, options: CommandOptions) => Effect.Effect<CommandResult, DeviceCockpitOperationError>
}

export type CommandEnvironment = Readonly<Record<string, string | undefined>>

const DEFAULT_MAX_OUTPUT_BYTES = 4 * 1024 * 1024

const secondsOf = (timeoutMs: number): number => (timeoutMs >= 1000 ? Math.round(timeoutMs / 100) / 10 : timeoutMs / 1000)

export const makeSpawnCommandRunner = (env: CommandEnvironment): CommandRunner => ({
  run: (command, args, options) =>
    Effect.callback<CommandResult, DeviceCockpitOperationError>(resume => {
      let settled = false
      let timer: ReturnType<typeof setTimeout> | null = null
      let outputBytes = 0
      let spawnError: Error | null = null
      const stdoutParts: Array<Buffer> = []
      const stderrParts: Array<Buffer> = []
      const maxOutputBytes = options.maxOutputBytes ?? DEFAULT_MAX_OUTPUT_BYTES

      const child = spawn(command, [...args], {
        env: { ...env },
        shell: false,
        stdio: ['ignore', 'pipe', 'pipe'],
      })

      const complete = (effect: Effect.Effect<CommandResult, DeviceCockpitOperationError>) => {
        if (settled) {
          return
        }
        settled = true
        if (timer !== null) {
          clearTimeout(timer)
        }
        child.stdout?.destroy()
        child.stderr?.destroy()
        child.unref()
        resume(effect)
      }

      const settle = (exitCode: number | null, signal: NodeJS.Signals | null) => {
        if (settled) {
          return
        }
        if (spawnError !== null) {
          complete(Effect.fail(new DeviceOperationFailed({ message: `Could not run ${command}: ${spawnError.message}` })))
          return
        }
        complete(
          Effect.succeed({
            stdout: new Uint8Array(Buffer.concat(stdoutParts)),
            stderr: Buffer.concat(stderrParts).toString('utf8'),
            exitCode,
            signal,
          }),
        )
      }

      timer = setTimeout(() => {
        if (settled) {
          return
        }
        child.kill('SIGKILL')
        complete(Effect.fail(new DeviceOperationFailed({ message: `\`${command}\` timed out after ${secondsOf(options.timeoutMs)} s` })))
      }, options.timeoutMs)

      const collect = (parts: Array<Buffer>) => (chunk: Buffer) => {
        if (settled) {
          return
        }
        outputBytes += chunk.length
        if (outputBytes > maxOutputBytes) {
          child.kill('SIGKILL')
          complete(Effect.fail(new DeviceOperationFailed({ message: `\`${command}\` wrote too much output` })))
          return
        }
        parts.push(chunk)
      }

      child.stdout?.on('data', collect(stdoutParts))
      child.stderr?.on('data', collect(stderrParts))
      child.on('error', error => {
        spawnError = error
        settle(null, null)
      })
      child.on('close', (code, signal) => settle(code, signal))

      return Effect.sync(() => {
        if (!settled) {
          if (timer !== null) {
            clearTimeout(timer)
          }
          child.kill('SIGKILL')
          child.stdout?.destroy()
          child.stderr?.destroy()
        }
      })
    }),
})

export interface AndroidEnvironment {
  readonly platform?: NodeJS.Platform
  readonly env?: CommandEnvironment
  readonly homeDir?: string
}

const COMMAND_ENVIRONMENT_KEYS = [
  'PATH',
  'Path',
  'HOME',
  'USERPROFILE',
  'TMPDIR',
  'TEMP',
  'TMP',
  'LANG',
  'LOCALAPPDATA',
  'ANDROID_HOME',
  'ANDROID_SDK_ROOT',
  'ANDROID_USER_HOME',
  'ANDROID_EMULATOR_HOME',
  'ANDROID_AVD_HOME',
  'SERVE_EMU_FFMPEG',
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
