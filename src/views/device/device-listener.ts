import { Command, Component, Subscription, UiSchema } from '@effect/ui'
import { Html } from '@effect/ui/html'
import { IslandEvents, IslandParams } from '@notrecode/web-plugin'
import type { IslandModule } from '@notrecode/web-plugin'
import { KernelClient } from '@notrecode/web-plugin/client'
import { Effect, Schema, Stream } from 'effect'
import { buildDevicePanelParams, DEVICE_PANEL_KIND } from '../../contracts/device-cockpit-panels.ts'
import { deviceCockpitPluginId } from '../../domain/device-cockpit-identity.ts'
import type { DeviceSession } from '../../domain/device-state.ts'
import { DeviceCockpitState as DeviceCockpitStateSchema, DeviceSession as DeviceSessionSchema } from '../../domain/device-state.ts'
import { readDeviceSettings, deviceStateChanges } from '../queries/device-cockpit.ts'

export const DeviceListenerMessage = UiSchema.TaggedEnum({
  Configured: { threadId: Schema.String },
  ReceivedState: { state: DeviceCockpitStateSchema },
  ListenerSettingsRead: { sessions: Schema.Array(DeviceSessionSchema), autoShowFloating: Schema.Boolean },
  ListenerSettingsFailed: {},
})
export type DeviceListenerMessage = typeof DeviceListenerMessage.Type

export const DeviceListenerModel = Schema.Struct({
  threadId: Schema.String,
  baseline: Schema.Boolean,
  knownSessions: Schema.Array(Schema.String),
})
export type DeviceListenerModel = typeof DeviceListenerModel.Type

const sessionKey = (session: DeviceSession): string => `${session.platform}:${session.deviceId}:${session.openedAs ?? ''}`

export class ConfigureListener extends Command.Service<ConfigureListener>()(`${deviceCockpitPluginId}/ConfigureListener`, {
  args: {},
  success: DeviceListenerMessage,
}) {
  static readonly layer = this.toLayer(
    Effect.gen(function* () {
      const params = yield* IslandParams
      const threadId = params['threadId'] ?? ''
      return () => Effect.succeed(DeviceListenerMessage.Configured({ threadId }))
    }),
  )
}

export class ReadListenerSettings extends Command.Service<ReadListenerSettings>()(`${deviceCockpitPluginId}/ReadListenerSettings`, {
  args: { sessions: Schema.Array(DeviceSessionSchema) },
  success: DeviceListenerMessage,
}) {
  static readonly layer = this.toLayer(
    Effect.gen(function* () {
      const client = yield* KernelClient
      return ({ sessions }) =>
        readDeviceSettings().pipe(
          Effect.provideService(KernelClient, client),
          Effect.match({
            onSuccess: settings => DeviceListenerMessage.ListenerSettingsRead({ sessions, autoShowFloating: settings.autoShowFloating }),
            onFailure: () => DeviceListenerMessage.ListenerSettingsFailed(),
          }),
        )
    }),
  )
}

const DeviceListenerDef = Html.component({
  name: 'DevicePanelListener',
  model: DeviceListenerModel,
  message: DeviceListenerMessage,
  events: IslandEvents,
})

export const DeviceListenerNoDeps = DeviceListenerDef.make({
  init: $ => $.set({ threadId: '', baseline: false, knownSessions: [] }).run(ConfigureListener.make()),
  subscriptions: ({ model }) => {
    if (model.threadId === '') {
      return []
    }
    return [
      Subscription.make(
        'device-listener-state',
        deviceStateChanges.pipe(
          Stream.map(state => DeviceListenerMessage.ReceivedState({ state })),
          Stream.catch(() => Stream.empty),
        ),
      ),
    ]
  },
  update: {
    Configured: ($, { threadId }) => $.evolve({ threadId }),
    ReceivedState: ($, { state }) => {
      const threadId = $.model.threadId
      if (threadId === '') {
        return $.evolve({})
      }
      const current = state.sessions.filter(session => session.threadId === threadId)
      const keys = current.map(sessionKey)
      if (!$.model.baseline) {
        return $.evolve({ baseline: true, knownSessions: keys })
      }
      const known = new Set($.model.knownSessions)
      const fresh = current.filter(session => !known.has(sessionKey(session)) && session.openedBy === 'agent')
      return fresh.length === 0 ? $.evolve({ knownSessions: keys }) : $.evolve({ knownSessions: keys }).run(ReadListenerSettings.make({ sessions: fresh }))
    },
    ListenerSettingsRead: ($, { sessions, autoShowFloating }) => {
      const threadId = $.model.threadId
      if (autoShowFloating || threadId === '') {
        return $.evolve({})
      }
      const events = sessions.map(session => {
        const deviceId = session.openedAs ?? session.deviceId
        const params = buildDevicePanelParams({ threadId, platform: session.platform, deviceId })
        return IslandEvents.RunCommand({
          command: 'panel.open',
          input: { kind: DEVICE_PANEL_KIND, params: { ...params }, background: true },
        })
      })
      return $.evolve({}).emit(...events)
    },
    ListenerSettingsFailed: $ => $.evolve({}),
  },
  view: h => h.span.attr('hidden', '').attr('data-device-listener', ''),
})

export const DeviceListener = DeviceListenerNoDeps.pipe(Component.provide([ConfigureListener.layer, ReadListenerSettings.layer], { local: true }))

export default { component: DeviceListener, events: IslandEvents } satisfies IslandModule
