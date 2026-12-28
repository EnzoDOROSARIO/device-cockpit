import { CurrentInvocation } from '@notrecode/kernel/invocation'
import { Kernel } from '@notrecode/kernel/kernel-service'
import { Effect, Option, Schema } from 'effect'
import { Base64 } from 'effect/encoding'
import { deviceClose, deviceList, deviceOpen, deviceScreenshot } from '../../contracts/device-agent-operations.ts'
import { deviceAgentAccessRefusal } from '../../domain/device-agent-access.ts'
import { pngDimensions } from '../../domain/device-agent-png.ts'
import { chooseAgentDevice } from '../../domain/device-agent-selection.ts'
import type { AgentDeviceHolder } from '../../domain/device-agent-warning.ts'
import { agentDeviceHolderWarning } from '../../domain/device-agent-warning.ts'
import { DeviceOperationFailed, deviceNotOpenError } from '../../domain/device-errors.ts'
import type { DeviceCockpitOperationError } from '../../domain/device-errors.ts'
import type { DeviceCockpitSettings } from '../../domain/device-settings.ts'
import type { DeviceSession } from '../../domain/device-state.ts'
import type { DeviceId, DevicePlatform } from '../../domain/device-values.ts'
import { agentOpenGuide } from '../../domain/agent-guide.ts'
import { agentEntry } from '../agent-handler.ts'
import type { DeviceAgentClaimsShape } from '../device-agent-claims.ts'
import { makeDeviceAgentClaims } from '../device-agent-claims.ts'
import { lookupDeviceAgentThread, readDeviceAgentThreadActivity } from '../device-agent-host.ts'
import type { DeviceServiceShape } from '../device-service.ts'
import type { UnaryPageHandlerEntry } from '../page-handler.ts'

const ArtifactStored = Schema.Struct({
  id: Schema.String,
  uri: Schema.String,
  size: Schema.Int,
})

const Materialized = Schema.Struct({
  path: Schema.String,
})

const WorkspaceRoot = Schema.Struct({
  root: Schema.String,
})

const failureMessage = (error: unknown): string => {
  if (typeof error === 'object' && error !== null && 'message' in error && typeof error.message === 'string') {
    return error.message
  }
  return String(error)
}

const hostFailure = (operation: string, error: unknown): DeviceOperationFailed =>
  new DeviceOperationFailed({ message: `${operation} failed: ${failureMessage(error)}` })

const hostCall = <A>(
  operation: string,
  input: unknown,
  decode: (answer: unknown) => Effect.Effect<A, unknown>,
): Effect.Effect<A, DeviceOperationFailed, Kernel> =>
  Effect.gen(function* () {
    const kernel = yield* Kernel
    const answer = yield* kernel.invokeEncoded(operation, input).pipe(Effect.mapError(error => hostFailure(operation, error)))
    return yield* decode(answer).pipe(Effect.mapError(error => hostFailure(operation, error)))
  })

const joinWorkspacePath = (root: string, relative: string): string => {
  const cleanRoot = root.replace(/\/+$/u, '')
  const cleanRelative = relative.replace(/^\.\//u, '').replace(/^\/+/u, '')
  return cleanRoot === '' ? `/${cleanRelative}` : `${cleanRoot}/${cleanRelative}`
}

const projectIdFor = (settings: DeviceCockpitSettings, invocation: { readonly scope: { readonly project?: string; readonly thread?: string } }) =>
  Effect.gen(function* () {
    if (invocation.scope.project !== undefined && invocation.scope.project !== '') {
      return invocation.scope.project
    }
    if (Object.keys(settings.projectAgentAccess).length === 0 || invocation.scope.thread === undefined) {
      return null
    }
    return (yield* lookupDeviceAgentThread(invocation.scope.thread))?.project ?? null
  })

const requireAgentCall = (deviceService: DeviceServiceShape) =>
  Effect.gen(function* () {
    const invocation = yield* CurrentInvocation
    const settings = yield* deviceService.readSettings
    const projectId = yield* projectIdFor(settings, invocation)
    const refusal = deviceAgentAccessRefusal(settings, projectId)
    if (refusal !== null) {
      return yield* refusal
    }
    const threadId = invocation.scope.thread
    if (threadId === undefined || threadId === '') {
      return yield* new DeviceOperationFailed({ message: 'Device tools run only inside a thread.' })
    }
    return { threadId }
  })

const settleAgentClaims = (input: {
  readonly deviceService: DeviceServiceShape
  readonly claims: DeviceAgentClaimsShape
  readonly deviceId: DeviceId
  readonly ownThreadId: string
  readonly sessions: ReadonlyArray<DeviceSession>
}): Effect.Effect<string | undefined, DeviceCockpitOperationError, Kernel> =>
  Effect.gen(function* () {
    yield* input.claims.prune(input.sessions)
    const holders = (yield* input.claims.forDevice(input.deviceId)).filter(record => record.binding.threadId !== input.ownThreadId)
    const remaining: Array<AgentDeviceHolder> = []
    for (const holder of holders) {
      const activity = yield* readDeviceAgentThreadActivity(holder.binding.threadId)
      if (activity.state === 'idle' || activity.state === 'missing') {
        const released = yield* input.deviceService.agentCommands.endForSession(holder.binding.threadId, input.deviceId).pipe(Effect.option)
        if (Option.isSome(released)) {
          yield* input.claims.remove(holder.binding.threadId, input.deviceId)
        } else {
          remaining.push({ threadId: holder.binding.threadId, title: activity.thread?.title ?? null })
        }
      } else {
        remaining.push({ threadId: holder.binding.threadId, title: activity.thread?.title ?? null })
      }
    }
    return agentDeviceHolderWarning(remaining)
  })

const storeScreenshot = (
  threadId: string,
  png: Uint8Array,
): Effect.Effect<{ readonly uri: string; readonly path: string }, DeviceCockpitOperationError, Kernel> =>
  Effect.gen(function* () {
    const artifact = yield* hostCall(
      'artifacts.put',
      {
        base64: Base64.encode(png),
        mediaType: 'image/png',
        name: 'device-screenshot.png',
        thread: threadId,
      },
      answer => Schema.decodeUnknownEffect(ArtifactStored)(answer),
    )
    const materialized = yield* hostCall(
      'artifacts.materialize',
      {
        artifactId: artifact.id,
        name: 'device-screenshot.png',
      },
      answer => Schema.decodeUnknownEffect(Materialized)(answer),
    )
    const workspace = yield* hostCall('workspace.root', {}, answer => Schema.decodeUnknownEffect(WorkspaceRoot)(answer))
    return { uri: artifact.uri, path: joinWorkspacePath(workspace.root, materialized.path) }
  })

const listDevices = (deviceService: DeviceServiceShape) =>
  Effect.gen(function* () {
    const call = yield* requireAgentCall(deviceService)
    const state = yield* deviceService.refresh
    return {
      service: state.service,
      platforms: state.platforms,
      devices: state.devices,
      open: state.sessions.filter(session => session.threadId === call.threadId),
    }
  })

const openDevice = (
  deviceService: DeviceServiceShape,
  claims: DeviceAgentClaimsShape,
  input: { readonly deviceId?: DeviceId; readonly platform?: DevicePlatform },
) =>
  Effect.gen(function* () {
    const call = yield* requireAgentCall(deviceService)
    const listed = yield* deviceService.refresh
    yield* claims.prune(listed.sessions)
    const chosen = yield* chooseAgentDevice({
      devices: listed.devices,
      platforms: listed.platforms,
      ...(input.deviceId === undefined ? null : { deviceId: input.deviceId }),
      ...(input.platform === undefined ? null : { platform: input.platform }),
    })
    const session = yield* deviceService.open({
      threadId: call.threadId,
      deviceId: chosen.id,
      platform: chosen.platform,
      openedBy: 'agent',
    })
    const afterOpen = yield* deviceService.state
    const sessionStillOpen = afterOpen.sessions.some(
      candidate => candidate.threadId === call.threadId && candidate.deviceId === session.deviceId && candidate.platform === session.platform,
    )
    if (!sessionStillOpen) {
      return yield* new DeviceOperationFailed({
        message: 'The device was closed while device_open was preparing it. Call device_open again only if you still need it.',
      })
    }
    const openedDevice =
      afterOpen.devices.find(device => device.platform === session.platform && device.id === session.deviceId) ??
      (chosen.id === session.deviceId ? chosen : { ...chosen, id: session.deviceId, booted: true })
    const warning = yield* settleAgentClaims({
      deviceService,
      claims,
      deviceId: session.deviceId,
      ownThreadId: call.threadId,
      sessions: afterOpen.sessions,
    })
    const existing = yield* claims.get(call.threadId, session.deviceId)
    const binding =
      existing?.binding ??
      (yield* deviceService.agentCommands.create({
        threadId: call.threadId,
        deviceId: session.deviceId,
        platform: session.platform,
      }))
    yield* claims.set({ binding })
    const guide = agentOpenGuide({
      device: openedDevice,
      command: binding.command,
      ...(warning === undefined ? null : { leadingWarning: warning }),
    })
    return { device: openedDevice, guide, command: binding.command }
  })

const screenshotDevice = (deviceService: DeviceServiceShape, input: { readonly deviceId?: DeviceId }) =>
  Effect.gen(function* () {
    const call = yield* requireAgentCall(deviceService)
    const state = yield* deviceService.state
    const sessions = state.sessions.filter(session => session.threadId === call.threadId)
    let session: DeviceSession | undefined
    if (input.deviceId !== undefined) {
      const requested = input.deviceId
      session = sessions.find(candidate => candidate.deviceId === requested || candidate.openedAs === requested)
      if (session === undefined) {
        return yield* deviceNotOpenError(requested)
      }
    } else {
      session = sessions.at(-1)
      if (session === undefined) {
        return yield* deviceNotOpenError()
      }
    }
    const png = yield* deviceService.screenshot({ threadId: call.threadId, deviceId: session.deviceId })
    const dimensions = pngDimensions(png)
    if (dimensions === null) {
      return yield* new DeviceOperationFailed({ message: 'The device screenshot was not a valid PNG.' })
    }
    const stored = yield* storeScreenshot(call.threadId, png)
    return { uri: stored.uri, path: stored.path, width: dimensions.width, height: dimensions.height }
  })

const closeDevice = (deviceService: DeviceServiceShape, claims: DeviceAgentClaimsShape, input: { readonly deviceId?: DeviceId; readonly shutdown?: boolean }) =>
  Effect.gen(function* () {
    const call = yield* requireAgentCall(deviceService)
    const result = yield* deviceService.close({
      threadId: call.threadId,
      ...(input.deviceId === undefined ? null : { deviceId: input.deviceId }),
      ...(input.shutdown === undefined ? null : { shutdown: input.shutdown }),
    })
    const state = yield* deviceService.state
    yield* claims.prune(state.sessions)
    return result
  })

export const deviceAgentHandlerEntries = (deviceService: DeviceServiceShape): Effect.Effect<ReadonlyArray<UnaryPageHandlerEntry<Kernel>>> =>
  Effect.gen(function* () {
    const claims = yield* makeDeviceAgentClaims
    return [
      agentEntry(deviceList, () => listDevices(deviceService)),
      agentEntry(deviceOpen, input => openDevice(deviceService, claims, input)),
      agentEntry(deviceScreenshot, input => screenshotDevice(deviceService, input)),
      agentEntry(deviceClose, input => closeDevice(deviceService, claims, input)),
    ]
  })
