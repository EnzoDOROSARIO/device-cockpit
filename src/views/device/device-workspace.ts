import { Command, Component, Mount, Subscription } from '@effect/ui'
import { Html } from '@effect/ui/html'
import { KernelClient } from '@notrecode/web-plugin/client'
import { explainError } from '@notrecode/web-plugin/errors'
import { Duration, Effect, Option, Queue, Schema, Stream } from 'effect'
import { DeviceAction, permissionSupportedOn } from '../../domain/device-actions.ts'
import { deviceCockpitAccessibilityRead } from '../../contracts/operations/accessibility.ts'
import { deviceCockpitActionRun } from '../../contracts/operations/action.ts'
import { deviceCockpitDetailRead } from '../../contracts/operations/detail.ts'
import { deviceCockpitEventLogWatch } from '../../contracts/operations/event-log.ts'
import { deviceCockpitForegroundWatch } from '../../contracts/operations/foreground.ts'
import { deviceCockpitLiveInput } from '../../contracts/operations/live-input.ts'
import { deviceCockpitScreenshot } from '../../contracts/operations/screenshot.ts'
import { deviceCockpitClose } from '../../contracts/operations/sessions.ts'
import { deviceCockpitPluginId } from '../../domain/device-cockpit-identity.ts'
import { flatEnabled, initialViewMode, rotationsToPortrait, threeDEnabled } from '../../domain/device-3d.ts'
import { isDuoDevice, locationFixFromInput, locationPresets, screenshotFileName } from '../../domain/device-controls.ts'
import { LiveInputEvent } from '../../domain/device-input.ts'
import { DeviceId, asDeviceId } from '../../domain/device-values.ts'
import { ThreeDCanvasMount } from './device-3d-mount.ts'
import { SaveScreenshot } from './device-screenshot-download.ts'
import { DeviceWorkspaceMessage } from './device-workspace-message.ts'
import { DeviceWorkspaceModel, canAct, initialDeviceWorkspaceModel, inputConnectedOf, streamingOf, visibleOf } from './device-workspace-model.ts'
import { styles } from './device-workspace-styles.ts'
import { DeviceWorkspacePropsSchema } from './device-workspace-types.ts'
import { AccessibilityOverlayView, DeviceFoldControlsView, DeviceRailView, DeviceScreenStandIn, DeviceToolsPanelView } from './device-workspace-view.ts'

const commandId = (name: string) => `${deviceCockpitPluginId}/ui/${name}`

export class ReadDeviceDetail extends Command.Service<ReadDeviceDetail>()(commandId('ReadDeviceDetail'), {
  args: { threadId: Schema.String, deviceId: DeviceId },
  success: DeviceWorkspaceMessage,
  mode: 'switch',
}) {
  static readonly layer = this.toLayer(
    Effect.gen(function* () {
      const client = yield* KernelClient
      return ({ threadId, deviceId }) =>
        client.invoke(deviceCockpitDetailRead, { threadId, deviceId }).pipe(
          Effect.match({
            onSuccess: detail => DeviceWorkspaceMessage.CompletedReadDetail({ detail }),
            onFailure: error => DeviceWorkspaceMessage.FailedReadDetail({ message: explainError(error).text }),
          }),
        )
    }),
  )
}

export class RunAction extends Command.Service<RunAction>()(commandId('RunAction'), {
  args: { threadId: Schema.String, deviceId: DeviceId, action: DeviceAction },
  success: DeviceWorkspaceMessage,
  mode: 'switch',
}) {
  static readonly layer = this.toLayer(
    Effect.gen(function* () {
      const client = yield* KernelClient
      return ({ threadId, deviceId, action }) => {
        const handled = client.invoke(deviceCockpitActionRun, { threadId, deviceId, action }).pipe(
          Effect.match({
            onSuccess: detail => DeviceWorkspaceMessage.CompletedAction({ action, detail }),
            onFailure: error => DeviceWorkspaceMessage.FailedAction({ action, message: explainError(error).text }),
          }),
        )
        return action._tag === 'setFoldPosture'
          ? handled.pipe(
              Effect.timeoutOption(Duration.seconds(12)),
              Effect.map(option =>
                Option.isSome(option) ? option.value : DeviceWorkspaceMessage.FailedAction({ action, message: 'Fold command timed out.' }),
              ),
            )
          : handled
      }
    }),
  )
}

export class SendLiveInput extends Command.Service<SendLiveInput>()(commandId('SendLiveInput'), {
  args: { viewerId: Schema.String, batchSeq: Schema.Int, events: Schema.Array(LiveInputEvent) },
  success: DeviceWorkspaceMessage,
  mode: 'switch',
}) {
  static readonly layer = this.toLayer(
    Effect.gen(function* () {
      const client = yield* KernelClient
      return ({ viewerId, batchSeq, events }) =>
        client.invoke(deviceCockpitLiveInput, { viewerId, batchSeq, events }).pipe(
          Effect.match({
            onSuccess: answer => DeviceWorkspaceMessage.InputCompleted({ batchSeq: answer.batchSeq }),
            onFailure: error => DeviceWorkspaceMessage.InputFailed({ message: explainError(error).text }),
          }),
        )
    }),
  )
}

export class CaptureScreenshot extends Command.Service<CaptureScreenshot>()(commandId('CaptureScreenshot'), {
  args: { threadId: Schema.String, deviceId: DeviceId, deviceName: Schema.String },
  success: DeviceWorkspaceMessage,
  mode: 'switch',
}) {
  static readonly layer = this.toLayer(
    Effect.gen(function* () {
      const client = yield* KernelClient
      return ({ threadId, deviceId, deviceName }) =>
        client.invoke(deviceCockpitScreenshot, { threadId, deviceId }).pipe(
          Effect.match({
            onSuccess: bytes => DeviceWorkspaceMessage.CapturedScreenshot({ bytes, fileName: screenshotFileName(deviceName, Date.now()) }),
            onFailure: error => DeviceWorkspaceMessage.FailedScreenshot({ message: explainError(error).text }),
          }),
        )
    }),
  )
}

export class PowerOffDevice extends Command.Service<PowerOffDevice>()(commandId('PowerOffDevice'), {
  args: { threadId: Schema.String, deviceId: DeviceId },
  success: DeviceWorkspaceMessage,
  mode: 'switch',
}) {
  static readonly layer = this.toLayer(
    Effect.gen(function* () {
      const client = yield* KernelClient
      return ({ threadId, deviceId }) =>
        client.invoke(deviceCockpitClose, { threadId, deviceId, shutdown: true }).pipe(
          Effect.match({
            onSuccess: () => DeviceWorkspaceMessage.PoweredOff(),
            onFailure: error => DeviceWorkspaceMessage.FailedPowerOff({ message: explainError(error).text }),
          }),
        )
    }),
  )
}

const foregroundSubscription = (threadId: string, deviceId: DeviceId) =>
  Stream.unwrap(
    Effect.gen(function* () {
      const client = yield* KernelClient
      return client.stream(deviceCockpitForegroundWatch, { threadId, deviceId }).pipe(
        Stream.map(app => DeviceWorkspaceMessage.ForegroundRead({ appId: app.appId })),
        Stream.catch(() => Stream.empty),
      )
    }),
  )

const eventLogSubscription = (threadId: string, deviceId: DeviceId) =>
  Stream.unwrap(
    Effect.gen(function* () {
      const client = yield* KernelClient
      return client.stream(deviceCockpitEventLogWatch, { threadId, deviceId }).pipe(
        Stream.map(log => DeviceWorkspaceMessage.EventLogRead({ log })),
        Stream.catch(error => Stream.make(DeviceWorkspaceMessage.EventLogFailed({ message: explainError(error).text }))),
      )
    }),
  )

const accessibilitySubscription = (threadId: string, deviceId: DeviceId) =>
  Stream.unwrap(
    Effect.gen(function* () {
      const client = yield* KernelClient
      return Stream.callback<DeviceWorkspaceMessage>(queue =>
        Effect.gen(function* () {
          yield* Effect.forkScoped(
            Effect.gen(function* () {
              while (true) {
                const message = yield* client.invoke(deviceCockpitAccessibilityRead, { threadId, deviceId }).pipe(
                  Effect.match({
                    onSuccess: snapshot => DeviceWorkspaceMessage.AccessibilityRead({ snapshot }),
                    onFailure: error => DeviceWorkspaceMessage.AccessibilityFailed({ message: explainError(error).text }),
                  }),
                )
                yield* Effect.sync(() => {
                  Queue.offerUnsafe(queue, message)
                })
                yield* Effect.sleep(Duration.millis(2000))
              }
            }),
          )
        }),
      )
    }),
  )

const actionFor = (threadId: string, deviceId: DeviceId, action: DeviceAction) => RunAction.make({ threadId, deviceId, action })

const clearedBy = (action: DeviceAction): Partial<DeviceWorkspaceModel> => {
  switch (action._tag) {
    case 'openUrl':
      return { openUrl: '' }
    case 'launchApp':
      return { launchApp: '' }
    case 'sendPush':
      return { pushText: '' }
    case 'clearLocation':
      return { latitude: '', longitude: '' }
    default:
      return {}
  }
}

const DeviceWorkspaceDef = Html.component({
  name: 'DeviceWorkspace',
  props: DeviceWorkspacePropsSchema,
  model: DeviceWorkspaceModel,
  message: DeviceWorkspaceMessage,
})

export const DeviceWorkspaceNoDeps = DeviceWorkspaceDef.make({
  init: $ =>
    $.set(initialDeviceWorkspaceModel(initialViewMode($.props.deviceName, isDuoDevice($.props.deviceName)))).run(
      ReadDeviceDetail.make({
        threadId: $.props.threadId,
        deviceId: asDeviceId($.props.deviceId),
      }),
    ),
  subscriptions: ({ model, props }) => {
    const visible = visibleOf(props)
    const threadId = props.threadId
    return [
      visible && Subscription.make('foreground', [threadId, props.deviceId] as const, ([thread, device]) => foregroundSubscription(thread, asDeviceId(device))),
      visible &&
        model.overlayOn &&
        Subscription.make('accessibility-overlay', [threadId, props.deviceId] as const, ([thread, device]) =>
          accessibilitySubscription(thread, asDeviceId(device)),
        ),
      visible &&
        props.platform === 'ios' &&
        model.eventLogOpen &&
        Subscription.make('event-log', [threadId, props.deviceId] as const, ([thread, device]) => eventLogSubscription(thread, asDeviceId(device))),
    ]
  },
  update: {
    CompletedReadDetail: ($, { detail }) =>
      $.evolve({
        detail,
        detailReading: false,
        detailFailed: null,
        foregroundApp: detail.foregroundApp !== null ? detail.foregroundApp : $.model.foregroundApp,
      }),
    FailedReadDetail: ($, { message }) => $.evolve({ detailReading: false, detailFailed: message }),
    RequestedRetryDetail: $ =>
      $.evolve({ detailReading: true, detailFailed: null }).run(
        ReadDeviceDetail.make({
          threadId: $.props.threadId,
          deviceId: asDeviceId($.props.deviceId),
        }),
      ),
    RequestedAction: ($, { action }) => {
      if (!canAct($.model, $.props)) {
        return $.model
      }
      return $.evolve({ pendingAction: action._tag, actionError: null, foldError: null, openMenu: 'none' }).run(
        actionFor($.props.threadId, asDeviceId($.props.deviceId), action),
      )
    },
    CompletedAction: ($, { action, detail }) =>
      $.evolve({
        detail,
        pendingAction: null,
        actionError: null,
        foldError: null,
        ...clearedBy(action),
      }),
    FailedAction: ($, { action, message }) =>
      $.evolve({
        pendingAction: null,
        actionError: message,
        foldError: action._tag === 'setDuoFoldShape' || action._tag === 'setDuoStance' || action._tag === 'setFoldPosture' ? message : $.model.foldError,
      }),
    ForegroundRead: ($, { appId }) => $.evolve({ foregroundApp: appId }),
    ToggledTools: $ => $.evolve({ toolsOpen: !$.model.toolsOpen, openMenu: 'none' }),
    ToggledOverlay: $ => {
      const overlayOn = !$.model.overlayOn
      return $.evolve({
        overlayOn,
        overlayReading: overlayOn,
        accessibility: null,
        viewMode: overlayOn && $.model.viewMode === '3d' ? 'flat' : $.model.viewMode,
      })
    },
    AccessibilityRead: ($, { snapshot }) => ($.model.overlayOn && visibleOf($.props) ? $.evolve({ accessibility: snapshot, overlayReading: false }) : $.model),
    AccessibilityFailed: $ => $.evolve({ overlayReading: false }),
    ToggledEventLog: $ => {
      const eventLogOpen = !$.model.eventLogOpen
      return $.evolve({
        eventLogOpen,
        eventLogLoading: eventLogOpen,
        eventLogError: null,
      })
    },
    EventLogRead: ($, { log }) =>
      $.model.eventLogOpen ? $.evolve({ eventLogEntries: log.entries.slice(-100), eventLogLoading: false, eventLogError: null }) : $.model,
    EventLogFailed: ($, { message }) => ($.model.eventLogOpen ? $.evolve({ eventLogLoading: false, eventLogError: message }) : $.model),
    UpdatedOpenUrl: ($, { value }) => $.evolve({ openUrl: value }),
    UpdatedLaunchApp: ($, { value }) => $.evolve({ launchApp: value }),
    UpdatedLatitude: ($, { value }) => $.evolve({ latitude: value }),
    UpdatedLongitude: ($, { value }) => $.evolve({ longitude: value }),
    UpdatedPermissionAppId: ($, { value }) => $.evolve({ permissionAppId: value }),
    UpdatedPermission: ($, { value }) => $.evolve({ permission: value }),
    UpdatedPushText: ($, { value }) => $.evolve({ pushText: value }),
    PickedLocationPreset: ($, { presetId }) => {
      const preset = locationPresets.find(candidate => candidate.id === presetId)
      if (preset === undefined || !canAct($.model, $.props)) {
        return $.model
      }
      const fix = locationFixFromInput(preset.latitude, preset.longitude)
      if (fix === null) {
        return $.model
      }
      return $.evolve({
        latitude: preset.latitude,
        longitude: preset.longitude,
        pendingAction: 'setLocation',
        actionError: null,
        foldError: null,
        openMenu: 'none',
      }).run(actionFor($.props.threadId, asDeviceId($.props.deviceId), { _tag: 'setLocation', latitude: fix.latitude, longitude: fix.longitude }))
    },
    SubmittedOpenUrl: $ => {
      if (!canAct($.model, $.props) || $.model.openUrl.trim() === '') {
        return $.model
      }
      return $.evolve({ pendingAction: 'openUrl', actionError: null, foldError: null }).run(
        actionFor($.props.threadId, asDeviceId($.props.deviceId), { _tag: 'openUrl', url: $.model.openUrl.trim() }),
      )
    },
    SubmittedLaunchApp: $ => {
      if (!canAct($.model, $.props) || $.model.launchApp.trim() === '') {
        return $.model
      }
      return $.evolve({ pendingAction: 'launchApp', actionError: null, foldError: null }).run(
        actionFor($.props.threadId, asDeviceId($.props.deviceId), { _tag: 'launchApp', appId: $.model.launchApp.trim() }),
      )
    },
    SubmittedLocation: $ => {
      const fix = locationFixFromInput($.model.latitude, $.model.longitude)
      if (fix === null || !canAct($.model, $.props)) {
        return $.model
      }
      return $.evolve({ pendingAction: 'setLocation', actionError: null, foldError: null }).run(
        actionFor($.props.threadId, asDeviceId($.props.deviceId), { _tag: 'setLocation', latitude: fix.latitude, longitude: fix.longitude }),
      )
    },
    SubmittedClearLocation: $ => {
      if (!canAct($.model, $.props)) {
        return $.model
      }
      return $.evolve({ pendingAction: 'clearLocation', actionError: null, foldError: null }).run(
        actionFor($.props.threadId, asDeviceId($.props.deviceId), { _tag: 'clearLocation' }),
      )
    },
    SubmittedPermission: ($, { decision }) => {
      const appId = $.model.permissionAppId.trim() !== '' ? $.model.permissionAppId.trim() : ($.model.foregroundApp?.trim() ?? '')
      if (!canAct($.model, $.props) || appId === '' || !permissionSupportedOn($.props.platform, $.model.permission)) {
        return $.model
      }
      return $.evolve({ pendingAction: 'setPermission', actionError: null, foldError: null }).run(
        actionFor($.props.threadId, asDeviceId($.props.deviceId), {
          _tag: 'setPermission',
          appId,
          permission: $.model.permission,
          decision,
        }),
      )
    },
    SubmittedPush: $ => {
      const appId = $.model.foregroundApp?.trim() ?? ''
      if ($.props.platform !== 'ios' || !canAct($.model, $.props) || appId === '') {
        return $.model
      }
      return $.evolve({ pendingAction: 'sendPush', actionError: null, foldError: null }).run(
        actionFor($.props.threadId, asDeviceId($.props.deviceId), { _tag: 'sendPush', appId, payload: $.model.pushText }),
      )
    },
    RequestedInput: ($, { event }) => {
      if ($.props.control !== undefined) {
        const control = $.props.control
        if (control === null) {
          return $.model
        }
        if (event._tag === 'button') {
          control.sendButton(event.button)
        } else if (event._tag === 'rotate') {
          control.rotate()
        } else {
          control.sendTouch([event])
        }
        return $.model
      }
      if ($.props.onSendInput !== undefined) {
        $.props.onSendInput(event)
        return $.model
      }
      if (!inputConnectedOf($.props) || !visibleOf($.props)) {
        return $.model
      }
      const viewerId = $.props.viewerId ?? null
      if (viewerId === null || viewerId === '') {
        return $.model
      }
      const queue = [...$.model.inputQueue, event]
      if ($.model.inputSending) {
        return $.evolve({ inputQueue: queue })
      }
      const batch = queue.slice(0, 64)
      const batchSeq = $.model.inputBatchSeq + 1
      return $.evolve({ inputQueue: queue.slice(batch.length), inputSending: true, inputBatchSeq: batchSeq }).run(
        SendLiveInput.make({ viewerId, batchSeq, events: batch }),
      )
    },
    InputCompleted: ($, { batchSeq }) => {
      const viewerId = $.props.viewerId ?? null
      if ($.model.inputQueue.length === 0 || viewerId === null || viewerId === '') {
        return $.evolve({ inputSending: false })
      }
      const batch = $.model.inputQueue.slice(0, 64)
      const nextSeq = Math.max($.model.inputBatchSeq, batchSeq) + 1
      return $.evolve({
        inputQueue: $.model.inputQueue.slice(batch.length),
        inputSending: true,
        inputBatchSeq: nextSeq,
      }).run(SendLiveInput.make({ viewerId, batchSeq: nextSeq, events: batch }))
    },
    InputFailed: ($, { message }) => $.evolve({ inputSending: false, inputQueue: [], workspaceError: message }),
    RequestedScreenshot: $ => {
      if ($.model.screenshotPending || !streamingOf($.props) || !visibleOf($.props)) {
        return $.model
      }
      return $.evolve({ screenshotPending: true, workspaceError: null }).run(
        CaptureScreenshot.make({
          threadId: $.props.threadId,
          deviceId: asDeviceId($.props.deviceId),
          deviceName: $.props.deviceName,
        }),
      )
    },
    CapturedScreenshot: ($, { bytes, fileName }) =>
      $.evolve({
        screenshotPending: false,
        screenshot: { bytes, fileName },
        screenshotSeq: $.model.screenshotSeq + 1,
      }),
    FailedScreenshot: ($, { message }) => $.evolve({ screenshotPending: false, workspaceError: message }),
    ToggledMenu: ($, { menu }) => $.evolve({ openMenu: $.model.openMenu === menu ? 'none' : menu }),
    ClosedMenu: $ => $.evolve({ openMenu: 'none' }),
    PickedRotateOption: ($, { value }) => {
      if (!canAct($.model, $.props)) {
        return $.model
      }
      return $.evolve({ pendingAction: 'setOrientation', actionError: null, foldError: null, openMenu: 'none' }).run(
        actionFor($.props.threadId, asDeviceId($.props.deviceId), { _tag: 'setOrientation', value }),
      )
    },
    PickedTextSize: ($, { value }) => {
      if (!canAct($.model, $.props)) {
        return $.model
      }
      return $.evolve({ pendingAction: 'setTextSize', actionError: null, foldError: null, openMenu: 'none' }).run(
        actionFor($.props.threadId, asDeviceId($.props.deviceId), { _tag: 'setTextSize', value }),
      )
    },
    ClickedFloat: $ => {
      $.props.onFloat?.()
      return $.evolve({ openMenu: 'none' })
    },
    ClickedClosePanel: $ => {
      $.props.onClosePanel?.()
      return $.evolve({ openMenu: 'none' })
    },
    RequestedPowerOff: $ => {
      if ($.model.powerOffPending || !visibleOf($.props)) {
        return $.model
      }
      return $.evolve({ powerOffPending: true, workspaceError: null, openMenu: 'none' }).run(
        PowerOffDevice.make({
          threadId: $.props.threadId,
          deviceId: asDeviceId($.props.deviceId),
        }),
      )
    },
    PoweredOff: $ => {
      $.props.onClosePanel?.()
      return $.evolve({ powerOffPending: false, workspaceError: null })
    },
    FailedPowerOff: ($, { message }) => $.evolve({ powerOffPending: false, workspaceError: message }),
    OverlayToggledNoop: $ => $.model,
    SelectedViewMode: ($, { mode }) => {
      const availability = {
        streaming: streamingOf($.props),
        hasH264: $.props.streamH264 !== false,
        webglAvailable: $.props.webglAvailable !== false && !$.model.webglLost,
        accessibilityOverlay: $.model.overlayOn,
      }
      if (mode === '3d' && !threeDEnabled(availability)) {
        return $.model
      }
      if (mode === 'flat' && !flatEnabled(availability)) {
        return $.model
      }
      return $.evolve({ viewMode: mode, openMenu: 'none' })
    },
    Restored3DView: $ => {
      const nextSeq = $.model.restoreSeq + 1
      const orientation = $.model.detail?.orientation ?? null
      if ($.props.platform === 'android' && orientation !== null && orientation !== 'portrait' && canAct($.model, $.props)) {
        return $.evolve({ restoreSeq: nextSeq, pendingAction: 'setOrientation', actionError: null, foldError: null }).run(
          actionFor($.props.threadId, asDeviceId($.props.deviceId), { _tag: 'setOrientation', value: 'portrait' }),
        )
      }
      if ($.props.platform === 'ios' && orientation !== null) {
        const count = rotationsToPortrait(orientation)
        if (count > 0) {
          if ($.props.control !== undefined) {
            const control = $.props.control
            if (control !== null) {
              for (let index = 0; index < count; index += 1) {
                control.rotate()
              }
            }
            return $.evolve({ restoreSeq: nextSeq })
          }
          if ($.props.onSendInput !== undefined) {
            for (let index = 0; index < count; index += 1) {
              $.props.onSendInput({ _tag: 'rotate' })
            }
            return $.evolve({ restoreSeq: nextSeq })
          }
          const viewerId = $.props.viewerId ?? null
          if (viewerId !== null && viewerId !== '') {
            const events = Array.from({ length: count }, () => ({ _tag: 'rotate' as const }))
            const queue = [...$.model.inputQueue, ...events]
            if ($.model.inputSending) {
              return $.evolve({ restoreSeq: nextSeq, inputQueue: queue })
            }
            const batch = queue.slice(0, 64)
            const batchSeq = $.model.inputBatchSeq + 1
            return $.evolve({ restoreSeq: nextSeq, inputQueue: queue.slice(batch.length), inputSending: true, inputBatchSeq: batchSeq }).run(
              SendLiveInput.make({ viewerId, batchSeq, events: batch }),
            )
          }
        }
      }
      return $.evolve({ restoreSeq: nextSeq })
    },
    ThreeDContextLost: $ => $.evolve({ webglLost: true, viewMode: 'flat' }),
    ThreeDHinge: ($, { shape }) => {
      if (!isDuoDevice($.props.deviceName) || !canAct($.model, $.props)) {
        return $.model
      }
      const action = { _tag: 'setDuoFoldShape', shape } as const
      return $.evolve({ pendingAction: action._tag, actionError: null, foldError: null, openMenu: 'none' }).run(
        actionFor($.props.threadId, asDeviceId($.props.deviceId), action),
      )
    },
    ThreeDPoint: ($, { action, x, y }) => {
      const event = { _tag: 'pointer', action, x, y } as const
      if ($.props.control === null) {
        return $.model
      }
      if ($.props.control !== undefined) {
        $.props.control.sendTouch([event])
        return $.model
      }
      if ($.props.onSendInput !== undefined) {
        $.props.onSendInput(event)
        return $.model
      }
      if (!inputConnectedOf($.props) || !visibleOf($.props)) {
        return $.model
      }
      const viewerId = $.props.viewerId ?? null
      if (viewerId === null || viewerId === '') {
        return $.model
      }
      const queue = [...$.model.inputQueue, event]
      if ($.model.inputSending) {
        return $.evolve({ inputQueue: queue })
      }
      const batch = queue.slice(0, 64)
      const batchSeq = $.model.inputBatchSeq + 1
      return $.evolve({ inputQueue: queue.slice(batch.length), inputSending: true, inputBatchSeq: batchSeq }).run(
        SendLiveInput.make({ viewerId, batchSeq, events: batch }),
      )
    },
  },
  view: (h, model) => {
    const props = h.props
    const detail = model.detail
    const orientation = props.pictureSource?.orientation ?? props.pictureRef?.current?.orientation ?? detail?.orientation ?? null
    const availability = {
      streaming: streamingOf(props),
      hasH264: props.streamH264 !== false,
      webglAvailable: props.webglAvailable !== false && !model.webglLost,
      accessibilityOverlay: model.overlayOn,
    }
    const show3d = model.viewMode === '3d' && threeDEnabled(availability)
    const duo = isDuoDevice(props.deviceName)
    const threeDLabel = duo
      ? 'Interactive 3D iPhone Duo. Drag the screen to interact. Drag outside it or swipe with two fingers to turn. Pinch over the device to open or close its hinge.'
      : 'Interactive 3D device. Drag the screen to interact. Drag outside it or swipe with two fingers to turn.'
    const pictureRef = props.pictureRef ?? null
    return h.div
      .class(styles.workspace)
      .attr('data-device-workspace', '')
      .attr('data-device-id', props.deviceId)
      .attr('data-platform', props.platform)
      .children(
        model.workspaceError !== null && h.div.class(styles.errorStrip).attr('role', 'alert').children(model.workspaceError),
        h.div.class(styles.main).children(
          h.div.class(styles.screenHost).children(
            show3d
              ? h.div.class(styles.threeDStage).children(
                  h.canvas
                    .attr('role', 'application')
                    .attr('aria-label', threeDLabel)
                    .attr('tabindex', '0')
                    .class(styles.threeDCanvas)
                    .onMount(
                      ThreeDCanvasMount({
                        deviceName: props.deviceName,
                        platform: props.platform,
                        orientation: orientation ?? 'portrait',
                        restoreSeq: model.restoreSeq,
                        pictureSource: props.pictureSource ?? null,
                        pictureRef,
                        control: props.control ?? null,
                      }).pipe(
                        Mount.map(event =>
                          event._tag === 'ContextLost'
                            ? DeviceWorkspaceMessage.ThreeDContextLost()
                            : event._tag === 'Hinge'
                              ? DeviceWorkspaceMessage.ThreeDHinge({ shape: event.shape })
                              : DeviceWorkspaceMessage.ThreeDPoint({ action: event.action, x: event.x, y: event.y }),
                        ),
                      ),
                    ),
                  h.div.class(styles.threeDShadow).attr('aria-hidden', 'true'),
                )
              : DeviceScreenStandIn(h, {
                  deviceName: props.deviceName,
                  platform: props.platform,
                  orientation,
                  overlay: AccessibilityOverlayView(h, model.accessibility),
                }),
            DeviceRailView(h, { model, props, detail }),
            DeviceFoldControlsView(h, { model, props, detail }),
          ),
        ),
        model.toolsOpen && DeviceToolsPanelView(h, { model, props, detail }),
        model.screenshot !== null &&
          h.span
            .key(String(model.screenshotSeq))
            .class(styles.srOnly)
            .attr('aria-hidden', 'true')
            .onMount(SaveScreenshot({ bytes: model.screenshot.bytes, fileName: model.screenshot.fileName })),
      )
  },
})

export const DeviceWorkspace = DeviceWorkspaceNoDeps.pipe(
  Component.provide([ReadDeviceDetail.layer, RunAction.layer, SendLiveInput.layer, CaptureScreenshot.layer, PowerOffDevice.layer], { local: true }),
)
