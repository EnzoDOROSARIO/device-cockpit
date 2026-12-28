import { CurrentInvocation } from '@notrecode/kernel/invocation'
import { Kernel } from '@notrecode/kernel/kernel-service'
import { Effect, FileSystem, Option, Schema, Semaphore } from 'effect'
import { Base64 } from 'effect/encoding'
import { deviceClose, deviceList, deviceOpen, deviceScreenshot } from '../../contracts/device-agent-operations.ts'
import { agentOpenGuide } from '../../domain/agent-guide.ts'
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
import { agentEntry } from '../agent-handler.ts'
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

const nonEmpty = (value: unknown): string | undefined => (typeof value === 'string' && value.trim() !== '' ? value : undefined)

const messageOrReason = (value: unknown): string | undefined => {
  if (typeof value !== 'object' || value === null) {
    return undefined
  }
  if ('message' in value) {
    const message = nonEmpty(value.message)
    if (message !== undefined) {
      return message
    }
  }
  if ('reason' in value) {
    return nonEmpty(value.reason)
  }
  return undefined
}

const hintOf = (value: unknown): string | undefined => {
  if (typeof value !== 'object' || value === null || !('hint' in value)) {
    return undefined
  }
  return nonEmpty(value.hint)
}

const tagOf = (value: unknown): string | undefined => {
  if (typeof value !== 'object' || value === null || !('_tag' in value)) {
    return undefined
  }
  return nonEmpty(value._tag)
}

const failureMessage = (error: unknown): string => {
  const nested = typeof error === 'object' && error !== null && 'error' in error ? error.error : undefined
  return (
    messageOrReason(error) ?? messageOrReason(nested) ?? hintOf(error) ?? hintOf(nested) ?? tagOf(error) ?? tagOf(nested) ?? nonEmpty(error) ?? 'unknown reason'
  )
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
  readonly deviceId: DeviceId
  readonly ownThreadId: string
}): Effect.Effect<string | undefined, DeviceCockpitOperationError, Kernel> =>
  Effect.gen(function* () {
    const active = yield* input.deviceService.agentCommands.active
    const holders = active.filter(binding => binding.deviceId === input.deviceId && binding.threadId !== input.ownThreadId)
    const remaining: Array<AgentDeviceHolder> = []
    for (const holder of holders) {
      const activity = yield* readDeviceAgentThreadActivity(holder.threadId)
      if (activity.state === 'idle' || activity.state === 'missing') {
        const released = yield* input.deviceService.agentCommands.endForSession(holder.threadId, input.deviceId).pipe(Effect.option)
        if (Option.isNone(released)) {
          remaining.push({ threadId: holder.threadId, title: activity.thread?.title ?? null })
        }
      } else {
        remaining.push({ threadId: holder.threadId, title: activity.thread?.title ?? null })
      }
    }
    return agentDeviceHolderWarning(remaining)
  })

const storeScreenshot = (
  fs: FileSystem.FileSystem,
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
    const workspacePath = yield* Effect.result(
      Effect.gen(function* () {
        const materialized = yield* hostCall(
          'artifacts.materialize',
          {
            artifactId: artifact.id,
            name: 'device-screenshot.png',
          },
          answer => Schema.decodeUnknownEffect(Materialized)(answer),
        )
        const workspace = yield* hostCall('workspace.root', {}, answer => Schema.decodeUnknownEffect(WorkspaceRoot)(answer))
        return joinWorkspacePath(workspace.root, materialized.path)
      }),
    )
    if (workspacePath._tag === 'Success') {
      return { uri: artifact.uri, path: workspacePath.success }
    }
    const temporary = yield* fs.makeTempFile({ prefix: 'device-screenshot-', suffix: '.png' }).pipe(
      Effect.flatMap(tempPath => fs.writeFile(tempPath, png).pipe(Effect.as(tempPath))),
      Effect.result,
    )
    if (temporary._tag === 'Failure') {
      return yield* new DeviceOperationFailed({
        message: `${workspacePath.failure.message}; the temporary screenshot file could not be written: ${failureMessage(temporary.failure)}`,
      })
    }
    return { uri: artifact.uri, path: temporary.success }
  })

const closedWhilePreparing = (): DeviceOperationFailed =>
  new DeviceOperationFailed({
    message: 'The device was closed while device_open was preparing it. Call device_open again only if you still need it.',
  })

const listDevices = (deviceService: DeviceServiceShape, threadId: string) =>
  Effect.gen(function* () {
    const state = yield* deviceService.refresh
    return {
      service: state.service,
      platforms: state.platforms,
      devices: state.devices,
      open: state.sessions.filter(session => session.threadId === threadId),
    }
  })

const openDevice = (
  deviceService: DeviceServiceShape,
  lock: Semaphore.Semaphore,
  threadId: string,
  input: { readonly deviceId?: DeviceId; readonly platform?: DevicePlatform },
) =>
  Effect.gen(function* () {
    const listed = yield* deviceService.refresh
    const chosen = yield* chooseAgentDevice({
      devices: listed.devices,
      platforms: listed.platforms,
      ...(input.deviceId === undefined ? null : { deviceId: input.deviceId }),
      ...(input.platform === undefined ? null : { platform: input.platform }),
    })
    const session = yield* deviceService.open({
      threadId,
      deviceId: chosen.id,
      platform: chosen.platform,
      openedBy: 'agent',
    })
    return yield* Semaphore.withPermit(lock)(
      Effect.gen(function* () {
        const afterOpen = yield* deviceService.state
        const sessionStillOpen = afterOpen.sessions.some(
          candidate => candidate.threadId === threadId && candidate.deviceId === session.deviceId && candidate.platform === session.platform,
        )
        if (!sessionStillOpen) {
          return yield* closedWhilePreparing()
        }
        const openedDevice =
          afterOpen.devices.find(device => device.platform === session.platform && device.id === session.deviceId) ??
          (chosen.id === session.deviceId ? chosen : { ...chosen, id: session.deviceId, booted: true })
        const binding = yield* deviceService.agentCommands.create({
          threadId,
          deviceId: session.deviceId,
          platform: session.platform,
        })
        const afterCreate = yield* deviceService.state
        const sessionStillOpenAfterCreate = afterCreate.sessions.some(
          candidate => candidate.threadId === threadId && candidate.deviceId === session.deviceId && candidate.platform === session.platform,
        )
        if (!sessionStillOpenAfterCreate) {
          yield* deviceService.agentCommands.endForSession(threadId, session.deviceId).pipe(Effect.ignore)
          return yield* closedWhilePreparing()
        }
        const warning = yield* settleAgentClaims({
          deviceService,
          deviceId: session.deviceId,
          ownThreadId: threadId,
        })
        const admission = yield* Effect.result(requireAgentCall(deviceService))
        if (admission._tag === 'Failure') {
          yield* deviceService.agentCommands.endForSession(threadId, session.deviceId).pipe(Effect.ignore)
          return yield* admission.failure
        }
        const guide = agentOpenGuide({
          device: openedDevice,
          command: binding.command,
          ...(warning === undefined ? null : { leadingWarning: warning }),
        })
        return { device: openedDevice, guide, command: binding.command }
      }),
    )
  })

const screenshotDevice = (deviceService: DeviceServiceShape, fs: FileSystem.FileSystem, threadId: string, input: { readonly deviceId?: DeviceId }) =>
  Effect.gen(function* () {
    const state = yield* deviceService.state
    const sessions = state.sessions.filter(session => session.threadId === threadId)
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
    const png = yield* deviceService.screenshot({ threadId, deviceId: session.deviceId })
    const dimensions = pngDimensions(png)
    if (dimensions === null) {
      return yield* new DeviceOperationFailed({ message: 'The device screenshot was not a valid PNG.' })
    }
    const stored = yield* storeScreenshot(fs, threadId, png)
    return { uri: stored.uri, path: stored.path, mediaType: 'image/png', width: dimensions.width, height: dimensions.height }
  })

const closeDevice = (deviceService: DeviceServiceShape, threadId: string, input: { readonly deviceId?: DeviceId; readonly shutdown?: boolean }) =>
  Effect.gen(function* () {
    const result = yield* deviceService.close({
      threadId,
      ...(input.deviceId === undefined ? null : { deviceId: input.deviceId }),
      ...(input.shutdown === undefined ? null : { shutdown: input.shutdown }),
    })
    return result
  })

export const deviceAgentHandlerEntries = (
  deviceService: DeviceServiceShape,
): Effect.Effect<ReadonlyArray<UnaryPageHandlerEntry<Kernel>>, never, FileSystem.FileSystem> =>
  Effect.gen(function* () {
    const fs = yield* FileSystem.FileSystem
    const lock = yield* Semaphore.make(1)
    const admitted = requireAgentCall(deviceService)
    return [
      agentEntry(deviceList, admitted, call => listDevices(deviceService, call.threadId)),
      agentEntry(deviceOpen, admitted, (call, input) => openDevice(deviceService, lock, call.threadId, input)),
      agentEntry(deviceScreenshot, admitted, (call, input) => screenshotDevice(deviceService, fs, call.threadId, input)),
      agentEntry(deviceClose, admitted, (call, input) => closeDevice(deviceService, call.threadId, input)),
    ]
  })
