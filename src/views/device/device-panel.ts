import { Command, Component } from '@effect/ui'
import { Html } from '@effect/ui/html'
import { IslandEvents, IslandParams } from '@notrecode/web-plugin'
import type { IslandModule } from '@notrecode/web-plugin'
import { KernelClient } from '@notrecode/web-plugin/client'
import { PanelParts } from '@notrecode/web-plugin/panel'
import { Effect, Schema } from 'effect'
import { DEVICE_PANEL_TITLE } from '../../contracts/device-cockpit-panels.ts'
import { deviceCockpitPluginId } from '../../domain/device-cockpit-identity.ts'
import { DeviceServiceStatus } from '../../domain/device-service.ts'
import { css } from '../design/css.ts'
import { DeviceStatusUnreadable, readDeviceStatus } from '../queries/device-status.ts'
import { answeredWith, failedWith, notAskedAnswer, readingAnswer, RemoteAnswer } from '../queries/remote-answer.ts'
import { DevicePanelMessage } from './device-panel-message.ts'
import { DevicePanelContent } from './device-panel-view.ts'

const styles = {
  page: css.class({
    boxSizing: 'border-box',
    display: 'flex',
    flexDirection: 'column',
    gap: 2.5,
    width: '100%',
    minWidth: 0,
    paddingTop: 2,
    paddingBottom: 3,
    paddingInline: 3,
    color: 'fg',
    paneNarrow: { paddingTop: 1, paddingBottom: 2, paddingInline: 1.5, gap: 2 },
    phone: { paddingTop: 1, paddingBottom: 2, paddingInline: 1.5, gap: 2 },
  }),
}

export class ReadDevicePanelParams extends Command.Service<ReadDevicePanelParams>()(`${deviceCockpitPluginId}/ReadDevicePanelParams`, {
  args: {},
  success: DevicePanelMessage,
}) {
  static readonly layer = this.toLayer(
    Effect.gen(function* () {
      const params = yield* IslandParams
      return () => Effect.succeed(DevicePanelMessage.CompletedReadPanelParams({ params }))
    }),
  )
}

export class ReadDeviceStatus extends Command.Service<ReadDeviceStatus>()(`${deviceCockpitPluginId}/ReadDeviceStatus`, {
  args: {},
  success: DevicePanelMessage,
  mode: 'switch',
}) {
  static readonly layer = this.toLayer(
    Effect.gen(function* () {
      const client = yield* KernelClient
      return () =>
        readDeviceStatus().pipe(
          Effect.match({
            onSuccess: status => DevicePanelMessage.SucceededReadDeviceStatus({ status }),
            onFailure: failure => DevicePanelMessage.FailedReadDeviceStatus({ failure }),
          }),
          Effect.provideService(KernelClient, client),
        )
    }),
  )
}

const threadIdOf = (params: Readonly<Record<string, string>>): string | null => {
  const value = params['threadId']
  return value === undefined || value === '' ? null : value
}

export const DevicePanelModel = Schema.Struct({
  restored: Schema.Boolean,
  threadId: Schema.NullOr(Schema.String),
  status: RemoteAnswer(DeviceServiceStatus, DeviceStatusUnreadable),
})
export type DevicePanelModel = typeof DevicePanelModel.Type

const DevicePanelDef = Html.component({
  name: 'DevicePanel',
  model: DevicePanelModel,
  message: DevicePanelMessage,
  events: IslandEvents,
})

const readParamsCompleted = DevicePanelDef.update('CompletedReadPanelParams', ($, { params }) => {
  const threadId = threadIdOf(params)
  const restored = $.evolve({ restored: true, threadId })
  return threadId === null ? restored : restored.evolve({ status: readingAnswer }).run(ReadDeviceStatus.make())
})

export const DevicePanelNoDeps = DevicePanelDef.make({
  init: $ =>
    $.set({
      restored: false,
      threadId: null,
      status: notAskedAnswer,
    }).run(ReadDevicePanelParams.make()),
  subscriptions: () => [],
  update: {
    CompletedReadPanelParams: readParamsCompleted,
    SucceededReadDeviceStatus: ($, { status }) => $.evolve({ status: answeredWith(status) }),
    FailedReadDeviceStatus: ($, { failure }) => $.evolve({ status: answer => failedWith(answer, failure) }),
    ClickedRetry: $ => $.evolve({ status: readingAnswer }).run(ReadDeviceStatus.make()),
  },
  view: (h, model) =>
    h.main
      .class(styles.page)
      .attr('data-device-cockpit', 'device')
      .children(
        PanelParts.header(h, { title: DEVICE_PANEL_TITLE, subtitle: 'Devices beside this thread' }),
        DevicePanelContent(h, { restored: model.restored, threadId: model.threadId, status: model.status }),
      ),
})

export const DevicePanel = DevicePanelNoDeps.pipe(Component.provide([ReadDevicePanelParams.layer, ReadDeviceStatus.layer], { local: true }))

export default { component: DevicePanel, events: IslandEvents } satisfies IslandModule
