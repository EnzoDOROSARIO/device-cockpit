import { Command, Component, UiSchema } from '@effect/ui'
import { Html } from '@effect/ui/html'
import { IslandEvents } from '@notrecode/web-plugin'
import type { IslandModule } from '@notrecode/web-plugin'
import { KernelClient } from '@notrecode/web-plugin/client'
import { explainError } from '@notrecode/web-plugin/errors'
import { PanelParts } from '@notrecode/web-plugin/panel'
import { Effect, Schema } from 'effect'
import { deviceCockpitOpen } from '../../contracts/operations/sessions.ts'
import { deviceCockpitSettingsSave } from '../../contracts/operations/settings.ts'
import { deviceCockpitPluginId } from '../../domain/device-cockpit-identity.ts'
import { DevicePlatform, asDeviceId } from '../../domain/device-values.ts'
import { css } from '../design/css.ts'
import type { LiveScreenInputControl } from './live-screen-runtime.ts'
import { LiveScreen } from './live-screen.ts'

let capturedInput: LiveScreenInputControl | null = null

const styles = {
  page: css.class({
    boxSizing: 'border-box',
    display: 'flex',
    flexDirection: 'column',
    width: '100%',
    height: '100%',
    maxHeight: '100%',
    minHeight: 0,
    backgroundColor: 'bg',
    color: 'fg',
  }),
  screen: css.class({ position: 'relative', flex: '1 1 0%', minHeight: 0, display: 'flex' }),
  toolbar: css.class({
    display: 'flex',
    flexWrap: 'wrap',
    gap: 1,
    paddingBlock: 1,
    paddingInline: 1.5,
    borderTopWidth: '1px',
    borderTopStyle: 'solid',
    borderTopColor: 'border',
    backgroundColor: 'bg-sidebar',
  }),
  toolbarButton: css.class({
    paddingBlock: 0.5,
    paddingInline: 1.5,
    borderWidth: '1px',
    borderStyle: 'solid',
    borderColor: 'border-strong',
    borderRadius: 'md',
    backgroundColor: 'bg',
    color: 'fg',
    fontSize: 'sm',
    cursor: 'pointer',
    _hover: { backgroundColor: 'bg-hover' },
    _focusVisible: { outlineStyle: 'solid', outlineWidth: '2px', outlineColor: 'focus', outlineOffset: '2px' },
  }),
  error: css.class({ margin: 0, padding: 2, color: 'danger', fontSize: 'sm' }),
}

export const LivePreviewMessage = UiSchema.TaggedEnum({
  CompletedOpen: { threadId: Schema.String, deviceId: Schema.String, platform: DevicePlatform },
  FailedOpen: { message: Schema.String },
  ClickedControl: { action: Schema.Literals(['rotate', 'home', 'back', 'recents']) },
  CompletedControl: {},
})
export type LivePreviewMessage = typeof LivePreviewMessage.Type

export class OpenPreviewDevice extends Command.Service<OpenPreviewDevice>()(`${deviceCockpitPluginId}/OpenPreviewDevice`, {
  args: {},
  success: LivePreviewMessage,
}) {
  static readonly layer = this.toLayer(
    Effect.gen(function* () {
      const client = yield* KernelClient
      return () =>
        Effect.gen(function* () {
          yield* client.invoke(deviceCockpitSettingsSave, { useDevices: true })
          const session = yield* client.invoke(deviceCockpitOpen, {
            threadId: 'live-preview-thread',
            deviceId: asDeviceId('fake-ios-phone'),
            platform: 'ios',
          })
          return LivePreviewMessage.CompletedOpen({ threadId: session.threadId, deviceId: session.deviceId, platform: session.platform })
        }).pipe(
          Effect.match({
            onSuccess: message => message,
            onFailure: failure => LivePreviewMessage.FailedOpen({ message: explainError(failure).text }),
          }),
          Effect.provideService(KernelClient, client),
        )
    }),
  )
}

export class PreviewControl extends Command.Service<PreviewControl>()(`${deviceCockpitPluginId}/PreviewControl`, {
  args: { action: Schema.Literals(['rotate', 'home', 'back', 'recents']) },
  success: LivePreviewMessage,
}) {
  static readonly layer = this.toLayer(
    Effect.succeed(({ action }) => {
      if (action === 'rotate') {
        capturedInput?.rotate()
      } else {
        capturedInput?.sendButton(action)
      }
      return Effect.succeed(LivePreviewMessage.CompletedControl())
    }),
  )
}

export const LivePreviewModel = Schema.Struct({
  ready: Schema.Boolean,
  failed: Schema.NullOr(Schema.String),
  threadId: Schema.String,
  deviceId: Schema.String,
  platform: DevicePlatform,
})
export type LivePreviewModel = typeof LivePreviewModel.Type

const LivePreviewDef = Html.component({
  name: 'DeviceLivePreview',
  model: LivePreviewModel,
  message: LivePreviewMessage,
  events: IslandEvents,
})

const LivePreviewNoDeps = LivePreviewDef.make({
  init: $ =>
    $.set({
      ready: false,
      failed: null,
      threadId: 'live-preview-thread',
      deviceId: 'fake-ios-phone',
      platform: 'ios' as const,
    }).run(OpenPreviewDevice.make({})),
  subscriptions: () => [],
  update: {
    CompletedOpen: ($, { threadId, deviceId, platform }) => $.evolve({ ready: true, failed: null, threadId, deviceId, platform }),
    FailedOpen: ($, { message }) => $.evolve({ ready: false, failed: message }),
    ClickedControl: ($, { action }) => $.run(PreviewControl.make({ action })),
    CompletedControl: $ => $.model,
  },
  view: (h, model) =>
    h.main
      .class(styles.page)
      .attr('data-live-preview', '')
      .children(
        h.div.class(styles.screen).children(
          model.ready
            ? LiveScreen(h, {
                key: 'live-screen',
                props: {
                  threadId: model.threadId,
                  deviceId: model.deviceId,
                  platform: model.platform,
                  deviceName: 'Fake iPhone 17',
                  deviceDescription: 'localhost · Fake iOS 1.0',
                  reserveRail: false,
                  onInputControl: control => {
                    capturedInput = control
                  },
                },
              })
            : model.failed !== null
              ? h.p.class(styles.error).children(model.failed)
              : PanelParts.loading(h, { label: 'Opening the live device' }),
        ),
        h.div.class(styles.toolbar).children(
          h.button
            .class(styles.toolbarButton)
            .attr('type', 'button')
            .attr('data-preview-control', 'rotate')
            .on('click', LivePreviewMessage.ClickedControl({ action: 'rotate' }))
            .children('Rotate'),
          h.button
            .class(styles.toolbarButton)
            .attr('type', 'button')
            .attr('data-preview-control', 'home')
            .on('click', LivePreviewMessage.ClickedControl({ action: 'home' }))
            .children('Home'),
        ),
      ),
})

export const LivePreview = LivePreviewNoDeps.pipe(Component.provide([OpenPreviewDevice.layer, PreviewControl.layer], { local: true }))

export default { component: LivePreview, events: IslandEvents } satisfies IslandModule
