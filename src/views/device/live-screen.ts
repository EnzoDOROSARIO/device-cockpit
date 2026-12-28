import { Mount, UiSchema } from '@effect/ui'
import { Html } from '@effect/ui/html'
import { KernelClient } from '@notrecode/web-plugin/client'
import { Effect, Queue, Schema, Stream } from 'effect'
import { DevicePlatform } from '../../domain/device-values.ts'
import {
  LIVE_CONNECTING_TEXT,
  LIVE_PROGRESS_LABEL,
  LIVE_RECONNECT_LABEL,
  LIVE_STREAM_FAILED_TEXT,
  liveScreenAccessibleName,
} from '../../domain/device-live-copy.ts'
import { css } from '../design/css.ts'
import { browserScheduler, createBrowserDecoderFactory, createLiveScreenRpc, makeDomSurface } from './live-screen-browser.ts'
import type { LivePictureSource, LiveScreenInputControl } from './live-screen-runtime.ts'
import { createLiveScreenRuntime } from './live-screen-runtime.ts'
import type { LiveScreenState } from './live-screen-state.ts'
export type { LivePictureSource, LiveScreenInputControl } from './live-screen-runtime.ts'
export type { LiveScreenState } from './live-screen-state.ts'
import { initialLiveScreenState, LiveScreenState as LiveScreenStateSchema } from './live-screen-state.ts'

const styles = {
  host: css.class({
    position: 'relative',
    boxSizing: 'border-box',
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    width: '100%',
    height: '100%',
    flex: '1 1 0%',
    minWidth: 0,
    minHeight: 0,
    overflow: 'hidden',
    backgroundColor: 'bg',
    color: 'fg',
    borderRadius: 'inherit',
  }),
  hostRail: css.class({ paddingRight: 14 }),
  frame: css.class({ position: 'relative', flexShrink: 0, overflow: 'hidden', backgroundColor: 'bg-inverse' }),
  canvas: css.class({
    position: 'absolute',
    left: 0,
    top: 0,
    display: 'block',
    transformOrigin: 'center center',
    touchAction: 'none',
    userSelect: 'none',
    outlineStyle: 'none',
    backgroundColor: 'bg-inverse',
    _focusVisible: { outlineStyle: 'solid', outlineWidth: '2px', outlineColor: 'focus', outlineOffset: '-2px' },
  }),
  canvasHidden: css.class({ opacity: 0, visibility: 'hidden' }),
  overlay: css.class({
    position: 'absolute',
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    display: 'flex',
    flexDirection: 'column',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 1.5,
    padding: 2,
    textAlign: 'center',
    backgroundColor: 'bg',
  }),
  loadingName: css.class({ margin: 0, color: 'fg', fontSize: 'md', fontWeight: 'semibold' }),
  loadingDescription: css.class({ margin: 0, color: 'fg-muted', fontSize: 'sm' }),
  loadingText: css.class({ margin: 0, color: 'fg-muted', fontSize: 'sm' }),
  spinner: css.class({
    width: '16px',
    height: '16px',
    borderWidth: '2px',
    borderStyle: 'solid',
    borderColor: 'border',
    borderTopColor: 'accent',
    borderRadius: 'round',
  }),
  progress: css.class({ display: 'flex', gap: 0.5, width: '48px' }),
  progressSegment: css.class({ height: '4px', flex: '1 1 0%', borderRadius: 'full', backgroundColor: 'border' }),
  progressActive: css.class({ backgroundColor: 'accent' }),
  errorText: css.class({ margin: 0, color: 'danger', fontSize: 'md' }),
  reconnectButton: css.class({
    display: 'inline-flex',
    alignItems: 'center',
    justifyContent: 'center',
    paddingBlock: 1,
    paddingInline: 2,
    borderWidth: '1px',
    borderStyle: 'solid',
    borderColor: 'border-strong',
    borderRadius: 'md',
    backgroundColor: 'bg',
    color: 'fg',
    fontSize: 'sm',
    fontWeight: 'medium',
    cursor: 'pointer',
    _hover: { backgroundColor: 'bg-hover' },
    _focusVisible: { outlineStyle: 'solid', outlineWidth: '2px', outlineColor: 'focus', outlineOffset: '2px' },
  }),
  pillLayer: css.class({
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: '8px',
    display: 'flex',
    flexDirection: 'column',
    alignItems: 'center',
    gap: 0.5,
    pointerEvents: 'none',
  }),
  pill: css.class({
    paddingBlock: 0.5,
    paddingInline: 1,
    borderWidth: '1px',
    borderStyle: 'solid',
    borderColor: 'border',
    borderRadius: 'md',
    backgroundColor: 'bg-raised',
    color: 'fg-muted',
    fontSize: '2xs',
    lineHeight: 'none',
  }),
}

const pointerOf = (event: PointerEvent) => ({
  pointerId: event.pointerId,
  clientX: event.clientX,
  clientY: event.clientY,
})

const newListenerController = (): AbortController => new AbortController()

const nonNegativeInteger = Schema.Int.check(Schema.isGreaterThanOrEqualTo(0))

const pictureSourceCallback = Schema.declare<((source: LivePictureSource | null) => void) | null | undefined>(
  (value): value is ((source: LivePictureSource | null) => void) | null | undefined => value === null || value === undefined || typeof value === 'function',
)

const inputControlCallback = Schema.declare<((control: LiveScreenInputControl | null) => void) | null | undefined>(
  (value): value is ((control: LiveScreenInputControl | null) => void) | null | undefined =>
    value === null || value === undefined || typeof value === 'function',
)

export const LiveScreenPropsSchema = Schema.Struct({
  threadId: Schema.NonEmptyString,
  deviceId: Schema.NonEmptyString,
  platform: DevicePlatform,
  deviceName: Schema.optionalKey(Schema.String),
  deviceDescription: Schema.optionalKey(Schema.String),
  reserveRail: Schema.optionalKey(Schema.Boolean),
  onPictureSource: Schema.optionalKey(pictureSourceCallback),
  onInputControl: Schema.optionalKey(inputControlCallback),
})
export type LiveScreenProps = typeof LiveScreenPropsSchema.Type

export const LiveScreenMount = Mount.makeStream(
  'DeviceLiveScreen',
  {
    args: {
      threadId: Schema.String,
      deviceId: Schema.String,
      platform: DevicePlatform,
      generation: nonNegativeInteger,
      onPictureSource: pictureSourceCallback,
      onInputControl: inputControlCallback,
    },
  },
  (canvas: HTMLCanvasElement, initialArgs, changes) =>
    Stream.callback<LiveScreenState, never, KernelClient>(queue =>
      Effect.gen(function* () {
        const client = yield* KernelClient
        const frame = canvas.parentElement ?? canvas
        const host = frame.parentElement ?? frame
        const doc = canvas.ownerDocument
        const view = doc.defaultView

        const runtime = createLiveScreenRuntime({
          threadId: initialArgs.threadId,
          deviceId: initialArgs.deviceId,
          platform: initialArgs.platform,
          canvas,
          surface: makeDomSurface(canvas, frame),
          rpc: createLiveScreenRpc(client),
          decoder: createBrowserDecoderFactory(),
          scheduler: browserScheduler,
          onState: state => {
            Queue.offerUnsafe(queue, state)
          },
          onPictureSource: initialArgs.onPictureSource ?? null,
          onInputControl: initialArgs.onInputControl ?? null,
        })

        const listeners = newListenerController()
        const signal = listeners.signal
        const observers: Array<{ disconnect: () => void }> = []

        canvas.addEventListener(
          'pointerdown',
          event => {
            if (event.isPrimary === false) {
              return
            }
            if (
              runtime.pointerDown({
                pointerId: event.pointerId,
                button: event.button,
                clientX: event.clientX,
                clientY: event.clientY,
                pointerType: event.pointerType,
              })
            ) {
              event.preventDefault()
            }
          },
          { signal },
        )
        canvas.addEventListener(
          'pointermove',
          event => {
            if (runtime.pointerMove(pointerOf(event))) {
              event.preventDefault()
            }
          },
          { signal },
        )
        canvas.addEventListener(
          'pointerup',
          event => {
            if (runtime.pointerUp(pointerOf(event))) {
              event.preventDefault()
            }
          },
          { signal },
        )
        canvas.addEventListener(
          'pointercancel',
          event => {
            runtime.pointerCancel({ pointerId: event.pointerId })
          },
          { signal },
        )
        canvas.addEventListener(
          'lostpointercapture',
          event => {
            runtime.lostPointerCapture({ pointerId: event.pointerId })
          },
          { signal },
        )
        canvas.addEventListener(
          'keydown',
          event => {
            if (event.target !== canvas) {
              return
            }
            const decision = runtime.keyDown({
              code: event.code,
              key: event.key,
              meta: event.metaKey,
              ctrl: event.ctrlKey,
              alt: event.altKey,
              shift: event.shiftKey,
              repeat: event.repeat,
            })
            event.stopPropagation()
            if (decision.preventDefault) {
              event.preventDefault()
            }
          },
          { signal },
        )
        canvas.addEventListener(
          'keyup',
          event => {
            if (event.target !== canvas) {
              return
            }
            const decision = runtime.keyUp({
              code: event.code,
              key: event.key,
              meta: event.metaKey,
              ctrl: event.ctrlKey,
              alt: event.altKey,
              shift: event.shiftKey,
              repeat: event.repeat,
            })
            event.stopPropagation()
            if (decision.preventDefault) {
              event.preventDefault()
            }
          },
          { signal },
        )
        canvas.addEventListener(
          'paste',
          event => {
            event.preventDefault()
            event.stopPropagation()
            runtime.paste(event.clipboardData?.getData('text/plain') ?? '')
          },
          { signal },
        )
        canvas.addEventListener('blur', () => runtime.blur(), { signal })
        view?.addEventListener('blur', () => runtime.windowBlur(), { signal })

        const measure = (): void => {
          const computed = view?.getComputedStyle(host)
          const padLeft = Number.parseFloat(computed?.paddingLeft ?? '0') || 0
          const padRight = Number.parseFloat(computed?.paddingRight ?? '0') || 0
          const padTop = Number.parseFloat(computed?.paddingTop ?? '0') || 0
          const padBottom = Number.parseFloat(computed?.paddingBottom ?? '0') || 0
          runtime.setViewport(Math.max(0, host.clientWidth - padLeft - padRight), Math.max(0, host.clientHeight - padTop - padBottom))
        }

        const ResizeObserverCtor = (globalThis as { readonly ResizeObserver?: typeof ResizeObserver }).ResizeObserver
        if (ResizeObserverCtor !== undefined) {
          const resizeObserver = new ResizeObserverCtor(entries => {
            const entry = entries[0]
            if (entry !== undefined) {
              runtime.setViewport(entry.contentRect.width, entry.contentRect.height)
            }
          })
          resizeObserver.observe(host)
          observers.push(resizeObserver)
        }
        measure()

        let intersecting = true
        const computeVisible = (): boolean => {
          const box = host.getBoundingClientRect()
          return intersecting && doc.visibilityState !== 'hidden' && box.width > 0 && box.height > 0
        }
        const IntersectionObserverCtor = (globalThis as { readonly IntersectionObserver?: typeof IntersectionObserver }).IntersectionObserver
        if (IntersectionObserverCtor !== undefined) {
          const intersectionObserver = new IntersectionObserverCtor(
            entries => {
              const entry = entries[0]
              intersecting = entry?.isIntersecting ?? false
              runtime.setVisible(computeVisible())
            },
            { threshold: 0 },
          )
          intersectionObserver.observe(host)
          observers.push(intersectionObserver)
        }
        doc.addEventListener(
          'visibilitychange',
          () => {
            runtime.setVisible(computeVisible())
          },
          { signal },
        )

        runtime.setVisible(computeVisible())
        runtime.start()
        yield* Effect.forkScoped(
          Stream.runForEach(changes, next =>
            Effect.sync(() => {
              runtime.update({
                threadId: next.threadId,
                deviceId: next.deviceId,
                platform: next.platform,
                generation: next.generation,
                onPictureSource: next.onPictureSource ?? null,
                onInputControl: next.onInputControl ?? null,
              })
            }),
          ),
        )
        yield* Effect.addFinalizer(() =>
          Effect.sync(() => {
            listeners.abort()
            for (const observer of observers) {
              observer.disconnect()
            }
          }),
        )
        yield* Effect.addFinalizer(() => Effect.promise(() => runtime.dispose()))
      }),
    ),
)

export const LiveScreenMessage = UiSchema.TaggedEnum({
  ChangedState: { state: LiveScreenStateSchema },
  ClickedReconnect: {},
})
export type LiveScreenMessage = typeof LiveScreenMessage.Type

export const LiveScreenModel = Schema.Struct({
  state: LiveScreenStateSchema,
  generation: nonNegativeInteger,
})
export type LiveScreenModel = typeof LiveScreenModel.Type

const LiveScreenDef = Html.component({
  name: 'DeviceLiveScreen',
  props: LiveScreenPropsSchema,
  model: LiveScreenModel,
  message: LiveScreenMessage,
})

export const LiveScreen = LiveScreenDef.make({
  init: () => ({ state: initialLiveScreenState, generation: 0 }),
  update: {
    ChangedState: ($, { state }) => $.evolve({ state }),
    ClickedReconnect: $ => $.evolve({ state: initialLiveScreenState, generation: $.model.generation + 1 }),
  },
  view: (h, model) => {
    const props = h.props
    const state = model.state
    const showCanvas = state.hasPicture && state.phase !== 'error'
    const showLoading = state.phase === 'connecting' && !state.hasPicture
    const showError = state.phase === 'error'
    const loadingText = state.retryDetail ?? LIVE_CONNECTING_TEXT
    const hasPills = showCanvas && (state.waitingPill !== null || state.inputPill !== null)
    const mount = LiveScreenMount({
      threadId: props.threadId,
      deviceId: props.deviceId,
      platform: props.platform,
      generation: model.generation,
      onPictureSource: props.onPictureSource ?? null,
      onInputControl: props.onInputControl ?? null,
    }).pipe(Mount.map(next => LiveScreenMessage.ChangedState({ state: next })))

    return h.div
      .class(styles.host, props.reserveRail === true && styles.hostRail)
      .attr('data-live-screen', '')
      .attr('data-live-phase', state.phase)
      .attr('data-live-media', state.media ?? '')
      .attr('data-live-orientation', state.orientation ?? '')
      .attr('data-live-has-picture', String(state.hasPicture))
      .attr('data-live-input-connected', String(state.inputConnected))
      .children(
        h.div
          .attr('data-live-frame', '')
          .class(styles.frame)
          .children(
            h.canvas
              .attr('data-live-canvas', '')
              .attr('role', 'application')
              .attr('aria-label', liveScreenAccessibleName(props.platform))
              .attr('tabindex', '0')
              .class(styles.canvas, !showCanvas && styles.canvasHidden)
              .onMount(mount),
          ),
        showLoading &&
          h.div
            .attr('data-live-loading', '')
            .attr('role', 'status')
            .class(styles.overlay)
            .children(
              props.deviceName !== undefined && props.deviceName !== '' && h.p.class(styles.loadingName).children(props.deviceName),
              props.deviceDescription !== undefined && props.deviceDescription !== '' && h.p.class(styles.loadingDescription).children(props.deviceDescription),
              h.p.class(styles.loadingText).children(loadingText),
              h.span.class(styles.spinner).attr('aria-hidden', 'true'),
              h.div
                .class(styles.progress)
                .attr('role', 'progressbar')
                .attr('aria-label', LIVE_PROGRESS_LABEL)
                .attr('aria-valuemin', '0')
                .attr('aria-valuemax', '2')
                .attr('aria-valuenow', '2')
                .children(h.span.class(styles.progressSegment), h.span.class(styles.progressSegment, styles.progressActive)),
            ),
        showError &&
          h.div
            .attr('data-live-error', '')
            .attr('role', 'alert')
            .class(styles.overlay)
            .children(
              h.p.class(styles.errorText).children(state.error ?? LIVE_STREAM_FAILED_TEXT),
              h.button.class(styles.reconnectButton).attr('type', 'button').on('click', LiveScreenMessage.ClickedReconnect()).children(LIVE_RECONNECT_LABEL),
            ),
        hasPills &&
          h.div
            .class(styles.pillLayer)
            .children(
              state.waitingPill !== null && h.span.attr('data-live-waiting', '').class(styles.pill).children(state.waitingPill),
              state.inputPill !== null && h.span.attr('data-live-input-pill', '').class(styles.pill).children(state.inputPill),
            ),
      )
  },
})
