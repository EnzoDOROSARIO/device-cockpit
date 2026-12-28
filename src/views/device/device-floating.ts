import { Command, Component, Subscription } from '@effect/ui'
import { Html } from '@effect/ui/html'
import { IslandEvents, IslandParams } from '@notrecode/web-plugin'
import type { IslandModule } from '@notrecode/web-plugin'
import { KernelClient } from '@notrecode/web-plugin/client'
import { buttonClasses } from '@notrecode/web-plugin/button-classes'
import { classes } from '@notrecode/web-plugin/design'
import { iconMasks } from '@notrecode/web-plugin/icons'
import { Duration, Effect, Schema, Stream } from 'effect'
import { buildDevicePanelParams, DEVICE_PANEL_KIND } from '../../contracts/device-cockpit-panels.ts'
import { deviceCockpitSettingsRead } from '../../contracts/operations/settings.ts'
import { deviceCockpitStateWatch } from '../../contracts/operations/state.ts'
import { deviceAutoShowKey, emptyDeviceAutoShowMemory, stepDeviceAutoShow } from '../../domain/device-auto-show.ts'
import { deviceCockpitPluginId } from '../../domain/device-cockpit-identity.ts'
import {
  clampFloatingRect,
  defaultFloatingRect,
  defaultFloatingSize,
  FLOATING_RESIZE_HANDLES,
  floatingAspect,
  floatingCornerRadius,
  floatingDragHandleInset,
  floatingPageAllowsAutoShow,
} from '../../domain/device-floating-layout.ts'
import type { DeviceSession } from '../../domain/device-state.ts'
import { DeviceSession as DeviceSessionSchema } from '../../domain/device-state.ts'
import type { FloatingRect, FloatingResizeHandle } from '../../domain/device-floating-layout.ts'
import { DevicePlatform } from '../../domain/device-values.ts'
import { css } from '../design/css.ts'
import { LiveScreen } from './live-screen.ts'
import { DeviceFloatingBehavior } from './device-floating-behavior.ts'
import { DeviceFloatingMessage, FloatingBoundsSchema, FloatingRectSchema } from './device-floating-message.ts'
import { readDeviceFloatingStore, writeDeviceFloatingStore } from './device-floating-store.ts'

const RECONNECT_DELAY_MS = 3000

const styles = {
  root: css.class({
    position: 'fixed',
    zIndex: 30,
    boxSizing: 'border-box',
    color: 'fg',
    outlineStyle: 'none',
  }),
  surface: css.class({
    position: 'absolute',
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    zIndex: 47,
    overflow: 'hidden',
    backgroundColor: 'bg-muted',
    boxShadow: '0 24px 48px rgb(0 0 0 / 0.35)',
  }),
  ring: css.class({
    position: 'absolute',
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    zIndex: 48,
    borderWidth: '1px',
    borderStyle: 'solid',
    borderColor: 'border',
    pointerEvents: 'none',
  }),
  handleGroup: css.class({
    position: 'absolute',
    zIndex: 49,
    width: '12px',
    height: '12px',
  }),
  dragHandle: css.class({
    position: 'absolute',
    top: 0,
    right: 0,
    zIndex: 2,
    width: '12px',
    height: '12px',
    cursor: 'grab',
    touchAction: 'none',
    backgroundColor: 'transparent',
    touch: { width: '32px', height: '32px', marginTop: -1.25, marginRight: -1.25 },
  }),
  pill: css.class({
    position: 'absolute',
    top: 0,
    right: 0,
    display: 'flex',
    alignItems: 'center',
    gap: 0.25,
    height: '32px',
    padding: 0.25,
    borderWidth: '1px',
    borderStyle: 'solid',
    borderColor: 'border',
    borderRadius: 'lg',
    backgroundColor: 'bg-raised',
    boxShadow: '0 4px 12px rgb(0 0 0 / 0.16)',
    backdropFilter: 'blur(8px)',
    whiteSpace: 'nowrap',
    transitionProperty: 'opacity',
    transitionDuration: 'fast',
    touch: { marginTop: -1.25, marginRight: -1.25 },
  }),
  pillHidden: css.class({ opacity: 0, pointerEvents: 'none' }),
  pillOpen: css.class({ opacity: 1, pointerEvents: 'auto' }),
  pillButton: css.class({
    display: 'inline-flex',
    alignItems: 'center',
    justifyContent: 'center',
    width: '28px',
    height: '28px',
    padding: 0,
    color: 'fg-muted',
  }),
  panelIcon: css.class({
    display: 'inline-flex',
    flex: 'none',
    width: '16px',
    height: '16px',
    backgroundColor: 'currentColor',
    maskRepeat: 'no-repeat',
    maskPosition: 'center',
    maskSize: 'contain',
    maskImage:
      "url(\"data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24' fill='none' stroke='black' stroke-width='1.75' stroke-linecap='round' stroke-linejoin='round'%3E%3Crect width='18' height='18' x='3' y='3' rx='2'/%3E%3Cpath d='M15 3v18'/%3E%3C/svg%3E\")",
  }),
  resizeBase: css.class({ position: 'absolute', zIndex: 49, touchAction: 'none' }),
  resizeN: css.class({ top: '-4px', left: 0, right: 0, height: '8px', cursor: 'ns-resize' }),
  resizeS: css.class({ bottom: '-4px', left: 0, right: 0, height: '8px', cursor: 'ns-resize' }),
  resizeE: css.class({ top: 0, right: '-4px', bottom: 0, width: '8px', cursor: 'ew-resize' }),
  resizeW: css.class({ top: 0, left: '-4px', bottom: 0, width: '8px', cursor: 'ew-resize' }),
  resizeNe: css.class({ top: '-8px', right: '-8px', width: '16px', height: '16px', cursor: 'nesw-resize' }),
  resizeNw: css.class({ top: '-8px', left: '-8px', width: '16px', height: '16px', cursor: 'nwse-resize' }),
  resizeSe: css.class({ right: '-8px', bottom: '-8px', width: '16px', height: '16px', cursor: 'nwse-resize' }),
  resizeSw: css.class({ left: '-8px', bottom: '-8px', width: '16px', height: '16px', cursor: 'nesw-resize' }),
}

const resizeClassOf: Readonly<Record<FloatingResizeHandle, string>> = {
  n: styles.resizeN,
  s: styles.resizeS,
  e: styles.resizeE,
  w: styles.resizeW,
  ne: styles.resizeNe,
  nw: styles.resizeNw,
  se: styles.resizeSe,
  sw: styles.resizeSw,
}

const FloatingMemorySchema = Schema.Struct({
  baseline: Schema.Boolean,
  known: Schema.Array(Schema.String),
  dismissed: Schema.Array(Schema.String),
})

const FloatingActiveSchema = Schema.Struct({
  key: Schema.String,
  threadId: Schema.String,
  platform: DevicePlatform,
  deviceId: Schema.String,
  openedAt: Schema.Finite,
  name: Schema.String,
  version: Schema.String,
})

const FloatingDeviceSchema = Schema.Struct({
  id: Schema.String,
  platform: DevicePlatform,
  name: Schema.String,
  version: Schema.String,
})

const nonNegativeInt = Schema.Int.check(Schema.isGreaterThanOrEqualTo(0))

export const DeviceFloatingModel = Schema.Struct({
  threadId: Schema.String,
  memory: FloatingMemorySchema,
  devices: Schema.Array(FloatingDeviceSchema),
  active: Schema.NullOr(FloatingActiveSchema),
  rect: Schema.NullOr(FloatingRectSchema),
  bounds: Schema.NullOr(FloatingBoundsSchema),
  measured: Schema.Boolean,
  pillOpen: Schema.Boolean,
  settingsRequestId: nonNegativeInt,
  pendingSettingsRequest: Schema.NullOr(nonNegativeInt),
  watchEpoch: nonNegativeInt,
  reconnecting: Schema.Boolean,
})
export type DeviceFloatingModel = typeof DeviceFloatingModel.Type

const initialModel: DeviceFloatingModel = {
  threadId: '',
  memory: emptyDeviceAutoShowMemory,
  devices: [],
  active: null,
  rect: null,
  bounds: null,
  measured: false,
  pillOpen: false,
  settingsRequestId: 0,
  pendingSettingsRequest: null,
  watchEpoch: 0,
  reconnecting: false,
}

const persist = (model: DeviceFloatingModel): void => {
  writeDeviceFloatingStore(model.threadId, {
    memory: model.memory,
    active: model.active,
    rect: model.rect,
  })
}

const pageWidthNow = (): number => {
  const value = (globalThis as { readonly innerWidth?: unknown }).innerWidth
  return typeof value === 'number' && Number.isFinite(value) ? value : 1440
}

const activeFromSession = (session: DeviceSession, model: DeviceFloatingModel) => {
  const device = model.devices.find(
    candidate =>
      candidate.platform === session.platform && (candidate.id === session.deviceId || (session.openedAs !== undefined && candidate.id === session.openedAs)),
  )
  return {
    key: deviceAutoShowKey(session),
    threadId: session.threadId,
    platform: session.platform,
    deviceId: session.openedAs ?? session.deviceId,
    openedAt: session.openedAt,
    name: device?.name ?? '',
    version: device?.version ?? '',
  }
}

const rectForActive = (active: NonNullable<DeviceFloatingModel['active']>, rect: FloatingRect | null, model: DeviceFloatingModel): FloatingRect | null => {
  const aspect = floatingAspect(active.platform)
  if (model.bounds === null) {
    if (rect === null) {
      return null
    }
    return { ...rect, height: Math.max(1, Math.round(rect.width / aspect)) }
  }
  return rect === null ? defaultFloatingRect(model.bounds, aspect) : clampFloatingRect(rect, model.bounds, aspect)
}

export class ReadFloatingParams extends Command.Service<ReadFloatingParams>()(`${deviceCockpitPluginId}/ReadFloatingParams`, {
  args: {},
  success: DeviceFloatingMessage,
}) {
  static readonly layer = this.toLayer(
    Effect.gen(function* () {
      const params = yield* IslandParams
      const threadId = params['threadId'] ?? ''
      return () => Effect.succeed(DeviceFloatingMessage.Configured({ threadId }))
    }),
  )
}

export class ReadFloatingSettings extends Command.Service<ReadFloatingSettings>()(`${deviceCockpitPluginId}/ReadFloatingSettings`, {
  args: { requestId: nonNegativeInt, sessions: Schema.Array(DeviceSessionSchema) },
  success: DeviceFloatingMessage,
}) {
  static readonly layer = this.toLayer(
    Effect.gen(function* () {
      const client = yield* KernelClient
      return ({ requestId, sessions }) =>
        client.invoke(deviceCockpitSettingsRead, {}).pipe(
          Effect.match({
            onSuccess: settings =>
              DeviceFloatingMessage.SettingsRead({
                requestId,
                sessions,
                autoShowFloating: settings.autoShowFloating,
              }),
            onFailure: () => DeviceFloatingMessage.SettingsFailed({ requestId }),
          }),
        )
    }),
  )
}

export class WaitFloatingReconnect extends Command.Service<WaitFloatingReconnect>()(`${deviceCockpitPluginId}/WaitFloatingReconnect`, {
  args: {},
  success: DeviceFloatingMessage,
}) {
  static readonly layer = this.toLayer(
    Effect.succeed(() => Effect.sleep(Duration.millis(RECONNECT_DELAY_MS)).pipe(Effect.as(DeviceFloatingMessage.ReconnectWatch()))),
  )
}

const DeviceFloatingDef = Html.component({
  name: 'DeviceFloatingPreview',
  model: DeviceFloatingModel,
  message: DeviceFloatingMessage,
  events: IslandEvents,
})

export const DeviceFloatingNoDeps = DeviceFloatingDef.make({
  init: $ => $.set(initialModel).run(ReadFloatingParams.make()),
  subscriptions: ({ model }) => {
    if (model.threadId === '') {
      return []
    }
    const name = model.watchEpoch === 0 ? 'device-floating-state' : `device-floating-state-${model.watchEpoch}`
    return [
      Subscription.make(
        name,
        Stream.unwrap(
          Effect.gen(function* () {
            const client = yield* KernelClient
            return client.stream(deviceCockpitStateWatch, {})
          }),
        ).pipe(
          Stream.map(state => DeviceFloatingMessage.ReceivedState({ state })),
          Stream.catch(() => Stream.make(DeviceFloatingMessage.StateStreamFailed())),
        ),
      ),
    ]
  },
  update: {
    Configured: ($, { threadId }) => {
      if (threadId === '') {
        return $.set({ ...initialModel })
      }
      const stored = readDeviceFloatingStore(threadId)
      return $.set({
        ...initialModel,
        threadId,
        memory: stored.memory,
        active: stored.active,
        rect: stored.rect,
      })
    },
    ReceivedState: ($, { state }) => {
      const model = $.model
      const threadId = model.threadId
      if (threadId === '') {
        return $.evolve({})
      }
      const devices = state.devices.map(device => ({
        id: String(device.id),
        platform: device.platform,
        name: device.name,
        version: device.version,
      }))
      const sessions = state.sessions.filter(session => session.threadId === threadId)
      const step = stepDeviceAutoShow(model.memory, { _tag: 'State', sessions })
      let active = model.active
      let pillOpen = model.pillOpen
      const previousActive = model.active
      if (previousActive !== null) {
        const match = sessions.find(session => deviceAutoShowKey(session) === previousActive.key)
        if (match === undefined || match.openedBy !== 'agent') {
          active = null
          pillOpen = false
        } else {
          const device = devices.find(
            candidate =>
              candidate.platform === match.platform && (candidate.id === match.deviceId || (match.openedAs !== undefined && candidate.id === match.openedAs)),
          )
          active = {
            ...previousActive,
            threadId,
            platform: match.platform,
            deviceId: match.openedAs ?? match.deviceId,
            openedAt: match.openedAt,
            name: device?.name ?? previousActive.name,
            version: device?.version ?? previousActive.version,
          }
        }
      }
      if (step.show.length === 0) {
        const next: DeviceFloatingModel = {
          ...model,
          memory: step.memory,
          devices,
          active,
          pillOpen,
        }
        persist(next)
        return $.set(next)
      }
      const requestId = model.settingsRequestId + 1
      const next: DeviceFloatingModel = {
        ...model,
        memory: step.memory,
        devices,
        active,
        pillOpen,
        settingsRequestId: requestId,
        pendingSettingsRequest: requestId,
      }
      persist(next)
      return $.set(next).run(ReadFloatingSettings.make({ requestId, sessions: step.show }))
    },
    StateStreamFailed: $ => ($.model.reconnecting ? $.evolve({}) : $.evolve({ reconnecting: true }).run(WaitFloatingReconnect.make())),
    ReconnectWatch: $ => $.evolve({ watchEpoch: $.model.watchEpoch + 1, reconnecting: false }),
    SettingsRead: ($, { requestId, sessions, autoShowFloating }) => {
      const model = $.model
      if (requestId !== model.pendingSettingsRequest) {
        return $.evolve({})
      }
      const cleared: DeviceFloatingModel = { ...model, pendingSettingsRequest: null }
      if (!autoShowFloating || sessions.length === 0 || !floatingPageAllowsAutoShow(pageWidthNow())) {
        return $.set(cleared)
      }
      const newest = [...sessions].sort((left, right) => left.openedAt - right.openedAt).at(-1)
      if (newest === undefined) {
        return $.set(cleared)
      }
      if (cleared.active?.key === deviceAutoShowKey(newest)) {
        return $.set(cleared)
      }
      const active = activeFromSession(newest, cleared)
      const next: DeviceFloatingModel = {
        ...cleared,
        active,
        rect: rectForActive(active, cleared.rect, cleared),
        pillOpen: false,
      }
      persist(next)
      return $.set(next)
    },
    SettingsFailed: ($, { requestId }) => ($.model.pendingSettingsRequest === requestId ? $.evolve({ pendingSettingsRequest: null }) : $.evolve({})),
    WindowBounds: ($, { bounds }) => {
      const model = $.model
      if (bounds.width <= 0 || bounds.height <= 0) {
        return $.evolve({})
      }
      const rect = model.active === null ? model.rect : rectForActive(model.active, model.rect, { ...model, bounds })
      const next: DeviceFloatingModel = { ...model, bounds, measured: true, rect }
      persist(next)
      return $.set(next)
    },
    Moved: ($, { left, top }) => {
      const model = $.model
      if (model.active === null || model.rect === null) {
        return $.evolve({})
      }
      const aspect = floatingAspect(model.active.platform)
      const rect = model.bounds === null ? { ...model.rect, left, top } : clampFloatingRect({ ...model.rect, left, top }, model.bounds, aspect)
      const next: DeviceFloatingModel = { ...model, rect }
      persist(next)
      return $.set(next)
    },
    Resized: ($, { rect }) => {
      const model = $.model
      if (model.active === null) {
        return $.evolve({})
      }
      const aspect = floatingAspect(model.active.platform)
      const nextRect = model.bounds === null ? rect : clampFloatingRect(rect, model.bounds, aspect)
      const next: DeviceFloatingModel = { ...model, rect: nextRect }
      persist(next)
      return $.set(next)
    },
    PillOpenChanged: ($, { open }) => $.evolve({ pillOpen: open }),
    ClickedOpenInPanel: ($, _) => {
      const model = $.model
      const active = model.active
      if (active === null || model.threadId === '') {
        return $.evolve({})
      }
      const params = buildDevicePanelParams({
        threadId: model.threadId,
        platform: active.platform,
        deviceId: active.deviceId,
      })
      const next: DeviceFloatingModel = { ...model, active: null, rect: null, pillOpen: false }
      persist(next)
      return $.set(next).emit(
        IslandEvents.OpenPanel({
          kind: DEVICE_PANEL_KIND,
          params: {
            threadId: params.threadId,
            panelKey: params.panelKey,
            platform: params.platform ?? active.platform,
            deviceId: params.deviceId ?? active.deviceId,
          },
          beside: true,
        }),
      )
    },
    ClickedClose: ($, _) => {
      const model = $.model
      const active = model.active
      if (active === null) {
        return $.evolve({})
      }
      const step = stepDeviceAutoShow(model.memory, {
        _tag: 'PersonClosed',
        session: { platform: active.platform, deviceId: active.deviceId },
      })
      const next: DeviceFloatingModel = {
        ...model,
        memory: step.memory,
        active: null,
        rect: null,
        pillOpen: false,
      }
      persist(next)
      return $.set(next)
    },
  },
  view: (h, model) => {
    const active = model.active
    if (active === null) {
      return h.span([])
    }
    const aspect = floatingAspect(active.platform)
    const rect =
      model.rect ??
      (() => {
        const size = defaultFloatingSize(aspect)
        return { left: 0, top: 0, width: Math.round(size.width), height: Math.round(size.height) }
      })()
    const radius = floatingCornerRadius(active.platform, rect.width, rect.height)
    const inset = floatingDragHandleInset(radius)
    const placed = model.measured && model.rect !== null
    const pillClass = model.pillOpen ? styles.pillOpen : styles.pillHidden
    return h.section
      .class(styles.root)
      .attr('aria-label', 'Floating device preview')
      .attr('data-floating-preview', '')
      .attr('data-floating-thread-id', model.threadId)
      .attr('data-floating-device-key', active.key)
      .attr('data-floating-platform', active.platform)
      .attr('data-placed', placed ? 'true' : 'false')
      .attr('data-pill-open', model.pillOpen ? 'true' : 'false')
      .style({
        left: `${rect.left}px`,
        top: `${rect.top}px`,
        width: `${rect.width}px`,
        height: `${rect.height}px`,
        visibility: placed ? 'visible' : 'hidden',
      })
      .onMount(
        DeviceFloatingBehavior({
          threadId: model.threadId,
          activeKey: active.key,
          aspect,
          rect: model.rect,
          pillOpen: model.pillOpen,
        }),
      )
      .children(
        h.div
          .class(styles.surface)
          .attr('data-floating-surface', '')
          .style({ borderRadius: `${radius}px` })
          .children(
            LiveScreen(h, {
              key: active.key,
              props: {
                threadId: model.threadId,
                deviceId: active.deviceId,
                platform: active.platform,
                deviceName: active.name,
                deviceDescription: active.version === '' ? '' : `localhost · ${active.version}`,
                reserveRail: false,
              },
            }),
          ),
        h.div.class(styles.ring).style({ borderRadius: `${radius}px` }),
        h.div
          .class(styles.handleGroup)
          .attr('data-floating-handle-group', '')
          .style({ top: `${inset}px`, right: `${inset}px` })
          .children(
            h.div.class(styles.dragHandle).attr('data-floating-drag', '').attr('aria-hidden', 'true'),
            h.div
              .class(classes(styles.pill, pillClass))
              .attr('data-floating-pill', '')
              .style({
                borderRadius: '8px',
                backgroundColor: 'color-mix(in srgb, var(--notre-color-bg-raised) 92%, transparent)',
              })
              .children(
                h.button
                  .attr('type', 'button')
                  .attr('aria-label', 'Open preview in right panel')
                  .attr('title', 'Open in right panel')
                  .attr('data-floating-open-panel', '')
                  .class(classes(buttonClasses.iconSm, styles.pillButton))
                  .on('click', DeviceFloatingMessage.ClickedOpenInPanel())
                  .children(h.span.attr('aria-hidden', 'true').class(styles.panelIcon)),
                h.button
                  .attr('type', 'button')
                  .attr('aria-label', 'Close floating preview')
                  .attr('title', 'Close floating preview')
                  .attr('data-floating-close', '')
                  .class(classes(buttonClasses.iconSm, styles.pillButton))
                  .on('click', DeviceFloatingMessage.ClickedClose())
                  .children(h.span.attr('aria-hidden', 'true').class(iconMasks.close)),
              ),
          ),
        FLOATING_RESIZE_HANDLES.map(handle =>
          h.div.key(handle).class(classes(styles.resizeBase, resizeClassOf[handle])).attr('data-floating-resize', handle).attr('role', 'presentation'),
        ),
      )
  },
})

export const DeviceFloating = DeviceFloatingNoDeps.pipe(
  Component.provide([ReadFloatingParams.layer, ReadFloatingSettings.layer, WaitFloatingReconnect.layer], { local: true }),
)

export default { component: DeviceFloating, events: IslandEvents } satisfies IslandModule
