import { spawn } from 'node:child_process'
import { randomBytes } from 'node:crypto'
import { access, chmod, mkdir, mkdtemp, readFile, realpath as fsRealPath, rename, rm, symlink, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { Effect, FileSystem, PlatformError, Redacted, Sink, Stream } from 'effect'
import { ChildProcessSpawner } from 'effect/process'

const platformError = (method: string, target: string, error: unknown): PlatformError.PlatformError => {
  const code = typeof error === 'object' && error !== null && 'code' in error ? String(error.code) : ''
  const tag =
    code === 'ENOENT'
      ? 'NotFound'
      : code === 'EEXIST'
        ? 'AlreadyExists'
        : code === 'EACCES' || code === 'EPERM'
          ? 'PermissionDenied'
          : code === 'ENOTEMPTY'
            ? 'DirectoryNotEmpty'
            : 'Unknown'
  return PlatformError.systemError({
    _tag: tag,
    module: 'FileSystem',
    method,
    description: error instanceof Error ? error.message : String(error),
    pathOrDescriptor: target,
    cause: error,
  })
}

const fsMethod = <A>(method: string, target: string, run: () => Promise<A>): Effect.Effect<A, PlatformError.PlatformError> =>
  Effect.tryPromise({
    try: run,
    catch: error => platformError(method, target, error),
  })

export const nodeFileSystem = FileSystem.makeNoop({
  exists: path =>
    Effect.tryPromise({
      try: async () => {
        try {
          await access(path)
          return true
        } catch {
          return false
        }
      },
      catch: error => platformError('exists', path, error),
    }),
  makeDirectory: (path, options) => fsMethod('makeDirectory', path, () => mkdir(path, { recursive: options?.recursive, mode: options?.mode })),
  makeTempFile: options =>
    Effect.gen(function* () {
      const directory = options?.directory ?? tmpdir()
      const prefix = options?.prefix ?? 'effect-'
      const dir = yield* fsMethod('makeTempFile', directory, () => mkdtemp(join(directory, prefix)))
      const file = join(dir, `${randomBytes(6).toString('hex')}${options?.suffix ?? ''}`)
      yield* fsMethod('makeTempFile', file, () => writeFile(file, ''))
      return file
    }),
  chmod: (path, mode) => fsMethod('chmod', path, () => chmod(path, mode)),
  readFile: path => fsMethod('readFile', path, async () => new Uint8Array(await readFile(path))),
  readFileString: path => fsMethod('readFileString', path, () => readFile(path, 'utf8')),
  writeFile: (path, data, options) =>
    fsMethod('writeFile', path, () =>
      writeFile(path, data, {
        ...(options?.mode === undefined ? null : { mode: options.mode }),
      }),
    ),
  writeFileString: (path, data, options) =>
    fsMethod('writeFileString', path, () =>
      writeFile(path, data, {
        ...(options?.mode === undefined ? null : { mode: options.mode }),
      }),
    ),
  symlink: (fromPath, toPath) => fsMethod('symlink', toPath, () => symlink(fromPath, toPath)),
  rename: (from, to) => fsMethod('rename', from, () => rename(from, to)),
  realPath: path => fsMethod('realPath', path, () => fsRealPath(path)),
  remove: (path, options) =>
    fsMethod('remove', path, () =>
      rm(path, {
        recursive: options?.recursive ?? false,
        force: options?.force ?? false,
      }),
    ),
})

export interface NodeSpawnerOptions {
  readonly record?: (command: {
    readonly program: string
    readonly args: ReadonlyArray<string>
    readonly env: Readonly<Record<string, string>>
    readonly cwd: string | undefined
  }) => void
}

export const makeNodeSpawner = (options: NodeSpawnerOptions = {}): ChildProcessSpawner.ChildProcessSpawner['Service'] =>
  ChildProcessSpawner.make(command =>
    Effect.gen(function* () {
      if (command._tag !== 'StandardCommand') {
        return yield* Effect.die(new Error('Piped commands are not used in these tests'))
      }
      const program = command.command
      const args = command.args.map(arg => (typeof arg === 'string' ? arg : Redacted.value(arg)))
      const commandOptions = command.options
      const envText: Record<string, string> = {}
      if (commandOptions.env === undefined || commandOptions.extendEnv === true) {
        for (const [key, value] of Object.entries(globalThis.process.env)) {
          if (value !== undefined) {
            envText[key] = value
          }
        }
      }
      if (commandOptions.env !== undefined) {
        for (const [key, value] of Object.entries(commandOptions.env)) {
          if (value !== undefined) {
            envText[key] = typeof value === 'string' ? value : Redacted.value(value)
          }
        }
      }
      options.record?.({ program, args, env: envText, cwd: commandOptions.cwd })
      const child = spawn(program, args, {
        cwd: commandOptions.cwd,
        env: envText,
        detached: true,
        stdio: ['ignore', 'pipe', 'pipe'],
      })
      const exitPromise = new Promise<ChildProcessSpawner.ExitStatus>(resolve => {
        child.once('exit', (code, signal) => {
          resolve({ _tag: 'Exited', code: ChildProcessSpawner.ExitCode(code ?? (signal === null ? 1 : 143)) })
        })
        child.once('error', () => {
          resolve({ _tag: 'Exited', code: ChildProcessSpawner.ExitCode(127) })
        })
      })
      const pid = ChildProcessSpawner.ProcessId(child.pid ?? 0)
      const exitStatus = Effect.tryPromise({
        try: () => exitPromise,
        catch: error => platformError('exitStatus', program, error),
      })
      const exitCode = exitStatus.pipe(Effect.map(status => (status._tag === 'Exited' ? status.code : ChildProcessSpawner.ExitCode(128))))
      const output = (readable: NodeJS.ReadableStream | null): Stream.Stream<Uint8Array, PlatformError.PlatformError> => {
        if (readable === null) {
          return Stream.empty
        }
        const source: AsyncIterable<unknown> = readable as AsyncIterable<unknown>
        return Stream.fromAsyncIterable(source, error => platformError('stdout', program, error)).pipe(
          Stream.map(chunk => {
            if (typeof chunk === 'string') {
              return new TextEncoder().encode(chunk)
            }
            if (ArrayBuffer.isView(chunk)) {
              return new Uint8Array(chunk.buffer, chunk.byteOffset, chunk.byteLength)
            }
            return new Uint8Array()
          }),
        )
      }
      const handle = ChildProcessSpawner.makeHandle({
        pid,
        exitCode,
        exitStatus,
        isRunning: Effect.sync(() => child.exitCode === null && child.signalCode === null),
        kill: killOptions =>
          Effect.sync(() => {
            const requested = killOptions?.killSignal ?? 'SIGTERM'
            const signal = requested === 'SIGKILL' ? 'SIGKILL' : requested === 'SIGINT' ? 'SIGINT' : 'SIGTERM'
            const groupId = -Number(pid)
            try {
              globalThis.process.kill(groupId, signal)
            } catch {
              try {
                child.kill(signal)
              } catch {
                return
              }
            }
            if (killOptions?.forceKillAfter !== undefined) {
              const timer = setTimeout(() => {
                try {
                  globalThis.process.kill(groupId, 'SIGKILL')
                } catch {
                  try {
                    child.kill('SIGKILL')
                  } catch {
                    return
                  }
                }
              }, 1000)
              timer.unref()
            }
          }),
        stdin: Sink.drain,
        stdout: output(child.stdout),
        stderr: output(child.stderr),
        all: Stream.empty,
        getInputFd: () => Sink.drain,
        getOutputFd: () => Stream.empty,
        unref: Effect.succeed(Effect.void),
      })
      return handle
    }),
  )
