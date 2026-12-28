import { spawn } from 'node:child_process'
import { Effect } from 'effect'
import { DeviceOperationFailed } from '../domain/device-errors.ts'
import type { DeviceCockpitOperationError } from '../domain/device-errors.ts'

export interface CommandOptions {
  readonly stdin?: string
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

export interface SpawnCommandRunnerOptions {
  readonly describeCommand?: (command: string, args: ReadonlyArray<string>) => string
}

const DEFAULT_MAX_OUTPUT_BYTES = 4 * 1024 * 1024

const secondsOf = (timeoutMs: number): number => (timeoutMs >= 1000 ? Math.round(timeoutMs / 100) / 10 : timeoutMs / 1000)

export const pickCommandEnvironment = (env: CommandEnvironment, keys: ReadonlyArray<string>): CommandEnvironment => {
  const result: Record<string, string> = {}
  for (const key of keys) {
    const value = env[key]
    if (value !== undefined && value !== '') {
      result[key] = value
    }
  }
  return result
}

export const makeSpawnCommandRunner = (env: CommandEnvironment, runnerOptions: SpawnCommandRunnerOptions = {}): CommandRunner => ({
  run: (command, args, options) =>
    Effect.callback<CommandResult, DeviceCockpitOperationError>(resume => {
      let settled = false
      let timer: ReturnType<typeof setTimeout> | null = null
      let outputBytes = 0
      let spawnError: Error | null = null
      const stdoutParts: Array<Buffer> = []
      const stderrParts: Array<Buffer> = []
      const maxOutputBytes = options.maxOutputBytes ?? DEFAULT_MAX_OUTPUT_BYTES
      const described = runnerOptions.describeCommand === undefined ? command : runnerOptions.describeCommand(command, args)

      const child = spawn(command, [...args], {
        env: { ...env },
        shell: false,
        stdio: ['pipe', 'pipe', 'pipe'],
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
        complete(
          Effect.fail(
            new DeviceOperationFailed({
              message: `\`${described}\` timed out after ${secondsOf(options.timeoutMs)} s`,
            }),
          ),
        )
      }, options.timeoutMs)

      const collect = (parts: Array<Buffer>) => (chunk: Buffer) => {
        if (settled) {
          return
        }
        outputBytes += chunk.length
        if (outputBytes > maxOutputBytes) {
          child.kill('SIGKILL')
          complete(Effect.fail(new DeviceOperationFailed({ message: `\`${described}\` wrote too much output` })))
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
      child.stdin?.on('error', () => {})
      child.stdin?.end(options.stdin ?? '')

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
