import type { LiveInputEvent } from '../domain/device-input.ts'
import type { DeviceOrientation } from '../domain/device-values.ts'
import { taggedMessage } from './ios-protocol.ts'

const codeUsages: Readonly<Record<string, number>> = {
  Enter: 0x28,
  Escape: 0x29,
  Backspace: 0x2a,
  Tab: 0x2b,
  Space: 0x2c,
  Minus: 0x2d,
  Equal: 0x2e,
  BracketLeft: 0x2f,
  BracketRight: 0x30,
  Backslash: 0x31,
  Semicolon: 0x33,
  Quote: 0x34,
  Backquote: 0x35,
  Comma: 0x36,
  Period: 0x37,
  Slash: 0x38,
  CapsLock: 0x39,
  F1: 0x3a,
  F2: 0x3b,
  F3: 0x3c,
  F4: 0x3d,
  F5: 0x3e,
  F6: 0x3f,
  F7: 0x40,
  F8: 0x41,
  F9: 0x42,
  F10: 0x43,
  F11: 0x44,
  F12: 0x45,
  PrintScreen: 0x46,
  ScrollLock: 0x47,
  Pause: 0x48,
  Insert: 0x49,
  Home: 0x4a,
  PageUp: 0x4b,
  Delete: 0x4c,
  End: 0x4d,
  PageDown: 0x4e,
  ArrowRight: 0x4f,
  ArrowLeft: 0x50,
  ArrowDown: 0x51,
  ArrowUp: 0x52,
  NumLock: 0x53,
  NumpadDivide: 0x54,
  NumpadMultiply: 0x55,
  NumpadSubtract: 0x56,
  NumpadAdd: 0x57,
  NumpadEnter: 0x58,
  Numpad1: 0x59,
  Numpad2: 0x5a,
  Numpad3: 0x5b,
  Numpad4: 0x5c,
  Numpad5: 0x5d,
  Numpad6: 0x5e,
  Numpad7: 0x5f,
  Numpad8: 0x60,
  Numpad9: 0x61,
  Numpad0: 0x62,
  NumpadDecimal: 0x63,
  NumpadEqual: 0x67,
  ShiftLeft: 0xe1,
  ShiftRight: 0xe5,
  ControlLeft: 0xe0,
  ControlRight: 0xe4,
  AltLeft: 0xe2,
  AltRight: 0xe6,
  MetaLeft: 0xe3,
  MetaRight: 0xe7,
}

const charUsages: Readonly<Record<string, number>> = {
  '\n': 0x28,
  '\r': 0x28,
  '\t': 0x2b,
  ' ': 0x2c,
  '-': 0x2d,
  '=': 0x2e,
  '[': 0x2f,
  ']': 0x30,
  '\\': 0x31,
  ';': 0x33,
  "'": 0x34,
  '`': 0x35,
  ',': 0x36,
  '.': 0x37,
  '/': 0x38,
}

export const hidUsageOf = (code: string, key: string): number | null => {
  if (/^Key[A-Z]$/u.test(code)) {
    return 0x04 + code.charCodeAt(3) - 65
  }
  if (/^Digit[1-9]$/u.test(code)) {
    return 0x1e + Number(code.slice(5)) - 1
  }
  if (code === 'Digit0') {
    return 0x27
  }
  const byCode = codeUsages[code]
  if (byCode !== undefined) {
    return byCode
  }
  if (key.length === 1) {
    const lower = key.toLowerCase()
    if (lower >= 'a' && lower <= 'z') {
      return 0x04 + lower.charCodeAt(0) - 97
    }
    if (lower >= '1' && lower <= '9') {
      return 0x1e + Number(lower) - 1
    }
    if (lower === '0') {
      return 0x27
    }
    const byChar = charUsages[lower]
    if (byChar !== undefined) {
      return byChar
    }
  }
  return null
}

const clampUnit = (value: number): number => Math.min(1, Math.max(0, value))

export const transformShownPoint = (orientation: DeviceOrientation, x: number, y: number): { readonly x: number; readonly y: number } => {
  const shownX = clampUnit(x)
  const shownY = clampUnit(y)
  switch (orientation) {
    case 'portrait':
      return { x: shownX, y: shownY }
    case 'landscape_left':
      return { x: shownY, y: 1 - shownX }
    case 'landscape_right':
      return { x: 1 - shownY, y: shownX }
    case 'portrait_upside_down':
      return { x: 1 - shownX, y: 1 - shownY }
  }
}

export const edgeForOrientation = (orientation: DeviceOrientation): number => {
  switch (orientation) {
    case 'portrait':
      return 3
    case 'portrait_upside_down':
      return 2
    case 'landscape_left':
      return 4
    case 'landscape_right':
      return 1
  }
}

export const EDGE_START_Y = 0.98

const rotationOrder: ReadonlyArray<DeviceOrientation> = ['portrait', 'landscape_left', 'portrait_upside_down', 'landscape_right']

export const nextRequestedOrientation = (current: DeviceOrientation): DeviceOrientation => {
  const index = rotationOrder.indexOf(current)
  return rotationOrder[(index + 1) % rotationOrder.length] ?? 'portrait'
}

export interface PendingBottomTouch {
  readonly x: number
  readonly y: number
}

export interface IosInputState {
  readonly pressedUsages: ReadonlySet<number>
  readonly pendingBottom: PendingBottomTouch | null
  readonly pointerActive: boolean
  readonly edgeActive: boolean
  readonly requestedOrientation: DeviceOrientation | null
}

export const initialIosInputState = (): IosInputState => ({
  pressedUsages: new Set(),
  pendingBottom: null,
  pointerActive: false,
  edgeActive: false,
  requestedOrientation: null,
})

export type IosButtonUnavailable = 'back' | 'recents' | 'power'

export type IosInputTranslation =
  | { readonly ok: true; readonly messages: ReadonlyArray<Uint8Array>; readonly state: IosInputState }
  | { readonly ok: false; readonly unavailable: IosButtonUnavailable }

const pointerMessage = (type: 'begin' | 'move' | 'end', orientation: DeviceOrientation, x: number, y: number, edge: number | null): Uint8Array => {
  const point = transformShownPoint(orientation, x, y)
  return taggedMessage(3, edge === null ? { type, x: point.x, y: point.y } : { type, x: point.x, y: point.y, edge })
}

export const translateIosInputEvents = (state: IosInputState, events: ReadonlyArray<LiveInputEvent>, orientation: DeviceOrientation): IosInputTranslation => {
  const messages: Array<Uint8Array> = []
  const pressedUsages = new Set(state.pressedUsages)
  let pendingBottom = state.pendingBottom
  let pointerActive = state.pointerActive
  let edgeActive = state.edgeActive
  let requestedOrientation = state.requestedOrientation
  const edge = edgeForOrientation(orientation)
  for (const event of events) {
    switch (event._tag) {
      case 'pointer': {
        if (event.action === 'begin') {
          if (event.y >= EDGE_START_Y) {
            pendingBottom = { x: event.x, y: event.y }
            pointerActive = false
            edgeActive = false
          } else {
            pendingBottom = null
            pointerActive = true
            edgeActive = false
            messages.push(pointerMessage('begin', orientation, event.x, event.y, null))
          }
          break
        }
        if (event.action === 'move') {
          if (pendingBottom !== null) {
            const pending = pendingBottom
            const movedUp = event.y < pending.y
            pendingBottom = null
            pointerActive = true
            edgeActive = movedUp
            messages.push(
              pointerMessage('begin', orientation, pending.x, pending.y, movedUp ? edge : null),
              pointerMessage('move', orientation, event.x, event.y, movedUp ? edge : null),
            )
            break
          }
          if (pointerActive) {
            messages.push(pointerMessage('move', orientation, event.x, event.y, edgeActive ? edge : null))
          }
          break
        }
        if (pendingBottom !== null) {
          const pending = pendingBottom
          pendingBottom = null
          pointerActive = false
          edgeActive = false
          messages.push(pointerMessage('begin', orientation, pending.x, pending.y, null), pointerMessage('end', orientation, pending.x, pending.y, null))
          break
        }
        if (pointerActive) {
          messages.push(pointerMessage('end', orientation, event.x, event.y, edgeActive ? edge : null))
          pointerActive = false
          edgeActive = false
        }
        break
      }
      case 'key': {
        const usage = hidUsageOf(event.code, event.key)
        if (usage === null) {
          break
        }
        if (event.action === 'down') {
          if (event.modifiers.meta) {
            const commandUsage = 0xe3
            const commandHeld = pressedUsages.has(commandUsage)
            if (!commandHeld) {
              messages.push(taggedMessage(6, { type: 'down', usage: commandUsage }))
            }
            if (pressedUsages.has(usage)) {
              messages.push(taggedMessage(6, { type: 'up', usage }))
            }
            messages.push(
              taggedMessage(6, event.modifiers.shift ? { type: 'down', usage, shifted: true } : { type: 'down', usage }),
              taggedMessage(6, { type: 'up', usage }),
            )
            if (!commandHeld) {
              messages.push(taggedMessage(6, { type: 'up', usage: commandUsage }))
            }
            pressedUsages.delete(usage)
            break
          }
          if (pressedUsages.has(usage)) {
            messages.push(taggedMessage(6, { type: 'up', usage }))
          }
          const printable = usage >= 0x04 && usage <= 0x38
          const payload =
            printable && event.key.length === 1
              ? event.modifiers.shift
                ? { type: 'down' as const, usage, key: event.key, shifted: true }
                : { type: 'down' as const, usage, key: event.key }
              : printable && event.modifiers.shift
                ? { type: 'down' as const, usage, shifted: true }
                : { type: 'down' as const, usage }
          messages.push(taggedMessage(6, payload))
          pressedUsages.add(usage)
        } else {
          if (!pressedUsages.has(usage)) {
            break
          }
          messages.push(taggedMessage(6, { type: 'up', usage }))
          pressedUsages.delete(usage)
        }
        break
      }
      case 'text':
        break
      case 'button': {
        if (event.button === 'home') {
          messages.push(taggedMessage(4, { button: 'home' }))
          break
        }
        return { ok: false, unavailable: event.button }
      }
      case 'rotate': {
        const target = nextRequestedOrientation(requestedOrientation ?? orientation)
        requestedOrientation = target
        messages.push(taggedMessage(7, { orientation: target }))
        break
      }
    }
  }
  return {
    ok: true,
    messages,
    state: { pressedUsages, pendingBottom, pointerActive, edgeActive, requestedOrientation },
  }
}
