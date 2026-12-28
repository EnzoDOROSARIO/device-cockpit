import { Mount } from '@effect/ui'
import { Effect, Queue, Schema, Stream } from 'effect'
import { dragFloatingRect, FLOATING_TAP_SLOP, isFloatingResizeHandle, resizeFloatingRect } from '../../domain/device-floating-layout.ts'
import type { FloatingBounds, FloatingRect } from '../../domain/device-floating-layout.ts'
import { DeviceFloatingMessage, FloatingRectSchema } from './device-floating-message.ts'

const sameRect = (left: FloatingRect | null, right: FloatingRect): boolean =>
  left !== null && left.left === right.left && left.top === right.top && left.width === right.width && left.height === right.height

const isElement = (value: EventTarget | null): value is Element =>
  value !== null && typeof value === 'object' && Object.prototype.isPrototypeOf.call(Element.prototype, value)

const isNode = (value: EventTarget | null): value is Node =>
  value !== null && typeof value === 'object' && Object.prototype.isPrototypeOf.call(Node.prototype, value)

const windowBounds = (): FloatingBounds => {
  const width = typeof globalThis.innerWidth === 'number' && globalThis.innerWidth > 0 ? globalThis.innerWidth : 1
  const height = typeof globalThis.innerHeight === 'number' && globalThis.innerHeight > 0 ? globalThis.innerHeight : 1
  return { left: 0, top: 0, width: Math.max(1, Math.round(width)), height: Math.max(1, Math.round(height)) }
}

const panelBounds = (element: HTMLElement): FloatingBounds => {
  const panel = element.closest<HTMLElement>('[data-thread-panel]')
  if (panel !== null) {
    const rect = panel.getBoundingClientRect()
    if (rect.width > 1 && rect.height > 1) {
      return {
        left: Math.round(rect.left),
        top: Math.round(rect.top),
        width: Math.round(rect.width),
        height: Math.round(rect.height),
      }
    }
  }
  return windowBounds()
}

export const DeviceFloatingBehavior = Mount.makeStream(
  'DeviceFloatingWindowBehavior',
  {
    args: {
      threadId: Schema.String,
      activeKey: Schema.String,
      aspect: Schema.Finite,
      rect: Schema.NullOr(FloatingRectSchema),
      pillOpen: Schema.Boolean,
    },
  },
  (element: HTMLElement, initialArgs, changes) =>
    Stream.callback<DeviceFloatingMessage>(queue =>
      Effect.gen(function* () {
        let args = { ...initialArgs }
        let endDrag: (() => void) | null = null
        const sendBounds = (): void => {
          Queue.offerUnsafe(queue, DeviceFloatingMessage.WindowBounds({ bounds: panelBounds(element) }))
        }
        const group = element.querySelector<HTMLElement>('[data-floating-handle-group]')
        const notifyPill = (open: boolean): void => {
          if (group === null) {
            return
          }
          Queue.offerUnsafe(queue, DeviceFloatingMessage.PillOpenChanged({ open }))
        }

        const onPointerEnter = (event: PointerEvent): void => {
          if (event.pointerType !== 'touch') {
            notifyPill(true)
          }
        }
        const onPointerLeave = (event: PointerEvent): void => {
          if (event.pointerType === 'touch') {
            return
          }
          if (group?.contains(document.activeElement) === true) {
            return
          }
          notifyPill(false)
        }
        const onFocusIn = (): void => {
          notifyPill(true)
        }
        const onFocusOut = (event: FocusEvent): void => {
          const next = event.relatedTarget
          if (isNode(next) && group?.contains(next) === true) {
            return
          }
          notifyPill(false)
        }
        const onWindowResize = (): void => {
          sendBounds()
        }
        const onPointerDown = (down: PointerEvent): void => {
          if (down.button !== 0) {
            return
          }
          const target = isElement(down.target) ? down.target : null
          if (target === null) {
            return
          }
          const resizer = target.closest<HTMLElement>('[data-floating-resize]')
          const drag = resizer === null ? target.closest<HTMLElement>('[data-floating-drag]') : null
          if (resizer === null && drag === null) {
            return
          }
          if (drag !== null && target.closest('button') !== null) {
            return
          }
          const startRect = args.rect
          if (startRect === null) {
            return
          }
          const rawHandle = resizer?.getAttribute('data-floating-resize') ?? ''
          if (rawHandle !== '' && !isFloatingResizeHandle(rawHandle)) {
            return
          }
          const handle = rawHandle === '' ? null : rawHandle
          down.preventDefault()
          down.stopPropagation()
          const startX = down.clientX
          const startY = down.clientY
          const bounds = panelBounds(element)
          const aspect = args.aspect
          let moved = false
          let lastSent: FloatingRect | null = null
          const previousCursor = drag?.style.cursor ?? ''
          if (drag !== null) {
            drag.style.cursor = 'grabbing'
          }
          const cleanup = (): void => {
            globalThis.removeEventListener('pointermove', onMove)
            globalThis.removeEventListener('pointerup', onUp)
            globalThis.removeEventListener('pointercancel', onUp)
            if (drag !== null) {
              drag.style.cursor = previousCursor
            }
            if (endDrag === cleanup) {
              endDrag = null
            }
          }
          const onMove = (move: PointerEvent): void => {
            if (handle !== null) {
              const next = resizeFloatingRect(startRect, handle, { x: startX, y: startY }, { x: move.clientX, y: move.clientY }, bounds, aspect)
              if (!sameRect(lastSent, next)) {
                lastSent = next
                Queue.offerUnsafe(queue, DeviceFloatingMessage.Resized({ rect: next }))
              }
              return
            }
            const next = dragFloatingRect(startRect, { x: startX, y: startY }, { x: move.clientX, y: move.clientY }, bounds, FLOATING_TAP_SLOP)
            if (next.left !== startRect.left || next.top !== startRect.top) {
              moved = true
            }
            if (lastSent === null || lastSent.left !== next.left || lastSent.top !== next.top) {
              lastSent = next
              Queue.offerUnsafe(queue, DeviceFloatingMessage.Moved({ left: next.left, top: next.top }))
            }
          }
          const onUp = (up: PointerEvent): void => {
            cleanup()
            if (handle === null && !moved && (up.pointerType === 'touch' || up.pointerType === 'pen')) {
              Queue.offerUnsafe(queue, DeviceFloatingMessage.PillOpenChanged({ open: !args.pillOpen }))
            }
          }
          endDrag = cleanup
          globalThis.addEventListener('pointermove', onMove)
          globalThis.addEventListener('pointerup', onUp)
          globalThis.addEventListener('pointercancel', onUp)
        }

        yield* changes.pipe(
          Stream.runForEach(next =>
            Effect.sync(() => {
              args = { ...next }
            }),
          ),
          Effect.forkScoped,
        )

        yield* Effect.acquireRelease(
          Effect.sync(() => {
            element.addEventListener('pointerdown', onPointerDown)
            globalThis.addEventListener('resize', onWindowResize)
            group?.addEventListener('pointerenter', onPointerEnter)
            group?.addEventListener('pointerleave', onPointerLeave)
            group?.addEventListener('focusin', onFocusIn)
            group?.addEventListener('focusout', onFocusOut)
            let observer: ResizeObserver | null = null
            if (typeof ResizeObserver !== 'undefined') {
              observer = new ResizeObserver(() => {
                sendBounds()
              })
              const panel = element.closest<HTMLElement>('[data-thread-panel]')
              observer.observe(panel ?? element)
            }
            sendBounds()
            return () => {
              endDrag?.()
              element.removeEventListener('pointerdown', onPointerDown)
              globalThis.removeEventListener('resize', onWindowResize)
              group?.removeEventListener('pointerenter', onPointerEnter)
              group?.removeEventListener('pointerleave', onPointerLeave)
              group?.removeEventListener('focusin', onFocusIn)
              group?.removeEventListener('focusout', onFocusOut)
              observer?.disconnect()
            }
          }),
          cleanup => Effect.sync(cleanup),
        )

        return yield* Effect.never
      }),
    ),
)
