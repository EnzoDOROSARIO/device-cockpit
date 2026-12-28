import { accessSync, constants, existsSync, statSync } from 'node:fs'
import { homedir } from 'node:os'
import { delimiter, posix, win32 } from 'node:path'
import { Effect } from 'effect'
import type { FileSystem, Path } from 'effect'
import { DeviceOperationFailed } from '../domain/device-errors.ts'
import type { DeviceCockpitOperationError } from '../domain/device-errors.ts'
import { shellQuote } from '../domain/shell-quote.ts'
import { pickCommandEnvironment } from './command-runner.ts'
import type { CommandEnvironment, CommandRunner } from './command-runner.ts'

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

export const commandEnvironmentOf = (env: CommandEnvironment): CommandEnvironment => pickCommandEnvironment(env, COMMAND_ENVIRONMENT_KEYS)

export const ANDROID_SDK_NOT_FOUND_MESSAGE = 'Android SDK was not found. Install it with Android Studio or set ANDROID_HOME to your SDK directory.'

export const missingPlatformToolsMessage = (root: string): string =>
  `Android SDK Platform-Tools are missing from ${root}. Install them in Android Studio's SDK Manager.`

export const missingAndroidEmulatorMessage = (root: string): string =>
  `The Android Emulator program is missing from ${root}. Install it in Android Studio's SDK Manager.`

export const ANDROID_EMULATOR_FFMPEG_NOT_FOUND_MESSAGE =
  'Android emulator video needs working ffmpeg, but it was not found on PATH, in /opt/homebrew/bin, or in /usr/local/bin. Install ffmpeg or set SERVE_EMU_FFMPEG, then try opening the emulator again.'

export const ANDROID_EMULATOR_FFMPEG_NO_LIBX264_MESSAGE =
  'Android emulator video needs a working ffmpeg with the libx264 encoder. Install an ffmpeg build that includes libx264 or set SERVE_EMU_FFMPEG, then try opening the emulator again.'

export const ANDROID_EMULATOR_TOO_OLD_MESSAGE = "The Android Emulator is too old for the device hub. Update it in Android Studio's SDK Manager."

export interface AndroidSdkDiscovery {
  readonly available: boolean
  readonly reason: string | null
  readonly root: string | null
  readonly adbPath: string | null
  readonly emulatorPath: string | null
  readonly hasAdb: boolean
  readonly hasEmulator: boolean
}

interface AndroidSdkOptions {
  readonly env?: CommandEnvironment
  readonly platform?: NodeJS.Platform
  readonly homeDir?: string
  readonly exists?: (path: string) => boolean
}

const pathFor = (platform: NodeJS.Platform) => (platform === 'win32' ? win32 : posix)

const executableName = (name: string, platform: NodeJS.Platform): string => (platform === 'win32' ? `${name}.exe` : name)

const defaultRoots = (env: CommandEnvironment, platform: NodeJS.Platform, homeDir: string): ReadonlyArray<string> => {
  const path = pathFor(platform)
  if (platform === 'darwin') {
    return [path.join(homeDir, 'Library', 'Android', 'sdk')]
  }
  if (platform === 'linux') {
    return [path.join(homeDir, 'Android', 'Sdk')]
  }
  if (platform === 'win32') {
    const localAppData = env['LOCALAPPDATA']?.trim()
    return [path.join(localAppData !== undefined && localAppData !== '' ? localAppData : path.join(homeDir, 'AppData', 'Local'), 'Android', 'Sdk')]
  }
  return []
}

const rootsFromPath = (env: CommandEnvironment, platform: NodeJS.Platform, exists: (path: string) => boolean): ReadonlyArray<string> => {
  const path = pathFor(platform)
  const searchPath = platform === 'win32' ? (env['Path'] ?? env['PATH'] ?? '') : (env['PATH'] ?? '')
  const separator = platform === 'win32' ? ';' : delimiter
  const adbFile = executableName('adb', platform)
  const roots: Array<string> = []
  for (const segment of searchPath.split(separator)) {
    const directory = segment.trim()
    if (directory === '') {
      continue
    }
    if (!exists(path.join(directory, adbFile))) {
      continue
    }
    const root = path.dirname(path.resolve(directory))
    if (!roots.includes(root)) {
      roots.push(root)
    }
  }
  return roots
}

export const discoverAndroidSdk = (options: AndroidSdkOptions = {}): AndroidSdkDiscovery => {
  const env = options.env ?? process.env
  const platform = options.platform ?? process.platform
  const homeDir = options.homeDir ?? homedir()
  const exists = options.exists ?? existsSync
  const path = pathFor(platform)
  const adbName = executableName('adb', platform)
  const emulatorName = executableName('emulator', platform)

  const explicitRoots: Array<string> = []
  for (const value of [env['ANDROID_HOME'], env['ANDROID_SDK_ROOT']]) {
    const trimmed = value?.trim()
    if (trimmed !== undefined && trimmed !== '' && !explicitRoots.includes(trimmed)) {
      explicitRoots.push(trimmed)
    }
  }
  const defaults = defaultRoots(env, platform, homeDir)
  const roots: Array<string> = []
  for (const root of [...explicitRoots, ...defaults, ...rootsFromPath(env, platform, exists)]) {
    if (!roots.includes(root)) {
      roots.push(root)
    }
  }

  const inspected = roots.map(root => {
    const adbCandidate = path.join(root, 'platform-tools', adbName)
    const emulatorCandidate = path.join(root, 'emulator', emulatorName)
    const adbPath = exists(adbCandidate) ? adbCandidate : null
    const emulatorPath = exists(emulatorCandidate) ? emulatorCandidate : null
    return { root, adbPath, emulatorPath, hasAdb: adbPath !== null, hasEmulator: emulatorPath !== null }
  })

  const selected =
    inspected.find(candidate => candidate.hasAdb && candidate.hasEmulator) ??
    inspected.find(candidate => candidate.hasAdb) ??
    inspected.find(candidate => candidate.hasEmulator)
  if (selected !== undefined && selected.hasAdb) {
    return {
      available: true,
      reason: null,
      root: selected.root,
      adbPath: selected.adbPath,
      emulatorPath: selected.emulatorPath,
      hasAdb: true,
      hasEmulator: selected.hasEmulator,
    }
  }
  if (selected !== undefined) {
    return {
      available: false,
      reason: missingPlatformToolsMessage(selected.root),
      root: selected.root,
      adbPath: null,
      emulatorPath: selected.emulatorPath,
      hasAdb: false,
      hasEmulator: selected.hasEmulator,
    }
  }
  const existingRoot = [...explicitRoots, ...defaults].find(root => exists(root))
  return {
    available: false,
    reason: existingRoot === undefined ? ANDROID_SDK_NOT_FOUND_MESSAGE : missingPlatformToolsMessage(existingRoot),
    root: existingRoot ?? null,
    adbPath: null,
    emulatorPath: null,
    hasAdb: false,
    hasEmulator: false,
  }
}

const DEFAULT_FFMPEG_EXTRA_DIRS: ReadonlyArray<string> = ['/opt/homebrew/bin', '/usr/local/bin']

const isExecutableFile = (file: string): boolean => {
  try {
    const details = statSync(file)
    if (!details.isFile()) {
      return false
    }
    accessSync(file, constants.X_OK)
    return true
  } catch {
    return false
  }
}

interface FfmpegPathOptions {
  readonly env: CommandEnvironment
  readonly platform?: NodeJS.Platform
  readonly extraDirs?: ReadonlyArray<string>
}

export const findAndroidFfmpegPath = (options: FfmpegPathOptions): string | null => {
  const platform = options.platform ?? process.platform
  const path = pathFor(platform)
  const configured = options.env['SERVE_EMU_FFMPEG']?.trim()
  const name = configured !== undefined && configured !== '' ? configured : executableName('ffmpeg', platform)
  if (name.includes('/') || name.includes('\\')) {
    return isExecutableFile(name) ? name : null
  }
  const searchPath = platform === 'win32' ? (options.env['Path'] ?? options.env['PATH'] ?? '') : (options.env['PATH'] ?? '')
  const separator = platform === 'win32' ? ';' : delimiter
  const directories = [...searchPath.split(separator).filter(segment => segment !== ''), ...(options.extraDirs ?? DEFAULT_FFMPEG_EXTRA_DIRS)]
  for (const directory of directories) {
    const candidate = path.join(directory, name)
    if (isExecutableFile(candidate)) {
      return candidate
    }
  }
  return null
}

interface AndroidFfmpegCheckOptions extends FfmpegPathOptions {
  readonly runner: CommandRunner
}

const EMULATOR_NO_METRICS_CHECK_TIMEOUT_MS = 10_000

export const isAndroidEmulatorNoMetricsRefusal = (text: string): boolean => text.toLowerCase().includes('unknown option: -no-metrics')

const emulatorShimScript = (sdkRoot: string, emulatorPath: string): string => `#!/bin/sh
ANDROID_HOME=${shellQuote(sdkRoot)}
ANDROID_SDK_ROOT=${shellQuote(sdkRoot)}
export ANDROID_HOME ANDROID_SDK_ROOT
remaining=$#
while [ "$remaining" -gt 0 ]; do
  arg=$1
  shift
  remaining=$((remaining - 1))
  if [ "$arg" != "-no-metrics" ]; then
    set -- "$@" "$arg"
  fi
done
exec ${shellQuote(emulatorPath)} "$@"
`

const avdmanagerShimScript = (realAvdmanagerPath: string): string => `#!/bin/sh
if [ -x ${shellQuote(realAvdmanagerPath)} ]; then
  exec ${shellQuote(realAvdmanagerPath)} "$@"
fi
if [ "$1" = "list" ] && [ "$2" = "avd" ]; then
  printf '%s\\n' 'Available Android Virtual Devices:'
  exit 0
fi
printf '%s\\n' 'avdmanager is not installed in this Android SDK.' >&2
exit 1
`

export interface AndroidHubSdkInput {
  readonly fs: FileSystem.FileSystem
  readonly path: Path.Path
  readonly runner: CommandRunner
  readonly platform?: NodeJS.Platform
  readonly sdk: Pick<AndroidSdkDiscovery, 'root' | 'emulatorPath' | 'hasAdb'>
  readonly hubDir: string
  readonly timeoutMs?: number
}

export const prepareAndroidHubSdkRoot = (input: AndroidHubSdkInput): Effect.Effect<string | null> =>
  Effect.gen(function* () {
    const platform = input.platform ?? process.platform
    const root = input.sdk.root
    if ((platform !== 'darwin' && platform !== 'linux') || root === null || root === '' || input.sdk.emulatorPath === null || !input.sdk.hasAdb) {
      return root
    }
    const check = yield* input.runner
      .run(input.sdk.emulatorPath, ['-no-metrics', '-version'], { timeoutMs: input.timeoutMs ?? EMULATOR_NO_METRICS_CHECK_TIMEOUT_MS })
      .pipe(Effect.catch(() => Effect.succeed(null)))
    if (check === null) {
      return root
    }
    const output = `${new TextDecoder().decode(check.stdout)}\n${check.stderr}`
    if (!isAndroidEmulatorNoMetricsRefusal(output)) {
      return root
    }
    const emulatorPath = input.sdk.emulatorPath
    const shimRoot = input.path.join(input.hubDir, 'android-sdk')
    const scriptPath = input.path.join(shimRoot, 'emulator', 'emulator')
    const avdmanagerScriptPath = input.path.join(shimRoot, 'cmdline-tools', 'latest', 'bin', 'avdmanager')
    const realAvdmanagerPath = input.path.join(root, 'cmdline-tools', 'latest', 'bin', 'avdmanager')
    const prepared = yield* Effect.gen(function* () {
      yield* input.fs.remove(shimRoot, { recursive: true, force: true })
      yield* input.fs.makeDirectory(input.path.join(shimRoot, 'emulator'), { recursive: true, mode: 0o700 })
      yield* input.fs.makeDirectory(input.path.join(shimRoot, 'cmdline-tools', 'latest', 'bin'), { recursive: true, mode: 0o700 })
      yield* input.fs.symlink(input.path.join(root, 'platform-tools'), input.path.join(shimRoot, 'platform-tools'))
      yield* input.fs.writeFileString(scriptPath, emulatorShimScript(root, emulatorPath), { mode: 0o755 })
      yield* input.fs.chmod(scriptPath, 0o755)
      yield* input.fs.writeFileString(avdmanagerScriptPath, avdmanagerShimScript(realAvdmanagerPath), { mode: 0o755 })
      yield* input.fs.chmod(avdmanagerScriptPath, 0o755)
      return true
    }).pipe(Effect.catch(() => Effect.succeed(false)))
    return prepared ? shimRoot : root
  })

export const androidHubEnvironment = (input: {
  readonly sdk: Pick<AndroidSdkDiscovery, 'available' | 'root'>
  readonly ffmpegPath: string | null
  readonly env: CommandEnvironment
}): Readonly<Record<string, string>> => {
  const result: Record<string, string> = {}
  if (input.sdk.root !== null && input.sdk.root !== '') {
    result['ANDROID_HOME'] = input.sdk.root
  }
  if (input.ffmpegPath !== null && input.ffmpegPath !== '') {
    result['SERVE_EMU_FFMPEG'] = input.ffmpegPath
  }
  for (const key of ['ANDROID_USER_HOME', 'ANDROID_EMULATOR_HOME', 'ANDROID_AVD_HOME'] as const) {
    const value = input.env[key]
    if (value !== undefined && value.trim() !== '') {
      result[key] = value
    }
  }
  return result
}

const encoderLine = /^[ \t]*V\S*[ \t]+.*\blibx264\b/mu

export const ensureAndroidEmulatorFfmpeg = (options: AndroidFfmpegCheckOptions): Effect.Effect<string, DeviceCockpitOperationError> =>
  Effect.gen(function* () {
    const ffmpeg = findAndroidFfmpegPath(options)
    if (ffmpeg === null) {
      return yield* Effect.fail(new DeviceOperationFailed({ message: ANDROID_EMULATOR_FFMPEG_NOT_FOUND_MESSAGE }))
    }
    const result = yield* options.runner
      .run(ffmpeg, ['-hide_banner', '-encoders'], { timeoutMs: 10_000 })
      .pipe(Effect.catch(() => Effect.fail(new DeviceOperationFailed({ message: ANDROID_EMULATOR_FFMPEG_NO_LIBX264_MESSAGE }))))
    if (result.exitCode !== 0 || result.signal !== null) {
      return yield* Effect.fail(new DeviceOperationFailed({ message: ANDROID_EMULATOR_FFMPEG_NO_LIBX264_MESSAGE }))
    }
    const text = `${new TextDecoder().decode(result.stdout)}\n${result.stderr}`
    if (!encoderLine.test(text)) {
      return yield* Effect.fail(new DeviceOperationFailed({ message: ANDROID_EMULATOR_FFMPEG_NO_LIBX264_MESSAGE }))
    }
    return ffmpeg
  })
