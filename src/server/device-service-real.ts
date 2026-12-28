import type { ChildProcessSpawner } from 'effect/process'
import { Clock, Deferred, Duration, Effect, Fiber, Queue, Ref, Stream, SubscriptionRef } from 'effect'
import type { FileSystem, Path } from 'effect'
import { actionSupportedOn } from '../domain/device-actions.ts'
import type { AgentCommandBinding } from '../domain/device-agent.ts'
import type { DeviceAction } from '../domain/device-actions.ts'
import type { DeviceDetail } from '../domain/device-detail.ts'
import {
  DeviceActionUnavailable,
  DeviceNotFound,
  DeviceNotOpen,
  DeviceOperationFailed,
  DevicePlatformUnavailable,
  LiveInputRefused,
  LiveTicketRefused,
  devicesOffError,
} from '../domain/device-errors.ts'
import type { DeviceCockpitOperationError } from '../domain/device-errors.ts'
import type { AccessibilitySnapshot, DeviceEventLog, DeviceEventLogEntry, DeviceForegroundApp } from '../domain/device-info.ts'
import { DEVICE_EVENT_LOG_LIMIT } from '../domain/device-info.ts'
import type { LiveInputAck, LiveInputBatch, LiveViewerInputState } from '../domain/device-input.ts'
import { applyLiveInputEvents, emptyLiveViewerInputState, releaseLiveViewerInput, viewerBatchIsStale } from '../domain/device-input.ts'
import type { LiveMedia, LiveTicket } from '../domain/device-live.ts'
import { LIVE_STREAM_MAX_MS, LIVE_TICKET_TTL_MS, encodeLiveFrame } from '../domain/device-live.ts'
import type { DeviceCockpitSettings, DeviceCockpitSettingsPatch } from '../domain/device-settings.ts'
import { offDeviceServiceStatus } from '../domain/device-service.ts'
import type { DeviceCockpitState, DevicePlatforms, DeviceSession, OpenedBy, PlatformSupport, ServiceStatus } from '../domain/device-state.ts'
import { offPlatforms } from '../domain/device-state.ts'
import type { DeviceToolProgresses } from '../domain/device-tools.ts'
import { missingDeviceToolProgresses } from '../domain/device-tools.ts'
import type { Device, DeviceId, DevicePlatform } from '../domain/device-values.ts'
import { platformLabel } from '../domain/device-values.ts'
import type { AgentCommandsShape } from './agent-commands.ts'
import type { DeviceHubShape } from './device-hub.ts'
import type { DevicePlatformShape } from './device-platform.ts'
import type { DeviceServiceShape, OpenServiceRequest } from './device-service.ts'
import type { RealDeviceToolsShape } from './device-tools-real.ts'
import { makeRealDeviceTools } from './device-tools-real.ts'
import type { RealDeviceHubOptions } from './device-hub-real.ts'
import { makeRealDeviceHub } from './device-hub-real.ts'
import type { DeviceSettingsStoreShape } from './device-settings-store.ts'
import { makeDeviceSettingsStore } from './device-settings-store.ts'

export interface RealDeviceServiceOptions {
  readonly dataDir: string
  readonly fs: FileSystem.FileSystem
  readonly path: Path.Path
  readonly spawner: ChildProcessSpawner.ChildProcessSpawner['Service']
  readonly nodePath?: string
  readonly npmPath?: string
  readonly packageDir?: string
  readonly env?: Readonly<Record<string, string | undefined>>
  readonly fetchImpl?: (url: string) => Promise<Response>
  readonly hubOptions?: Partial<Omit<RealDeviceHubOptions, 'tools' | 'dataDir' | 'fs' | 'path' | 'spawner'>>
  readonly platformIos?: DevicePlatformShape
  readonly platformAndroid?: DevicePlatformShape
  readonly agentCommands?: AgentCommandsShape
  readonly tools?: RealDeviceToolsShape
  readonly hub?: DeviceHubShape
  readonly settingsStore?: DeviceSettingsStoreShape
  readonly maxStreamMs?: number
}

export interface RealDeviceServiceShape extends DeviceServiceShape {
  readonly stop: Effect.Effect<void>
}

const makeNoopAgentCommands = (): AgentCommandsShape => {
  const unavailable = Effect.fail(new DeviceOperationFailed({ message: 'Agent commands are not available yet.' }))
  return {
    create: () => unavailable,
    endForThread: () => Effect.succeed([] as ReadonlyArray<AgentCommandBinding>),
    endForDevice: () => Effect.succeed([] as ReadonlyArray<AgentCommandBinding>),
    endForSession: () => Effect.succeed([] as ReadonlyArray<AgentCommandBinding>),
    endAll: Effect.succeed([] as ReadonlyArray<AgentCommandBinding>),
  }
}

const unavailablePlatform = (platform: DevicePlatform): DevicePlatformShape => {
  const fail = <A>(): Effect.Effect<A, DeviceCockpitOperationError> =>
    Effect.fail(
      new DevicePlatformUnavailable({
        message: `${platformLabel(platform)} devices are not available yet.`,
      }),
    )
  const availability: Effect.Effect<PlatformSupport, DeviceCockpitOperationError> = Effect.succeed({
    available: false,
    reason: `${platformLabel(platform)} support was not loaded.`,
    listIncomplete: false,
  })
  return {
    platform,
    availability,
    list: fail(),
    start: () => fail(),
    shutDown: () => fail(),
    detail: () => fail(),
    action: () => fail(),
    screenshot: () => fail(),
    accessibility: () => fail(),
    eventLog: () => Stream.fail(new DevicePlatformUnavailable({ message: `${platformLabel(platform)} devices are not available yet.` })),
    foregroundApp: () => Stream.fail(new DevicePlatformUnavailable({ message: `${platformLabel(platform)} devices are not available yet.` })),
    liveFrames: () => Stream.fail(new DevicePlatformUnavailable({ message: `${platformLabel(platform)} devices are not available yet.` })),
    input: () => fail(),
  }
}

interface ViewerRecord {
  readonly ticket: string
  readonly viewerId: string
  readonly threadId: string
  readonly deviceId: DeviceId
  readonly platform: DevicePlatform
  readonly media: LiveMedia
  readonly expiresAt: number
  readonly inputState: LiveViewerInputState
  readonly claimed: boolean
  readonly connected: boolean
  readonly ended: boolean
  readonly endReason: string | null
  readonly endSignal: Deferred.Deferred<string>
}

const notOpenMessage = (deviceId: DeviceId): string => `Device ${deviceId} is not open in this thread. Open it first.`

const noopToolsChange = (_progress: DeviceToolProgresses): Effect.Effect<void> => Effect.void
const noopHubStatus = (_status: ServiceStatus): Effect.Effect<void> => Effect.void

const findListedDevice = (devices: ReadonlyArray<Device>, platform: DevicePlatform, deviceId: DeviceId): Device | undefined =>
  devices.find(
    device =>
      device.platform === platform &&
      (device.id === deviceId || (device.platform === 'android' && !device.physical && device.booted && device.name === deviceId)),
  )

export const makeRealDeviceService = (options: RealDeviceServiceOptions): Effect.Effect<RealDeviceServiceShape, DeviceOperationFailed> =>
  Effect.gen(function* () {
    const { dataDir, fs, path, spawner } = options
    const platformIos = options.platformIos ?? unavailablePlatform('ios')
    const platformAndroid = options.platformAndroid ?? unavailablePlatform('android')
    const platformFor = (platform: DevicePlatform): DevicePlatformShape => (platform === 'ios' ? platformIos : platformAndroid)

    const settingsStore = options.settingsStore ?? (yield* makeDeviceSettingsStore({ dataDir, fs, path }))
    const initialSettings = yield* settingsStore.read
    const settingsRef = yield* Ref.make<DeviceCockpitSettings>(initialSettings.settings)
    const unreadableRef = yield* Ref.make<boolean>(initialSettings.unreadable)
    const agentCommands = options.agentCommands ?? makeNoopAgentCommands()
    const viewersRef = yield* Ref.make<ReadonlyMap<string, ViewerRecord>>(new Map())

    let onToolsChange: (progress: DeviceToolProgresses) => Effect.Effect<void> = noopToolsChange
    let fatalStop: Effect.Effect<void> = Effect.void

    const tools: RealDeviceToolsShape =
      options.tools ??
      (yield* makeRealDeviceTools({
        dataDir,
        fs,
        path,
        spawner,
        nodePath: options.nodePath ?? globalThis.process.execPath ?? 'node',
        ...(options.npmPath === undefined ? null : { npmPath: options.npmPath }),
        ...(options.packageDir === undefined ? null : { packageDir: options.packageDir }),
        ...(options.fetchImpl === undefined ? null : { fetchImpl: options.fetchImpl }),
        onChange: progress => onToolsChange(progress),
        onWrongChecksum: () => fatalStop,
      }))

    const initialTools = yield* tools.progress
    let onHubStatus: (status: ServiceStatus) => Effect.Effect<void> = noopHubStatus
    const hub: DeviceHubShape =
      options.hub ??
      (yield* makeRealDeviceHub({
        tools,
        dataDir,
        fs,
        path,
        spawner,
        ...(options.nodePath === undefined ? null : { nodePath: options.nodePath }),
        ...(options.env === undefined ? null : { env: options.env }),
        ...(options.hubOptions ?? {}),
        onStatusChange: status => onHubStatus(status),
      }))

    const initialStatus: ServiceStatus = initialSettings.unreadable
      ? {
          state: 'disabled',
          detail: 'Device settings could not be read, so devices are off. Save settings to replace the file.',
        }
      : initialSettings.settings.useDevices
        ? { state: 'idle', detail: null }
        : { state: 'disabled', detail: null }
    const initialPlatforms: DevicePlatforms =
      initialSettings.settings.useDevices && !initialSettings.unreadable
        ? {
            ios: { available: false, reason: 'Devices have not been listed yet.', listIncomplete: false },
            android: { available: false, reason: 'Devices have not been listed yet.', listIncomplete: false },
          }
        : offPlatforms
    const stateRef = yield* SubscriptionRef.make<DeviceCockpitState>({
      revision: 0,
      service: initialStatus,
      platforms: initialPlatforms,
      devices: [],
      starting: [],
      sessions: [],
      tools: initialTools ?? missingDeviceToolProgresses,
    })

    const publish = (change: (state: DeviceCockpitState) => DeviceCockpitState) =>
      SubscriptionRef.updateAndGet(stateRef, state => ({ ...change(state), revision: state.revision + 1 }))

    onToolsChange = progress => publish(state => ({ ...state, tools: progress })).pipe(Effect.asVoid)
    onHubStatus = status =>
      Effect.gen(function* () {
        const settings = yield* Ref.get(settingsRef)
        if (!settings.useDevices) {
          return
        }
        if (status.state === 'starting' || status.state === 'installing' || status.state === 'failed') {
          yield* publish(state => (state.service.state === 'ready' && status.state === 'installing' ? state : { ...state, service: status }))
        } else if (status.state === 'disabled') {
          const current = yield* SubscriptionRef.get(stateRef)
          if (current.service.state === 'ready' || current.service.state === 'starting') {
            yield* publish(state => ({ ...state, service: { state: 'idle', detail: null } }))
          }
        }
      })

    const endViewer = (viewerId: string, reason: string): Effect.Effect<void> =>
      Effect.gen(function* () {
        type EndOutcome =
          | { readonly _tag: 'none' }
          | {
              readonly _tag: 'ended'
              readonly record: ViewerRecord
              readonly released: ReturnType<typeof releaseLiveViewerInput>
            }
        const outcome = yield* Ref.modify<ReadonlyMap<string, ViewerRecord>, EndOutcome>(viewersRef, viewers => {
          const record = viewers.get(viewerId)
          if (record === undefined || record.ended) {
            return [{ _tag: 'none' }, viewers]
          }
          const released = releaseLiveViewerInput(record.inputState)
          const next: ViewerRecord = {
            ...record,
            inputState: released.state,
            ended: true,
            endReason: reason,
          }
          return [{ _tag: 'ended', record: next, released }, new Map(viewers).set(viewerId, next)]
        })
        if (outcome._tag === 'none') {
          return
        }
        yield* Deferred.succeed(outcome.record.endSignal, reason).pipe(Effect.ignore)
        if (outcome.released.events.length > 0) {
          const platform = platformFor(outcome.record.platform)
          yield* platform.input(outcome.record.deviceId, outcome.released.events).pipe(Effect.ignore)
        }
      })

    const endViewersWhere = (predicate: (record: ViewerRecord) => boolean, reason: string): Effect.Effect<void> =>
      Effect.gen(function* () {
        const viewers = yield* Ref.get(viewersRef)
        for (const record of viewers.values()) {
          if (!record.ended && predicate(record)) {
            yield* endViewer(record.viewerId, reason)
          }
        }
      })

    const endAllViewers = (reason: string) => endViewersWhere(() => true, reason)
    const endViewersForDevice = (deviceId: DeviceId, reason: string) => endViewersWhere(record => record.deviceId === deviceId, reason)
    const endViewersForSession = (threadId: string, deviceId: DeviceId, reason: string) =>
      endViewersWhere(record => record.threadId === threadId && record.deviceId === deviceId, reason)

    fatalStop = Effect.gen(function* () {
      yield* endAllViewers('device-tool-failed')
      yield* agentCommands.endAll.pipe(Effect.ignore)
      yield* hub.stop.pipe(Effect.ignore)
      yield* publish(state => ({
        ...state,
        service: {
          state: 'failed',
          detail: 'The Android phone helper did not match its checksum, so devices stopped. Check this computer’s network connection and try again.',
        },
        platforms: offPlatforms,
        devices: [],
        starting: [],
        sessions: [],
      }))
    })

    const refresh: Effect.Effect<DeviceCockpitState, DeviceCockpitOperationError> = Effect.gen(function* () {
      const settings = yield* Ref.get(settingsRef)
      if (!settings.useDevices) {
        return yield* Effect.fail(devicesOffError())
      }
      const hubStatus = yield* hub.ensureReady
      if (hubStatus.state === 'failed') {
        yield* publish(state => ({ ...state, service: hubStatus }))
        return yield* Effect.fail(new DeviceOperationFailed({ message: hubStatus.detail ?? 'The device hub could not start.' }))
      }
      if (hubStatus.state === 'starting' || hubStatus.state === 'installing') {
        yield* publish(state => ({ ...state, service: hubStatus }))
      }
      const before = yield* SubscriptionRef.get(stateRef)
      const listOne = (platform: DevicePlatformShape, previous: PlatformSupport) =>
        Effect.gen(function* () {
          const availability = yield* platform.availability.pipe(
            Effect.catch(error =>
              Effect.succeed({
                available: false,
                reason: error.message,
                listIncomplete: false,
              } satisfies PlatformSupport),
            ),
          )
          if (!availability.available) {
            return {
              support: { available: false, reason: availability.reason, listIncomplete: false },
              devices: [] as ReadonlyArray<Device>,
              keepPrevious: false,
            }
          }
          const listed = yield* platform.list.pipe(
            Effect.catch(error =>
              Effect.succeed({
                devices: [] as ReadonlyArray<Device>,
                incomplete: true,
                detail: error.message,
              }),
            ),
          )
          if (listed.incomplete) {
            return {
              support: {
                available: true,
                reason: availability.reason,
                listIncomplete: true,
              },
              devices: before.devices.filter(device => device.platform === platform.platform),
              keepPrevious: true,
            }
          }
          void previous
          return {
            support: { available: true, reason: null, listIncomplete: false },
            devices: listed.devices,
            keepPrevious: false,
          }
        })
      const iosResult = yield* listOne(platformIos, before.platforms.ios)
      const androidResult = yield* listOne(platformAndroid, before.platforms.android)
      const devices = [...iosResult.devices, ...androidResult.devices]
      const platforms: DevicePlatforms = {
        ios: iosResult.support,
        android: androidResult.support,
      }
      return yield* publish(state => ({
        ...state,
        service: { state: 'ready', detail: null },
        platforms,
        devices,
      }))
    })

    const open = (input: OpenServiceRequest & { readonly openedBy: OpenedBy }): Effect.Effect<DeviceSession, DeviceCockpitOperationError> =>
      Effect.gen(function* () {
        const settings = yield* Ref.get(settingsRef)
        if (!settings.useDevices) {
          return yield* Effect.fail(devicesOffError())
        }
        let listed = yield* SubscriptionRef.get(stateRef)
        let device = findListedDevice(listed.devices, input.platform, input.deviceId)
        if (listed.service.state !== 'ready' || device === undefined) {
          listed = yield* refresh
          device = findListedDevice(listed.devices, input.platform, input.deviceId)
        }
        if (device === undefined) {
          return yield* Effect.fail(new DeviceNotFound({ message: `Device ${input.deviceId} was not found.` }))
        }
        let current = device
        let openedAs: DeviceId | undefined
        if (!device.booted) {
          const startingEntry = {
            threadId: input.threadId,
            deviceId: device.id,
            platform: device.platform,
            name: device.name,
          }
          yield* publish(state => ({
            ...state,
            starting: [
              ...state.starting.filter(entry => !(entry.threadId === input.threadId && entry.deviceId === device.id && entry.platform === device.platform)),
              startingEntry,
            ],
          }))
          const clearStarting = (fromDeviceId: DeviceId) =>
            publish(state => ({
              ...state,
              starting: state.starting.filter(
                entry => !(entry.threadId === input.threadId && entry.deviceId === fromDeviceId && entry.platform === device.platform),
              ),
            }))
          const platform = platformFor(device.platform)
          const started = yield* platform.start({ deviceId: device.id, name: device.name }).pipe(
            Effect.catch(error =>
              Effect.gen(function* () {
                yield* clearStarting(device.id).pipe(Effect.ignore)
                return yield* Effect.fail(error)
              }),
            ),
          )
          yield* clearStarting(device.id).pipe(Effect.ignore)
          const settingsNow = yield* Ref.get(settingsRef)
          if (!settingsNow.useDevices) {
            return yield* Effect.fail(devicesOffError())
          }
          current = started
          if (started.id !== device.id) {
            openedAs = device.id
          }
          yield* publish(state => ({
            ...state,
            devices: [...state.devices.filter(candidate => !(candidate.platform === current.platform && candidate.id === device.id)), current],
          }))
        }
        const now = yield* Clock.currentTimeMillis
        const latest = yield* SubscriptionRef.get(stateRef)
        const existing = latest.sessions.find(
          session =>
            session.threadId === input.threadId &&
            session.platform === input.platform &&
            (session.deviceId === current.id || (openedAs !== undefined && (session.openedAs === openedAs || session.deviceId === openedAs))),
        )
        const openedAsFinal = openedAs ?? existing?.openedAs
        const session: DeviceSession = {
          threadId: input.threadId,
          deviceId: current.id,
          platform: input.platform,
          openedAt: now,
          openedBy: input.openedBy,
          ...(openedAsFinal === undefined ? null : { openedAs: openedAsFinal }),
        }
        yield* publish(state => ({
          ...state,
          starting: state.starting.filter(entry => !(entry.threadId === input.threadId && entry.deviceId === device.id && entry.platform === input.platform)),
          sessions: [
            ...state.sessions.filter(
              candidate =>
                !(
                  candidate.threadId === input.threadId &&
                  candidate.platform === input.platform &&
                  (candidate.deviceId === current.id ||
                    (openedAsFinal !== undefined && candidate.openedAs === openedAsFinal) ||
                    (openedAs !== undefined && candidate.deviceId === openedAs))
                ),
            ),
            session,
          ],
        }))
        return session
      })

    const close = (input: {
      readonly threadId: string
      readonly deviceId?: DeviceId
      readonly shutdown?: boolean
    }): Effect.Effect<{ readonly closedSessions: number; readonly poweredOff: boolean }, DeviceCockpitOperationError> =>
      Effect.gen(function* () {
        const state = yield* SubscriptionRef.get(stateRef)
        const matches = state.sessions.filter(
          session =>
            session.threadId === input.threadId && (input.deviceId === undefined || session.deviceId === input.deviceId || session.openedAs === input.deviceId),
        )
        if (matches.length === 0) {
          if (input.shutdown === true) {
            return yield* Effect.fail(
              new DeviceOperationFailed({
                message: 'Device session lookup failed: no matching session in this thread, so no shutdown was attempted.',
              }),
            )
          }
          return { closedSessions: 0, poweredOff: false }
        }
        if (input.shutdown !== true) {
          for (const session of matches) {
            yield* endViewersForSession(session.threadId, session.deviceId, 'device-closed')
            yield* agentCommands.endForSession(session.threadId, session.deviceId).pipe(Effect.ignore)
          }
          const keys = new Set(matches.map(session => `${session.threadId}|${session.platform}|${session.deviceId}`))
          yield* publish(previous => ({
            ...previous,
            sessions: previous.sessions.filter(session => !keys.has(`${session.threadId}|${session.platform}|${session.deviceId}`)),
          }))
          return { closedSessions: matches.length, poweredOff: false }
        }
        const deviceKeys = new Set(matches.map(session => `${session.platform}:${session.deviceId}`))
        const ending = state.sessions.filter(session => deviceKeys.has(`${session.platform}:${session.deviceId}`))
        const targets = [...deviceKeys].flatMap(key => {
          const match = state.devices.find(device => `${device.platform}:${device.id}` === key)
          return match === undefined ? [] : [match]
        })
        if (targets.length === 0) {
          return yield* Effect.fail(new DeviceNotFound({ message: `Device ${input.deviceId ?? matches[0]?.deviceId ?? ''} was not found.` }))
        }
        for (const device of targets) {
          const platform = platformFor(device.platform)
          yield* platform.shutDown(device.id)
        }
        for (const device of targets) {
          yield* endViewersForDevice(device.id, 'device-closed')
          yield* agentCommands.endForDevice(device.id).pipe(Effect.ignore)
        }
        const endingKeys = new Set(ending.map(session => `${session.threadId}|${session.platform}|${session.deviceId}`))
        const targetKeys = new Set(targets.map(device => `${device.platform}:${device.id}`))
        yield* publish(previous => ({
          ...previous,
          devices: previous.devices.map(device => (targetKeys.has(`${device.platform}:${device.id}`) ? { ...device, booted: false } : device)),
          sessions: previous.sessions.filter(session => !endingKeys.has(`${session.threadId}|${session.platform}|${session.deviceId}`)),
        }))
        return { closedSessions: ending.length, poweredOff: true }
      })

    const shutDown = (input: {
      readonly deviceId: DeviceId
      readonly platform: DevicePlatform
    }): Effect.Effect<{ readonly poweredOff: true }, DeviceCockpitOperationError> =>
      Effect.gen(function* () {
        const settings = yield* Ref.get(settingsRef)
        if (!settings.useDevices) {
          return yield* Effect.fail(devicesOffError())
        }
        let listed = yield* SubscriptionRef.get(stateRef)
        let device = findListedDevice(listed.devices, input.platform, input.deviceId)
        if (listed.service.state !== 'ready' || device === undefined) {
          listed = yield* refresh
          device = findListedDevice(listed.devices, input.platform, input.deviceId)
        }
        if (device === undefined) {
          return yield* Effect.fail(new DeviceNotFound({ message: `Device ${input.deviceId} was not found.` }))
        }
        const sessionsOnDevice = listed.sessions.filter(session => session.platform === device.platform && session.deviceId === device.id)
        yield* endViewersForDevice(device.id, 'device-closed')
        yield* agentCommands.endForDevice(device.id).pipe(Effect.ignore)
        if (sessionsOnDevice.length > 0) {
          yield* publish(previous => ({
            ...previous,
            sessions: previous.sessions.filter(session => !(session.platform === device.platform && session.deviceId === device.id)),
          }))
        }
        if (!device.booted) {
          return { poweredOff: true as const }
        }
        const platform = platformFor(device.platform)
        yield* platform.shutDown(device.id)
        yield* publish(previous => ({
          ...previous,
          devices: previous.devices.map(candidate =>
            candidate.platform === device.platform && candidate.id === device.id ? { ...candidate, booted: false } : candidate,
          ),
        }))
        return { poweredOff: true as const }
      })

    const requireOpen = (input: {
      readonly threadId: string
      readonly deviceId: DeviceId
    }): Effect.Effect<{ session: DeviceSession; device: Device }, DeviceCockpitOperationError> =>
      Effect.gen(function* () {
        const state = yield* SubscriptionRef.get(stateRef)
        const session = state.sessions.find(
          candidate => candidate.threadId === input.threadId && (candidate.deviceId === input.deviceId || candidate.openedAs === input.deviceId),
        )
        if (session === undefined) {
          return yield* Effect.fail(new DeviceNotOpen({ message: notOpenMessage(input.deviceId) }))
        }
        const device = state.devices.find(candidate => candidate.platform === session.platform && candidate.id === session.deviceId)
        if (device === undefined) {
          return yield* Effect.fail(new DeviceNotFound({ message: `Device ${session.deviceId} was not found.` }))
        }
        return { session, device }
      })

    const detail = (input: { readonly threadId: string; readonly deviceId: DeviceId }): Effect.Effect<DeviceDetail, DeviceCockpitOperationError> =>
      Effect.gen(function* () {
        const { session } = yield* requireOpen(input)
        return yield* platformFor(session.platform).detail(session.deviceId)
      })

    const action = (input: {
      readonly threadId: string
      readonly deviceId: DeviceId
      readonly action: DeviceAction
    }): Effect.Effect<DeviceDetail, DeviceCockpitOperationError> =>
      Effect.gen(function* () {
        const { session } = yield* requireOpen(input)
        if (!actionSupportedOn(session.platform, input.action)) {
          return yield* Effect.fail(
            new DeviceActionUnavailable({
              message: `Device action ${input.action._tag} is not supported on ${platformLabel(session.platform)}.`,
            }),
          )
        }
        return yield* platformFor(session.platform).action(session.deviceId, input.action)
      })

    const screenshot = (input: { readonly threadId: string; readonly deviceId: DeviceId }): Effect.Effect<Uint8Array, DeviceCockpitOperationError> =>
      Effect.gen(function* () {
        const { session } = yield* requireOpen(input)
        return yield* platformFor(session.platform).screenshot(session.deviceId)
      })

    const accessibility = (input: {
      readonly threadId: string
      readonly deviceId: DeviceId
    }): Effect.Effect<AccessibilitySnapshot, DeviceCockpitOperationError> =>
      Effect.gen(function* () {
        const { session } = yield* requireOpen(input)
        return yield* platformFor(session.platform).accessibility(session.deviceId)
      })

    const eventLog = (input: { readonly threadId: string; readonly deviceId: DeviceId }): Stream.Stream<DeviceEventLog, DeviceCockpitOperationError> =>
      Stream.unwrap(
        Effect.map(requireOpen(input), ({ session }) =>
          platformFor(session.platform)
            .eventLog(session.deviceId)
            .pipe(
              Stream.mapAccum(
                () => [] as ReadonlyArray<DeviceEventLogEntry>,
                (entries, entry) => {
                  const next = [...entries, entry].slice(-DEVICE_EVENT_LOG_LIMIT)
                  return [next, [{ entries: next }]] as const
                },
              ),
            ),
        ),
      )

    const foregroundApp = (input: {
      readonly threadId: string
      readonly deviceId: DeviceId
    }): Stream.Stream<DeviceForegroundApp, DeviceCockpitOperationError> =>
      Stream.unwrap(Effect.map(requireOpen(input), ({ session }) => platformFor(session.platform).foregroundApp(session.deviceId)))

    const liveTicket = (input: {
      readonly threadId: string
      readonly deviceId: DeviceId
      readonly media: LiveMedia
    }): Effect.Effect<LiveTicket, DeviceCockpitOperationError> =>
      Effect.gen(function* () {
        const settings = yield* Ref.get(settingsRef)
        if (!settings.useDevices) {
          return yield* Effect.fail(devicesOffError())
        }
        const state = yield* SubscriptionRef.get(stateRef)
        const session = state.sessions.find(
          candidate => candidate.threadId === input.threadId && (candidate.deviceId === input.deviceId || candidate.openedAs === input.deviceId),
        )
        if (session === undefined) {
          return yield* Effect.fail(new DeviceNotOpen({ message: notOpenMessage(input.deviceId) }))
        }
        const now = yield* Clock.currentTimeMillis
        const suffix = globalThis.crypto.randomUUID().replaceAll('-', '')
        const ticket = `live_${suffix}`
        const viewerId = `viewer_${suffix.slice(0, 12)}${Math.trunc(now).toString(36)}`
        const endSignal = yield* Deferred.make<string>()
        const record: ViewerRecord = {
          ticket,
          viewerId,
          threadId: session.threadId,
          deviceId: session.deviceId,
          platform: session.platform,
          media: input.media,
          expiresAt: now + LIVE_TICKET_TTL_MS,
          inputState: emptyLiveViewerInputState,
          claimed: false,
          connected: false,
          ended: false,
          endReason: null,
          endSignal,
        }
        yield* Ref.update(viewersRef, viewers => new Map(viewers).set(viewerId, record))
        return {
          ticket,
          viewerId,
          expiresAt: record.expiresAt,
          maxStreamMs: options.maxStreamMs ?? LIVE_STREAM_MAX_MS,
          media: input.media,
        }
      })

    const maxStreamMs = options.maxStreamMs ?? LIVE_STREAM_MAX_MS

    const liveVideo = (ticket: string): Stream.Stream<Uint8Array, DeviceCockpitOperationError> =>
      Stream.unwrap(
        Effect.gen(function* () {
          const settings = yield* Ref.get(settingsRef)
          if (!settings.useDevices) {
            return yield* Effect.fail(devicesOffError())
          }
          const now = yield* Clock.currentTimeMillis
          const viewers = yield* Ref.get(viewersRef)
          const record = [...viewers.values()].find(viewer => viewer.ticket === ticket)
          if (record === undefined) {
            return yield* Effect.fail(new LiveTicketRefused({ reason: 'unknown', message: 'This live video ticket is not valid.' }))
          }
          if (record.ended) {
            return yield* Effect.fail(new LiveTicketRefused({ reason: 'ended', message: 'This live video ticket has ended.' }))
          }
          if (record.claimed) {
            return yield* Effect.fail(new LiveTicketRefused({ reason: 'ended', message: 'This live video ticket is already in use or has ended.' }))
          }
          if (now >= record.expiresAt) {
            return yield* Effect.fail(new LiveTicketRefused({ reason: 'expired', message: 'This live video ticket has expired. Ask for a new one.' }))
          }
          const state = yield* SubscriptionRef.get(stateRef)
          if (!state.sessions.some(session => session.threadId === record.threadId && session.deviceId === record.deviceId)) {
            return yield* Effect.fail(new LiveTicketRefused({ reason: 'not-open', message: 'The device is no longer open in this thread.' }))
          }
          type ClaimOutcome = { readonly _tag: 'refused'; readonly reason: 'ended' } | { readonly _tag: 'ok'; readonly record: ViewerRecord }
          const claim = yield* Ref.modify<ReadonlyMap<string, ViewerRecord>, ClaimOutcome>(viewersRef, current => {
            const latest = current.get(record.viewerId)
            if (latest === undefined || latest.ended || latest.claimed) {
              return [{ _tag: 'refused', reason: 'ended' }, current]
            }
            const claimed: ViewerRecord = { ...latest, claimed: true, connected: true }
            return [{ _tag: 'ok', record: claimed }, new Map(current).set(latest.viewerId, claimed)]
          })
          if (claim._tag === 'refused') {
            return yield* Effect.fail(new LiveTicketRefused({ reason: 'ended', message: 'This live video ticket is already in use or has ended.' }))
          }
          const claimed = claim.record
          return Stream.callback<Uint8Array>(queue =>
            Effect.gen(function* () {
              yield* Effect.addFinalizer(() => endViewer(claimed.viewerId, 'viewer-left').pipe(Effect.ignore))
              const fiber = yield* Effect.forkScoped(
                Effect.gen(function* () {
                  const streamStartedAt = yield* Clock.currentTimeMillis
                  const baseMicros = Math.trunc(streamStartedAt * 1000)
                  let frameCounter = 0
                  const platform = platformFor(claimed.platform)
                  const frames = platform.liveFrames({
                    deviceId: claimed.deviceId,
                    media: claimed.media,
                    viewerId: claimed.viewerId,
                  })
                  const consume = frames.pipe(
                    Stream.runForEach(frame =>
                      Effect.gen(function* () {
                        frameCounter += 1
                        yield* Queue.offer(queue, encodeLiveFrame(frame))
                      }),
                    ),
                    Effect.catchCause(() => Effect.void),
                    Effect.as('platform-ended' as const),
                  )
                  const waitStop = Effect.race(Deferred.await(claimed.endSignal), Effect.sleep(Duration.millis(maxStreamMs)).pipe(Effect.as('max-lifetime')))
                  const outcome = yield* Effect.race(consume, waitStop.pipe(Effect.map(reason => ({ _tag: 'stop' as const, reason }))))
                  let reason: string
                  if (outcome === 'platform-ended') {
                    const latest = yield* Ref.get(viewersRef)
                    const current = latest.get(claimed.viewerId)
                    reason = current?.ended === true && current.endReason !== null ? current.endReason : 'device-closed'
                    yield* endViewer(claimed.viewerId, reason).pipe(Effect.ignore)
                  } else {
                    reason = outcome.reason
                    yield* endViewer(claimed.viewerId, reason).pipe(Effect.ignore)
                  }
                  const nowMicros = (yield* Clock.currentTimeMillis) * 1000
                  const timestamp = Math.max(baseMicros + frameCounter * 33_333, Math.trunc(nowMicros))
                  yield* Queue.offer(queue, encodeLiveFrame({ _tag: 'end', flags: 0, timestamp, reason }))
                  yield* Queue.end(queue)
                }),
              )
              yield* Effect.addFinalizer(() => Fiber.interrupt(fiber).pipe(Effect.ignore))
            }),
          )
        }),
      )

    const liveInput = (input: LiveInputBatch): Effect.Effect<LiveInputAck, DeviceCockpitOperationError> =>
      Effect.gen(function* () {
        const settings = yield* Ref.get(settingsRef)
        if (!settings.useDevices) {
          return yield* Effect.fail(devicesOffError())
        }
        const now = yield* Clock.currentTimeMillis
        type InputOutcome = { readonly _tag: 'failed'; readonly error: LiveInputRefused } | { readonly _tag: 'accepted'; readonly record: ViewerRecord }
        const outcome = yield* Ref.modify<ReadonlyMap<string, ViewerRecord>, InputOutcome>(viewersRef, viewers => {
          const record = viewers.get(input.viewerId)
          if (record === undefined) {
            return [
              {
                _tag: 'failed',
                error: new LiveInputRefused({ reason: 'unknown-viewer', message: 'No live viewer matches this viewerId.' }),
              },
              viewers,
            ]
          }
          if (record.ended) {
            return [
              {
                _tag: 'failed',
                error: new LiveInputRefused({ reason: 'viewer-ended', message: 'This live viewer has ended.' }),
              },
              viewers,
            ]
          }
          if (!record.connected && now >= record.expiresAt) {
            return [
              {
                _tag: 'failed',
                error: new LiveInputRefused({ reason: 'expired', message: 'This live viewer ticket has expired.' }),
              },
              viewers,
            ]
          }
          if (viewerBatchIsStale(record.inputState, input.batchSeq)) {
            return [
              {
                _tag: 'failed',
                error: new LiveInputRefused({
                  reason: 'stale-batch',
                  message: `Batch ${input.batchSeq} is not newer than the last accepted batch.`,
                }),
              },
              viewers,
            ]
          }
          const nextState = applyLiveInputEvents(record.inputState, input.batchSeq, input.events)
          const next: ViewerRecord = { ...record, inputState: nextState }
          return [{ _tag: 'accepted', record: next }, new Map(viewers).set(input.viewerId, next)]
        })
        if (outcome._tag === 'failed') {
          return yield* Effect.fail(outcome.error)
        }
        yield* platformFor(outcome.record.platform).input(outcome.record.deviceId, input.events)
        return { batchSeq: input.batchSeq }
      })

    const saveSettings = (patch: DeviceCockpitSettingsPatch): Effect.Effect<DeviceCockpitSettings, DeviceCockpitOperationError> =>
      Effect.gen(function* () {
        const saved = yield* settingsStore.save(patch)
        const { previous, settings: next } = saved
        yield* Ref.set(settingsRef, next)
        yield* Ref.set(unreadableRef, false)
        if (previous.useDevices && !next.useDevices) {
          yield* endAllViewers('devices-off')
          yield* agentCommands.endAll.pipe(Effect.ignore)
          yield* hub.stop.pipe(Effect.ignore)
          yield* publish(state => ({
            ...state,
            service: { state: 'disabled', detail: null },
            platforms: offPlatforms,
            devices: [],
            starting: [],
            sessions: [],
          }))
        } else if (!previous.useDevices && next.useDevices) {
          yield* publish(state => ({
            ...state,
            service: { state: 'idle', detail: null },
          }))
        }
        if (previous.agentAccess && !next.agentAccess) {
          yield* agentCommands.endAll.pipe(Effect.ignore)
        }
        return next
      })

    const stop: Effect.Effect<void> = Effect.gen(function* () {
      yield* endAllViewers('devices-off')
      yield* agentCommands.endAll.pipe(Effect.ignore)
      yield* hub.stop.pipe(Effect.ignore)
    })

    return {
      status: Effect.succeed(offDeviceServiceStatus),
      state: SubscriptionRef.get(stateRef),
      watchState: SubscriptionRef.changes(stateRef),
      refresh,
      open,
      close,
      shutDown,
      detail,
      action,
      screenshot,
      accessibility,
      eventLog,
      foregroundApp,
      readSettings: Ref.get(settingsRef),
      saveSettings,
      liveTicket,
      liveVideo,
      liveInput,
      tools,
      agentCommands,
      stop,
    }
  })
