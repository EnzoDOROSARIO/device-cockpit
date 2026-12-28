import { describe, expect, it } from '@effect/vitest'
import { Effect, FileSystem, Path, PlatformError } from 'effect'
import { join } from 'node:path'
import { nodeFileSystem } from '../../test/node-platform.ts'
import { makeDeviceSettingsStore } from './device-settings-store.ts'

const tempDir = () =>
  Effect.promise(async () => {
    const { mkdtemp } = await import('node:fs/promises')
    return mkdtemp(join('/tmp', 'device-settings-'))
  })

const slowFs = FileSystem.makeNoop({
  exists: path => nodeFileSystem.exists(path),
  makeDirectory: (path, options) => nodeFileSystem.makeDirectory(path, options),
  chmod: (path, mode) => nodeFileSystem.chmod(path, mode),
  readFileString: path => nodeFileSystem.readFileString(path),
  writeFileString: (path, data, options) =>
    Effect.promise(
      () =>
        new Promise<void>(resolve => {
          setTimeout(() => resolve(), 25)
        }),
    ).pipe(Effect.andThen(nodeFileSystem.writeFileString(path, data, options))),
  rename: (from, to) => nodeFileSystem.rename(from, to),
  remove: (path, options) => nodeFileSystem.remove(path, options),
})

const failingFs = FileSystem.makeNoop({
  exists: () => Effect.succeed(false),
  makeDirectory: () => Effect.void,
  chmod: () => Effect.void,
  readFileString: () =>
    Effect.fail(
      PlatformError.systemError({
        _tag: 'NotFound',
        module: 'FileSystem',
        method: 'readFileString',
        description: 'missing',
      }),
    ),
  writeFileString: () =>
    Effect.fail(
      PlatformError.systemError({
        _tag: 'PermissionDenied',
        module: 'FileSystem',
        method: 'writeFileString',
        description: 'SECRET_CAUSE_TEXT',
      }),
    ),
  rename: () => Effect.void,
  remove: () => Effect.void,
})

describe('device settings store', () => {
  it.effect('serializes concurrent saves so neither patch is lost', () =>
    Effect.provide(
      Effect.gen(function* () {
        const dir = yield* tempDir()
        const path = yield* Path.Path
        const store = yield* makeDeviceSettingsStore({ dataDir: join(dir, 'data'), fs: slowFs, path })
        yield* Effect.all([store.save({ useDevices: true }), store.save({ autoShowFloating: false })], {
          concurrency: 'unbounded',
        })
        const read = yield* store.read
        expect(read.unreadable).toBe(false)
        expect(read.settings.useDevices).toBe(true)
        expect(read.settings.autoShowFloating).toBe(false)
      }),
      Path.layer,
    ),
  )

  it.effect('does not leak the underlying cause text in the save failure message', () =>
    Effect.provide(
      Effect.gen(function* () {
        const dir = yield* tempDir()
        const path = yield* Path.Path
        const store = yield* makeDeviceSettingsStore({ dataDir: join(dir, 'data'), fs: failingFs, path })
        const error = yield* Effect.flip(store.save({ useDevices: true }))
        expect(error).toMatchObject({ _tag: 'DeviceOperationFailed' })
        expect(error.message).toContain('could not be saved')
        expect(error.message).not.toContain('SECRET_CAUSE_TEXT')
      }),
      Path.layer,
    ),
  )
})
