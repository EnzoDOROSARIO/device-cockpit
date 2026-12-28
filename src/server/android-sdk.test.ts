import { chmodSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, win32 } from 'node:path'
import { describe, expect, it } from '@effect/vitest'
import { Effect } from 'effect'
import { DeviceOperationFailed } from '../domain/device-errors.ts'
import { commandEnvironmentOf, makeSpawnCommandRunner } from './android-command-runner.ts'
import {
  ANDROID_EMULATOR_FFMPEG_NO_LIBX264_MESSAGE,
  ANDROID_EMULATOR_FFMPEG_NOT_FOUND_MESSAGE,
  ANDROID_SDK_NOT_FOUND_MESSAGE,
  androidHubEnvironment,
  discoverAndroidSdk,
  ensureAndroidEmulatorFfmpeg,
  missingPlatformToolsMessage,
} from './android-sdk.ts'

const withTemp = <A, E>(run: (dir: string) => Effect.Effect<A, E>): Effect.Effect<A, E> =>
  Effect.acquireUseRelease(
    Effect.sync(() => mkdtempSync(join(tmpdir(), 'android-sdk-test-'))),
    run,
    dir => Effect.sync(() => rmSync(dir, { recursive: true, force: true })),
  )

const makeSdk = (root: string, tools: { readonly adb?: boolean; readonly emulator?: boolean }): void => {
  if (tools.adb === true) {
    mkdirSync(join(root, 'platform-tools'), { recursive: true })
    writeFileSync(join(root, 'platform-tools', 'adb'), '')
  }
  if (tools.emulator === true) {
    mkdirSync(join(root, 'emulator'), { recursive: true })
    writeFileSync(join(root, 'emulator', 'emulator'), '')
  }
}

const script = (body: string): string => `#!${process.execPath}\n${body}\n`

const writeExecutable = (path: string, body: string): void => {
  writeFileSync(path, script(body), { mode: 0o755 })
  chmodSync(path, 0o755)
}

describe('Android SDK discovery', () => {
  it.effect('searches explicit roots, then the default location, then adb on PATH and prefers roots with both tools', () =>
    withTemp(dir =>
      Effect.sync(() => {
        const explicit = join(dir, 'explicit')
        const second = join(dir, 'second')
        const macDefault = join(dir, 'home', 'Library', 'Android', 'sdk')
        makeSdk(explicit, { emulator: true })
        makeSdk(second, { adb: true, emulator: true })
        makeSdk(macDefault, { adb: true, emulator: true })
        const withExplicit = discoverAndroidSdk({
          env: { ANDROID_HOME: explicit, ANDROID_SDK_ROOT: second, PATH: '' },
          platform: 'darwin',
          homeDir: join(dir, 'home'),
        })
        expect(withExplicit.available).toBe(true)
        expect(withExplicit.root).toBe(second)
        expect(withExplicit.adbPath).toBe(join(second, 'platform-tools', 'adb'))
        expect(withExplicit.emulatorPath).toBe(join(second, 'emulator', 'emulator'))

        const incompleteExplicit = join(dir, 'incomplete')
        makeSdk(incompleteExplicit, { adb: true })
        const fallsBackToDefault = discoverAndroidSdk({
          env: { ANDROID_HOME: incompleteExplicit, PATH: '' },
          platform: 'darwin',
          homeDir: join(dir, 'home'),
        })
        expect(fallsBackToDefault.root).toBe(macDefault)
        expect(fallsBackToDefault.hasEmulator).toBe(true)

        const phoneOnly = join(dir, 'phone-only')
        makeSdk(phoneOnly, { adb: true })
        const phone = discoverAndroidSdk({ env: { ANDROID_HOME: phoneOnly, PATH: '' }, platform: 'darwin', homeDir: join(dir, 'home-phone') })
        expect(phone.available).toBe(true)
        expect(phone.root).toBe(phoneOnly)
        expect(phone.hasEmulator).toBe(false)
        expect(phone.emulatorPath).toBeNull()
        expect(phone.reason).toBeNull()
      }),
    ),
  )

  it.effect('rejects emulator-only roots with the Platform-Tools message and reports a missing SDK clearly', () =>
    withTemp(dir =>
      Effect.sync(() => {
        const emulatorOnly = join(dir, 'emulator-only')
        makeSdk(emulatorOnly, { emulator: true })
        const rejected = discoverAndroidSdk({
          env: { ANDROID_HOME: emulatorOnly, PATH: '' },
          platform: 'darwin',
          homeDir: join(dir, 'home'),
        })
        expect(rejected.available).toBe(false)
        expect(rejected.reason).toBe(missingPlatformToolsMessage(emulatorOnly))
        expect(rejected.reason).toContain('Platform-Tools are missing from')

        const missing = discoverAndroidSdk({ env: { PATH: '' }, platform: 'darwin', homeDir: join(dir, 'home') })
        expect(missing.available).toBe(false)
        expect(missing.reason).toBe(ANDROID_SDK_NOT_FOUND_MESSAGE)
      }),
    ),
  )

  it.effect('derives an SDK root two levels above adb found on PATH and follows Linux and Windows default paths', () =>
    withTemp(dir =>
      Effect.sync(() => {
        const sdk = join(dir, 'sdk')
        makeSdk(sdk, { adb: true })
        const onPath = discoverAndroidSdk({
          env: { PATH: `${join(sdk, 'platform-tools')}${process.platform === 'win32' ? ';' : ':'}${join(dir, 'empty')}` },
          platform: 'darwin',
          homeDir: join(dir, 'home'),
        })
        expect(onPath.available).toBe(true)
        expect(onPath.root).toBe(sdk)
        expect(onPath.hasEmulator).toBe(false)

        const linuxRoot = join(dir, 'linux-home', 'Android', 'Sdk')
        const linuxAdb = join(linuxRoot, 'platform-tools', 'adb')
        const linuxEmulator = join(linuxRoot, 'emulator', 'emulator')
        const linux = discoverAndroidSdk({
          env: { PATH: '' },
          platform: 'linux',
          homeDir: join(dir, 'linux-home'),
          exists: path => path === linuxAdb || path === linuxEmulator,
        })
        expect(linux.root).toBe(linuxRoot)

        const winRoot = win32.join(String.raw`C:\Users\fake\AppData\Local`, 'Android', 'Sdk')
        const winAdb = win32.join(winRoot, 'platform-tools', 'adb.exe')
        const winEmulator = win32.join(winRoot, 'emulator', 'emulator.exe')
        const windows = discoverAndroidSdk({
          env: { Path: '' },
          platform: 'win32',
          homeDir: String.raw`C:\Users\fake`,
          exists: path => path === winAdb || path === winEmulator,
        })
        expect(windows.root).toBe(winRoot)
        expect(windows.adbPath).toBe(winAdb)
        expect(windows.emulatorPath).toBe(winEmulator)
      }),
    ),
  )
})

describe('Android command environment', () => {
  it.effect('passes the three Android home variables to child commands and builds the hub environment part', () =>
    Effect.sync(() => {
      const commandEnv = commandEnvironmentOf({
        PATH: '/bin',
        ANDROID_HOME: '/fake/sdk',
        ANDROID_USER_HOME: '/fake/user',
        ANDROID_EMULATOR_HOME: '/fake/emu',
        ANDROID_AVD_HOME: '/fake/avd',
        SERVE_EMU_FFMPEG: '/fake/ffmpeg',
        SECRET_TOKEN: 'hidden',
      })
      expect(commandEnv).toEqual({
        PATH: '/bin',
        ANDROID_HOME: '/fake/sdk',
        ANDROID_USER_HOME: '/fake/user',
        ANDROID_EMULATOR_HOME: '/fake/emu',
        ANDROID_AVD_HOME: '/fake/avd',
        SERVE_EMU_FFMPEG: '/fake/ffmpeg',
      })
      expect(
        androidHubEnvironment({
          sdk: { available: true, root: '/fake/sdk' },
          ffmpegPath: '/usr/local/bin/ffmpeg',
          env: {
            ANDROID_USER_HOME: '/fake/user',
            ANDROID_EMULATOR_HOME: '/fake/emu',
            ANDROID_AVD_HOME: '/fake/avd',
            SERVE_EMU_FFMPEG: '/old/ffmpeg',
          },
        }),
      ).toEqual({
        ANDROID_HOME: '/fake/sdk',
        SERVE_EMU_FFMPEG: '/usr/local/bin/ffmpeg',
        ANDROID_USER_HOME: '/fake/user',
        ANDROID_EMULATOR_HOME: '/fake/emu',
        ANDROID_AVD_HOME: '/fake/avd',
      })
      expect(
        androidHubEnvironment({
          sdk: { available: false, root: null },
          ffmpegPath: null,
          env: {},
        }),
      ).toEqual({})
    }),
  )
})

describe('Android emulator ffmpeg check', () => {
  it.effect('finds ffmpeg on PATH or in the extra folders and checks the libx264 encoder', () =>
    withTemp(dir =>
      Effect.gen(function* () {
        const binDir = join(dir, 'bin')
        const extraDir = join(dir, 'extra')
        const emptyDir = join(dir, 'empty')
        mkdirSync(binDir)
        mkdirSync(extraDir)
        mkdirSync(emptyDir)
        writeExecutable(join(binDir, 'ffmpeg'), `process.stdout.write(' V....D libx264              H.264 / AVC\\n')`)
        const runner = makeSpawnCommandRunner(commandEnvironmentOf({ PATH: binDir }))
        const found = yield* ensureAndroidEmulatorFfmpeg({
          env: { PATH: binDir },
          platform: 'darwin',
          extraDirs: [],
          runner,
        })
        expect(found).toBe(join(binDir, 'ffmpeg'))

        writeExecutable(join(extraDir, 'ffmpeg'), `process.stdout.write(' V....D libx264              H.264 / AVC\\n')`)
        const fallback = yield* ensureAndroidEmulatorFfmpeg({
          env: { PATH: emptyDir },
          platform: 'darwin',
          extraDirs: [extraDir],
          runner: makeSpawnCommandRunner(commandEnvironmentOf({ PATH: emptyDir })),
        })
        expect(fallback).toBe(join(extraDir, 'ffmpeg'))
      }),
    ),
  )

  it.effect('gives one message when ffmpeg is not found anywhere and another when libx264 is absent', () =>
    withTemp(dir =>
      Effect.gen(function* () {
        const binDir = join(dir, 'bin')
        const emptyDir = join(dir, 'empty')
        mkdirSync(binDir)
        mkdirSync(emptyDir)
        const notFound = yield* Effect.flip(
          ensureAndroidEmulatorFfmpeg({
            env: { PATH: emptyDir },
            platform: 'darwin',
            extraDirs: [],
            runner: makeSpawnCommandRunner(commandEnvironmentOf({ PATH: emptyDir })),
          }),
        )
        expect(notFound).toBeInstanceOf(DeviceOperationFailed)
        expect(notFound.message).toBe(ANDROID_EMULATOR_FFMPEG_NOT_FOUND_MESSAGE)
        expect(notFound.message).toContain('not found')
        expect(notFound.message).toContain('/opt/homebrew/bin')
        expect(notFound.message).not.toContain('missing')

        writeExecutable(join(binDir, 'ffmpeg'), `process.stdout.write(' V..... h263                 H.263\\n')`)
        const noLibx264 = yield* Effect.flip(
          ensureAndroidEmulatorFfmpeg({
            env: { PATH: binDir },
            platform: 'darwin',
            extraDirs: [],
            runner: makeSpawnCommandRunner(commandEnvironmentOf({ PATH: binDir })),
          }),
        )
        expect(noLibx264.message).toBe(ANDROID_EMULATOR_FFMPEG_NO_LIBX264_MESSAGE)
        expect(noLibx264.message).toContain('libx264')
        expect(noLibx264.message).not.toContain('not found')

        writeExecutable(join(binDir, 'ffmpeg'), 'process.exit(1)')
        const failed = yield* Effect.flip(
          ensureAndroidEmulatorFfmpeg({
            env: { PATH: binDir },
            platform: 'darwin',
            extraDirs: [],
            runner: makeSpawnCommandRunner(commandEnvironmentOf({ PATH: binDir })),
          }),
        )
        expect(failed.message).toBe(ANDROID_EMULATOR_FFMPEG_NO_LIBX264_MESSAGE)
      }),
    ),
  )
})
