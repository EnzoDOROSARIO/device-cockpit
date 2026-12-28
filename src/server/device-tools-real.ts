import { ChildProcess } from 'effect/process'
import type { ChildProcessSpawner } from 'effect/process'
import { Deferred, Duration, Effect, Fiber, Ref, Stream, SubscriptionRef } from 'effect'
import type { FileSystem, Path } from 'effect'
import { DeviceOperationFailed, DeviceToolInstallFailed } from '../domain/device-errors.ts'
import type { DeviceCockpitOperationError } from '../domain/device-errors.ts'
import type {
  DeviceToolCancelResult,
  DeviceToolFailureCode,
  DeviceToolInstallResult,
  DeviceToolName,
  DeviceToolPlan,
  DeviceToolProgresses,
} from '../domain/device-tools.ts'
import { deviceToolFailure, deviceToolNames, deviceToolSpecs, missingDeviceToolProgresses } from '../domain/device-tools.ts'
import type { DeviceToolsShape } from './device-tools.ts'

export interface RealDeviceToolsOptions {
  readonly dataDir: string
  readonly fs: FileSystem.FileSystem
  readonly path: Path.Path
  readonly spawner: ChildProcessSpawner.ChildProcessSpawner['Service']
  readonly nodePath: string
  readonly npmPath?: string
  readonly packageDir?: string
  readonly fetchImpl?: (url: string) => Promise<Response>
  readonly onChange?: (progress: DeviceToolProgresses) => Effect.Effect<void>
  readonly onWrongChecksum?: () => Effect.Effect<void>
  readonly helperChecksum?: string
}

export interface RealDeviceToolsShape extends DeviceToolsShape {
  readonly progress: Effect.Effect<DeviceToolProgresses>
  readonly destination: (tool: DeviceToolName) => string
}

const helperLabel = 'the Android phone helper'

const drainOutput = (stream: Stream.Stream<Uint8Array, unknown>, collect: (chunk: string) => Effect.Effect<void>) =>
  stream.pipe(Stream.decodeText(), Stream.runForEach(collect), Effect.ignoreCause)

const failureResult = (error: DeviceCockpitOperationError): DeviceCockpitOperationError => {
  if (error._tag === 'DeviceToolInstallFailed') {
    return error
  }
  return new DeviceToolInstallFailed({
    tool: 'hub',
    code: 'other',
    message: helperLabel + ' could not be installed.',
    hint: 'Read the message above, then press Install again.',
  })
}

const classifyFailure = (text: string): DeviceToolFailureCode => {
  if (/ENOSPC|no space left|disk full|not enough space/iu.test(text)) {
    return 'disk-full'
  }
  if (/ENOTFOUND|EAI_AGAIN|ECONNREFUSED|ECONNRESET|ETIMEDOUT|network|fetch failed|getaddrinfo/iu.test(text)) {
    return 'no-network'
  }
  if (/ENOENT|not found|no such file/iu.test(text) && /npm/iu.test(text)) {
    return 'no-npm'
  }
  return 'other'
}

const hexOf = (bytes: Uint8Array): string => Array.from(bytes, byte => byte.toString(16).padStart(2, '0')).join('')

const sha256Hex = (bytes: Uint8Array): Effect.Effect<string> =>
  Effect.promise(async () => {
    const digest = await globalThis.crypto.subtle.digest('SHA-256', bytes.slice().buffer)
    return hexOf(new Uint8Array(digest))
  })

export const makeRealDeviceTools = (options: RealDeviceToolsOptions): Effect.Effect<RealDeviceToolsShape, DeviceOperationFailed> =>
  Effect.gen(function* () {
    const { dataDir, fs, path, spawner, nodePath } = options
    const toolsDir = path.join(dataDir, 'tools')
    const npmPath = options.npmPath ?? path.join(path.dirname(nodePath), 'npm')
    const packageDir = options.packageDir ?? path.join(import.meta.dirname, 'device-tool-packages')
    const progressRef = yield* SubscriptionRef.make<DeviceToolProgresses>(missingDeviceToolProgresses)
    const active = yield* Ref.make<ReadonlyMap<DeviceToolName, Deferred.Deferred<void>>>(new Map())

    const destination = (tool: DeviceToolName): string => path.join(dataDir, deviceToolSpecs[tool].folder)
    const markerPath = (tool: DeviceToolName): string => path.join(destination(tool), '.install-complete')

    const setProgress = (change: (progress: DeviceToolProgresses) => DeviceToolProgresses) =>
      Effect.gen(function* () {
        const next = yield* SubscriptionRef.updateAndGet(progressRef, change)
        if (options.onChange !== undefined) {
          yield* options.onChange(next).pipe(Effect.ignore)
        }
        return next
      })

    const setFailed = (tool: DeviceToolName, code: DeviceToolFailureCode): Effect.Effect<never, DeviceToolInstallFailed> =>
      Effect.gen(function* () {
        const failure = deviceToolFailure(tool, code)
        yield* setProgress(progress => ({
          ...progress,
          [tool]: { _tag: 'failed', code: failure.code, message: failure.message, hint: failure.hint },
        }))
        return yield* Effect.fail(
          new DeviceToolInstallFailed({
            tool,
            code: failure.code,
            message: failure.message,
            hint: failure.hint,
          }),
        )
      })

    const recoverToolError = (tool: DeviceToolName, error: unknown): Effect.Effect<never, DeviceCockpitOperationError> => {
      if (typeof error === 'object' && error !== null && '_tag' in error && error._tag === 'DeviceToolInstallFailed' && 'code' in error) {
        const code = error.code
        if (code === 'no-network' || code === 'no-npm' || code === 'disk-full' || code === 'wrong-checksum' || code === 'cancelled' || code === 'other') {
          return setFailed(tool, code)
        }
      }
      return setFailed(tool, classifyFailure(String(error)))
    }

    const fileExists = (file: string) => fs.exists(file).pipe(Effect.orElseSucceed(() => false))

    const installedNow = (tool: DeviceToolName): Effect.Effect<boolean> =>
      Effect.gen(function* () {
        if (tool === 'androidPhoneHelper') {
          const file = path.join(destination(tool), deviceToolSpecs[tool].entry)
          if (!(yield* fileExists(file))) {
            return false
          }
          const bytes = yield* fs.readFile(file).pipe(Effect.option)
          if (bytes._tag === 'None') {
            return false
          }
          const expected = deviceToolSpecs[tool].checksumSha256
          if (expected === undefined) {
            return false
          }
          const actual = yield* sha256Hex(bytes.value)
          if (actual !== expected) {
            yield* fs.remove(file, { force: true }).pipe(Effect.ignore)
            return false
          }
          return true
        }
        const marker = yield* fs.readFileString(markerPath(tool)).pipe(Effect.option)
        if (marker._tag === 'None' || marker.value.trim() !== deviceToolSpecs[tool].version) {
          return false
        }
        return yield* fileExists(path.join(destination(tool), deviceToolSpecs[tool].entry))
      })

    const ensureToolsDir = Effect.gen(function* () {
      yield* fs.makeDirectory(dataDir, { recursive: true, mode: 0o700 })
      yield* fs.chmod(dataDir, 0o700).pipe(Effect.ignore)
      yield* fs.makeDirectory(toolsDir, { recursive: true, mode: 0o700 })
      yield* fs.chmod(toolsDir, 0o700).pipe(Effect.ignore)
    }).pipe(
      Effect.mapError(
        error =>
          new DeviceOperationFailed({
            message: `The device tools folder could not be prepared: ${error.message}`,
          }),
      ),
    )

    yield* ensureToolsDir

    const initialProgress: DeviceToolProgresses = {
      hub: (yield* installedNow('hub')) ? { _tag: 'installed' } : { _tag: 'missing' },
      agent: (yield* installedNow('agent')) ? { _tag: 'installed' } : { _tag: 'missing' },
      androidPhoneHelper: (yield* installedNow('androidPhoneHelper')) ? { _tag: 'installed' } : { _tag: 'missing' },
    }
    yield* SubscriptionRef.set(progressRef, initialProgress)

    const plan: Effect.Effect<DeviceToolPlan> = Effect.map(SubscriptionRef.get(progressRef), progress => ({
      tools: deviceToolNames.map(name => ({
        name,
        version: deviceToolSpecs[name].version,
        source: deviceToolSpecs[name].source,
        sizeBytes: deviceToolSpecs[name].sizeBytes,
        destination: destination(name),
        installed: progress[name]._tag === 'installed',
      })),
    }))

    const entryPath = (tool: DeviceToolName): Effect.Effect<string | null> =>
      Effect.map(SubscriptionRef.get(progressRef), progress =>
        progress[tool]._tag === 'installed' ? path.join(destination(tool), deviceToolSpecs[tool].entry) : null,
      )

    const resetIncompleteDestination = (tool: DeviceToolName) =>
      Effect.gen(function* () {
        const installed = yield* installedNow(tool)
        if (!installed) {
          yield* fs.remove(destination(tool), { recursive: true, force: true }).pipe(Effect.ignore)
        }
      })

    const installNpmTool = (
      tool: 'hub' | 'agent',
      staging: string,
      report: (step: string, percent: number) => Effect.Effect<void>,
    ): Effect.Effect<void, DeviceCockpitOperationError> =>
      Effect.gen(function* () {
        const spec = deviceToolSpecs[tool]
        const npmFound = yield* fileExists(npmPath)
        if (!npmFound) {
          return yield* setFailed(tool, 'no-npm')
        }
        const templateDir = path.join(packageDir, tool)
        const packageJson = yield* fs.readFileString(path.join(templateDir, 'package.json')).pipe(Effect.option)
        const lock = yield* fs.readFileString(path.join(templateDir, 'package-lock.json')).pipe(Effect.option)
        if (packageJson._tag === 'None' || lock._tag === 'None') {
          return yield* setFailed(tool, 'other')
        }
        yield* ensureToolsDir
        yield* fs.makeDirectory(staging, { recursive: true, mode: 0o700 })
        yield* fs.chmod(staging, 0o700).pipe(Effect.ignore)
        yield* fs.writeFileString(path.join(staging, 'package.json'), packageJson.value, { mode: 0o600 })
        yield* fs.writeFileString(path.join(staging, 'package-lock.json'), lock.value, { mode: 0o600 })
        yield* report('Running npm ci --ignore-scripts', 25)

        const npmHome = path.join(dataDir, 'npm-home')
        const npmCache = path.join(dataDir, 'npm-cache')
        yield* fs.makeDirectory(npmHome, { recursive: true, mode: 0o700 }).pipe(Effect.ignore)
        yield* fs.makeDirectory(npmCache, { recursive: true, mode: 0o700 }).pipe(Effect.ignore)
        const pathDir = [path.dirname(nodePath), path.dirname(npmPath), '/usr/bin', '/bin', '/usr/sbin', '/sbin']
          .filter((dir, index, all) => dir !== '' && all.indexOf(dir) === index)
          .join(':')
        const childEnv: Record<string, string> = {
          PATH: pathDir,
          HOME: npmHome,
          npm_config_cache: npmCache,
          npm_config_update_notifier: 'false',
          npm_config_fund: 'false',
          npm_config_audit: 'false',
          npm_config_loglevel: 'error',
          npm_config_fetch_retries: '0',
        }

        let output = ''
        const collect = (chunk: string) =>
          Effect.sync(() => {
            output = (output + chunk).slice(-16_000)
          })

        const result = yield* Effect.scoped(
          Effect.gen(function* () {
            const handle = yield* spawner
              .spawn(
                ChildProcess.make(npmPath, ['ci', '--ignore-scripts', '--no-audit', '--no-fund'], {
                  cwd: staging,
                  env: childEnv,
                  extendEnv: false,
                  stdin: 'ignore',
                  stdout: 'pipe',
                  stderr: 'pipe',
                  forceKillAfter: '1 second',
                }),
              )
              .pipe(
                Effect.catch(error =>
                  Effect.succeed({
                    failedToSpawn: error.message,
                  } as const),
                ),
              )
            if ('failedToSpawn' in handle) {
              output += handle.failedToSpawn
              return { exitCode: 127 }
            }
            yield* report('Downloading packages', 45)
            let exited = false
            const progressFiber = yield* Effect.forkScoped(
              Effect.gen(function* () {
                yield* Effect.sleep(Duration.millis(1200))
                if (!exited) {
                  yield* report('Downloading packages', 65)
                }
              }),
            )
            const [exitCode] = yield* Effect.all([handle.exitCode, drainOutput(handle.stdout, collect), drainOutput(handle.stderr, collect)], {
              concurrency: 'unbounded',
            })
            exited = true
            yield* Fiber.interrupt(progressFiber).pipe(Effect.ignore)
            return { exitCode: Number(exitCode) }
          }),
        )

        if (result.exitCode !== 0) {
          return yield* setFailed(tool, classifyFailure(output))
        }
        const entryExists = yield* fileExists(path.join(staging, spec.entry))
        if (!entryExists) {
          return yield* setFailed(tool, 'other')
        }
        yield* fs.writeFileString(path.join(staging, '.install-complete'), spec.version, { mode: 0o600 })
        yield* fs.chmod(staging, 0o700).pipe(Effect.ignore)
        yield* fs.remove(destination(tool), { recursive: true, force: true }).pipe(Effect.ignore)
        yield* fs.rename(staging, destination(tool))
        yield* fs.chmod(destination(tool), 0o700).pipe(Effect.ignore)
      }).pipe(Effect.catch(error => recoverToolError(tool, error)))

    const installHelper = (staging: string, report: (step: string, percent: number) => Effect.Effect<void>): Effect.Effect<void, DeviceCockpitOperationError> =>
      Effect.gen(function* () {
        const hubInstalled = yield* fileExists(path.join(destination('hub'), deviceToolSpecs.hub.entry))
        if (!hubInstalled) {
          return yield* setFailed('androidPhoneHelper', 'other')
        }
        yield* report('Downloading the Android phone helper', 20)
        const fetchImpl = options.fetchImpl ?? ((url: string) => globalThis.fetch(url))
        const response = yield* Effect.tryPromise({
          try: () => fetchImpl(deviceToolSpecs.androidPhoneHelper.source),
          catch: error => error,
        }).pipe(Effect.catch(() => Effect.succeed(null)))
        if (response === null || !response.ok) {
          return yield* setFailed('androidPhoneHelper', 'no-network')
        }
        const bytes = yield* Effect.tryPromise({
          try: async () => new Uint8Array(await response.arrayBuffer()),
          catch: error => error,
        }).pipe(Effect.catch(() => Effect.succeed(null)))
        if (bytes === null) {
          return yield* setFailed('androidPhoneHelper', 'no-network')
        }
        yield* report('Checking the checksum', 80)
        const digest = yield* sha256Hex(bytes)
        const expected = options.helperChecksum ?? deviceToolSpecs.androidPhoneHelper.checksumSha256
        if (expected === undefined || digest !== expected) {
          const destinationFile = path.join(destination('androidPhoneHelper'), deviceToolSpecs.androidPhoneHelper.entry)
          yield* fs.remove(destinationFile, { force: true }).pipe(Effect.ignore)
          if (options.onWrongChecksum !== undefined) {
            yield* options.onWrongChecksum().pipe(Effect.ignore)
          }
          return yield* setFailed('androidPhoneHelper', 'wrong-checksum')
        }
        yield* ensureToolsDir
        const finalDir = destination('androidPhoneHelper')
        yield* fs.makeDirectory(staging, { recursive: true, mode: 0o700 })
        const stagedFile = path.join(staging, deviceToolSpecs.androidPhoneHelper.entry)
        yield* fs.writeFile(stagedFile, bytes, { mode: 0o600 })
        yield* fs.makeDirectory(finalDir, { recursive: true, mode: 0o700 })
        yield* fs.chmod(finalDir, 0o700).pipe(Effect.ignore)
        const finalFile = path.join(finalDir, deviceToolSpecs.androidPhoneHelper.entry)
        yield* fs.remove(finalFile, { force: true }).pipe(Effect.ignore)
        yield* fs.rename(stagedFile, finalFile)
      }).pipe(Effect.catch(error => recoverToolError('androidPhoneHelper', error)))

    const runInstall = (tool: DeviceToolName): Effect.Effect<DeviceToolInstallResult, DeviceCockpitOperationError> =>
      Effect.gen(function* () {
        const random = globalThis.crypto.randomUUID().replaceAll('-', '').slice(0, 10)
        yield* ensureToolsDir
        yield* resetIncompleteDestination(tool)
        const staging = path.join(toolsDir, `.staging-${tool}-${random}`)
        const cancelSignal = yield* Deferred.make<void>()
        yield* Ref.update(active, map => new Map(map).set(tool, cancelSignal))
        yield* setProgress(progress => ({
          ...progress,
          [tool]: {
            _tag: 'installing',
            step: tool === 'androidPhoneHelper' ? 'Preparing the download' : 'Preparing the install',
            percent: 10,
          },
        }))
        const report = (step: string, percent: number) =>
          setProgress(progress => ({
            ...progress,
            [tool]: { _tag: 'installing', step, percent },
          })).pipe(Effect.asVoid)

        const work = tool === 'androidPhoneHelper' ? installHelper(staging, report) : installNpmTool(tool, staging, report)
        const raced = yield* Effect.race(
          work.pipe(
            Effect.as({ _tag: 'done' } as const),
            Effect.catch(error => Effect.succeed({ _tag: 'failed' as const, error } as const)),
          ),
          Deferred.await(cancelSignal).pipe(Effect.as({ _tag: 'cancelled' } as const)),
        ).pipe(
          Effect.ensuring(
            Effect.gen(function* () {
              yield* fs.remove(staging, { recursive: true, force: true }).pipe(Effect.ignore)
              yield* Ref.update(active, map => {
                const next = new Map(map)
                next.delete(tool)
                return next
              })
            }),
          ),
        )
        if (raced._tag === 'cancelled') {
          return yield* setFailed(tool, 'cancelled')
        }
        if (raced._tag === 'failed') {
          if (raced.error._tag === 'DeviceToolInstallFailed') {
            return yield* Effect.fail(raced.error)
          }
          return yield* Effect.fail(failureResult(raced.error))
        }
        yield* setProgress(progress => ({ ...progress, [tool]: { _tag: 'installed' } }))
        return { tool, alreadyInstalled: false }
      })

    const install = (tool: DeviceToolName): Effect.Effect<DeviceToolInstallResult, DeviceCockpitOperationError> =>
      Effect.gen(function* () {
        const current = yield* SubscriptionRef.get(progressRef)
        if (current[tool]._tag === 'installed') {
          return { tool, alreadyInstalled: true }
        }
        if (current[tool]._tag === 'installing') {
          return yield* Effect.fail(new DeviceOperationFailed({ message: `Installing ${tool} is already in progress.` }))
        }
        return yield* runInstall(tool)
      })

    const cancel = (tool: DeviceToolName): Effect.Effect<DeviceToolCancelResult, DeviceCockpitOperationError> =>
      Effect.gen(function* () {
        const map = yield* Ref.get(active)
        const signal = map.get(tool)
        if (signal === undefined) {
          return { cancelled: false }
        }
        yield* Deferred.succeed(signal, undefined)
        return { cancelled: true }
      })

    return {
      plan,
      install,
      cancel,
      changes: SubscriptionRef.changes(progressRef),
      entryPath,
      progress: SubscriptionRef.get(progressRef),
      destination,
    }
  })
