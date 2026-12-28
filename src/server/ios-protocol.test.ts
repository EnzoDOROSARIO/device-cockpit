import { readFileSync } from 'node:fs'
import { describe, expect, it } from '@effect/vitest'
import {
  accessibilityErrorOf,
  contentSizeTextSize,
  eventLogBatchFromSse,
  foregroundAppFromAppState,
  initialSseState,
  parseAccessibilitySnapshot,
  parseAvccChunk,
  parseIosConfig,
  parseMjpegChunk,
  parseSseText,
  parseTaggedMessage,
  screenInfoFromConfig,
} from './ios-protocol.ts'
import { parsePng } from './ios-png.ts'
import { edgeForOrientation, hidUsageOf, initialIosInputState, nextRequestedOrientation, transformShownPoint, translateIosInputEvents } from './ios-input.ts'

const fixture = (name: string): Uint8Array => new Uint8Array(readFileSync(new URL(`../testing/fixtures/${name}`, import.meta.url)))

const jpegDimensions = (bytes: Uint8Array): { readonly width: number; readonly height: number } | null => {
  let offset = 2
  while (offset + 9 < bytes.length) {
    if (bytes[offset] !== 0xff) {
      offset += 1
      continue
    }
    const marker = bytes[offset + 1] ?? 0
    if (marker === 0xd8 || marker === 0xd9) {
      offset += 2
      continue
    }
    const length = ((bytes[offset + 2] ?? 0) << 8) | (bytes[offset + 3] ?? 0)
    if (marker >= 0xc0 && marker <= 0xc3) {
      const height = ((bytes[offset + 5] ?? 0) << 8) | (bytes[offset + 6] ?? 0)
      const width = ((bytes[offset + 7] ?? 0) << 8) | (bytes[offset + 8] ?? 0)
      return { width, height }
    }
    offset += 2 + length
  }
  return null
}

const tagged = (tag: number, payload: unknown): Uint8Array => {
  const json = new TextEncoder().encode(JSON.stringify(payload))
  const bytes = new Uint8Array(1 + json.length)
  bytes[0] = tag
  bytes.set(json, 1)
  return bytes
}

describe('iOS protocol helpers', () => {
  it('parses the generated AVCC sample across arbitrary cuts and keeps the repeated decoder', () => {
    const sample = fixture('ios/avcc-first-frames.bin')
    const records: Array<{ readonly tag: number; readonly length: number }> = []
    let rest: Uint8Array = new Uint8Array(0)
    for (let offset = 0; offset < sample.length; offset += 997) {
      const step = parseAvccChunk(rest, sample.subarray(offset, Math.min(sample.length, offset + 997)))
      records.push(...step.records.map(record => ({ tag: record.tag, length: record.payload.length })))
      rest = step.rest
    }
    expect(rest.length).toBe(0)
    const firstWave = parseAvccChunk(new Uint8Array(0), sample)
    expect(jpegDimensions(firstWave.records[0]?.payload ?? new Uint8Array())).toEqual({ width: 236, height: 512 })
    expect(sample.length).toBeLessThan(60_000)
    expect(records).toEqual([
      { tag: 4, length: 14_419 },
      { tag: 1, length: 48 },
      { tag: 2, length: 3768 },
      { tag: 1, length: 48 },
      { tag: 2, length: 3339 },
      { tag: 3, length: 287 },
      { tag: 3, length: 224 },
      { tag: 3, length: 218 },
      { tag: 3, length: 205 },
      { tag: 3, length: 207 },
    ])
  })

  it('parses multipart MJPEG frames split inside headers and data', () => {
    const jpeg = fixture('ios/still.jpg')
    const header = new TextEncoder().encode(`--frame\r\nContent-Type: image/jpeg\r\nContent-Length: ${jpeg.length}\r\n\r\n`)
    const trailer = new TextEncoder().encode('\r\n')
    const bytes = new Uint8Array(header.length + jpeg.length + trailer.length)
    bytes.set(header, 0)
    bytes.set(jpeg, header.length)
    bytes.set(trailer, header.length + jpeg.length)
    const frames: Array<Uint8Array> = []
    let rest: Uint8Array = new Uint8Array(0)
    for (let offset = 0; offset < bytes.length; offset += 131) {
      const step = parseMjpegChunk(rest, bytes.subarray(offset, Math.min(bytes.length, offset + 131)))
      frames.push(...step.frames)
      rest = step.rest
    }
    expect(frames).toHaveLength(1)
    expect(frames[0]?.length).toBe(jpeg.length)
    expect(frames[0]?.[0]).toBe(0xff)
    expect(frames[0]?.[1]).toBe(0xd8)
    expect(rest.length).toBe(0)
    expect(jpeg.length).toBeLessThan(60_000)
    expect(jpegDimensions(jpeg)).toEqual({ width: 236, height: 512 })
  })

  it('checks complete PNGs and rejects truncated or corrupted ones', () => {
    const png = fixture('screenshot.png')
    expect(parsePng(png)).toEqual({ width: 300, height: 650 })
    expect(parsePng(png.subarray(0, png.length - 2))).toBeNull()
    const corrupted = new Uint8Array(png)
    corrupted[30] = (corrupted[30] ?? 0) ^ 0xff
    expect(parsePng(corrupted)).toBeNull()
    expect(parsePng(new Uint8Array([1, 2, 3]))).toBeNull()
    const iosPng = fixture('ios/screenshot-1179.png')
    expect(iosPng.length).toBeLessThan(60_000)
    expect(parsePng(iosPng)).toEqual({ width: 1179, height: 2556 })
  })

  it('uses the observed screen orientation, never the requested one', () => {
    const config = parseIosConfig({
      width: 1180,
      height: 2556,
      orientation: 'landscape_left',
      screenOrientation: 'portrait',
      inputUnavailable: false,
    })
    expect(config?.observedOrientation).toBe('portrait')
    const info = screenInfoFromConfig(config!, 'portrait')
    expect(info).toEqual({
      width: 1180,
      height: 2556,
      orientation: 'portrait',
      quarterTurns: 0,
      inputAvailable: true,
      inputUnavailableReason: null,
    })
    expect(parseIosConfig({ width: 0, height: 0, orientation: 'portrait' })?.observedOrientation).toBeNull()
    expect(screenInfoFromConfig(parseIosConfig({ width: 0, height: 0 })!, 'portrait')).toBeNull()
  })

  it('maps text size categories like the panel expects', () => {
    expect(contentSizeTextSize('small')).toBe('small')
    expect(contentSizeTextSize('medium')).toBe('small')
    expect(contentSizeTextSize('extra-small')).toBe('small')
    expect(contentSizeTextSize('large')).toBe('default')
    expect(contentSizeTextSize('extra-large')).toBe('large')
    expect(contentSizeTextSize('extra-extra-large')).toBe('large')
    expect(contentSizeTextSize('accessibility-large')).toBe('extra-large')
  })

  it('normalizes accessibility frames to 0..1 and keeps fallbacks', () => {
    const snapshot = parseAccessibilitySnapshot({
      screen: { width: 100, height: 200 },
      elements: [
        { id: 'a', label: 'A', value: null, role: 'button', enabled: true, frame: { x: 10, y: 20, width: 50, height: 100 } },
        { path: 'b', label: 'B', value: 'v', type: 'text', frame: { x: -5, y: 0, width: 200, height: 10 } },
      ],
    })
    expect(snapshot?.elements).toEqual([
      { id: 'a', label: 'A', role: 'button', value: null, enabled: true, frame: { x: 0.1, y: 0.1, width: 0.5, height: 0.5 } },
      { id: 'b', label: 'B', role: 'text', value: 'v', enabled: true, frame: { x: 0, y: 0, width: 1, height: 0.05 } },
    ])
    expect(accessibilityErrorOf({ errors: ['Timed out waiting for accessibility response'] })).toBe('Timed out waiting for accessibility response')
    expect(accessibilityErrorOf({ errors: [] })).toBeNull()
    const tree = parseAccessibilitySnapshot([
      {
        frame: { x: 0, y: 0, width: 393, height: 852 },
        children: [
          {
            type: 'Button',
            frame: { x: 119.333333, y: 284, width: 64, height: 86.666667 },
            AXLabel: 'Photos',
            AXValue: null,
            AXUniqueId: 'Photos',
            role_description: 'button',
            enabled: true,
            children: [],
          },
          {
            frame: { x: 0, y: 0, width: 393, height: 426 },
            AXLabel: 'Settings',
            AXValue: 'on',
            role_description: 'button',
            enabled: false,
            children: [],
          },
        ],
      },
    ])
    expect(tree?.screen).toEqual({ width: 393, height: 852 })
    expect(tree?.elements).toHaveLength(2)
    expect(tree?.elements[0]?.id).toBe('Photos')
    expect(tree?.elements[0]?.label).toBe('Photos')
    expect(tree?.elements[0]?.role).toBe('button')
    expect(tree?.elements[0]?.frame.x).toBeCloseTo(119.333333 / 393, 5)
    expect(tree?.elements[0]?.frame.height).toBeCloseTo(86.666667 / 852, 5)
    expect(tree?.elements[1]).toMatchObject({ label: 'Settings', value: 'on', enabled: false })
  })

  it('parses SSE events split across reads and maps event log and foreground data', () => {
    const first = parseSseText(
      initialSseState,
      ': keepalive\n\ndata: {"events":[{"id":1,"timestamp":"2026-12-28T08:00:00.000Z","summary":"One"}]}\n\ndata: {"ev',
    )
    const second = parseSseText(first.state, 'ent":{"timestamp":2000,"kind":"tap","action":"begin","status":"error"}}\n\n')
    expect(first.events).toHaveLength(1)
    expect(second.events).toEqual(['{"event":{"timestamp":2000,"kind":"tap","action":"begin","status":"error"}}'])
    const batch = eventLogBatchFromSse(JSON.parse(first.events[0] ?? ''))
    expect(batch !== null && 'reset' in batch ? batch.reset : []).toEqual([{ at: Date.parse('2026-12-28T08:00:00.000Z'), summary: 'One' }])
    const appended = eventLogBatchFromSse(JSON.parse(second.events[0] ?? ''))
    expect(appended !== null && 'append' in appended ? appended.append : null).toEqual({ at: 2000, summary: 'tap begin (failed)' })
    expect(foregroundAppFromAppState({ bundleId: 'com.apple.Safari', pid: 1 })).toEqual({ appId: 'com.apple.Safari' })
    expect(foregroundAppFromAppState({ pid: 1 })).toEqual({ appId: null })
    expect(parseTaggedMessage(tagged(0x82, { width: 10 }))?.tag).toBe(0x82)
  })

  it('translates rotation undo, edge swipes, repeated keys and text without effect', () => {
    expect(transformShownPoint('portrait', 0.2, 0.4)).toEqual({ x: 0.2, y: 0.4 })
    expect(transformShownPoint('landscape_left', 0.2, 0.4)).toEqual({ x: 0.4, y: 0.8 })
    expect(transformShownPoint('landscape_right', 0.2, 0.4)).toEqual({ x: 0.6, y: 0.2 })
    expect(transformShownPoint('portrait_upside_down', 0.2, 0.4)).toEqual({ x: 0.8, y: 0.6 })
    expect(edgeForOrientation('portrait')).toBe(3)
    expect(edgeForOrientation('landscape_left')).toBe(4)
    expect(edgeForOrientation('landscape_right')).toBe(1)
    expect(hidUsageOf('KeyA', 'a')).toBe(0x04)
    expect(hidUsageOf('Digit1', '1')).toBe(0x1e)
    expect(hidUsageOf('Digit0', '0')).toBe(0x27)
    expect(hidUsageOf('Backspace', 'Backspace')).toBe(0x2a)
    expect(nextRequestedOrientation('portrait')).toBe('landscape_left')
    expect(nextRequestedOrientation('landscape_right')).toBe('portrait')
    const fromObserved = translateIosInputEvents(initialIosInputState(), [{ _tag: 'rotate' }], 'landscape_left')
    expect(fromObserved.ok && parseTaggedMessage(fromObserved.messages[0] ?? new Uint8Array())?.payload).toEqual({
      orientation: 'portrait_upside_down',
    })

    const swipe = translateIosInputEvents(
      initialIosInputState(),
      [
        { _tag: 'pointer', action: 'begin', x: 0.5, y: 0.99 },
        { _tag: 'pointer', action: 'move', x: 0.5, y: 0.5 },
        { _tag: 'pointer', action: 'end', x: 0.5, y: 0.4 },
      ],
      'portrait',
    )
    expect(swipe.ok).toBe(true)
    if (swipe.ok) {
      expect(swipe.messages.map(message => parseTaggedMessage(message)?.payload)).toEqual([
        { type: 'begin', x: 0.5, y: 0.99, edge: 3 },
        { type: 'move', x: 0.5, y: 0.5, edge: 3 },
        { type: 'end', x: 0.5, y: 0.4, edge: 3 },
      ])
    }

    const tap = translateIosInputEvents(
      initialIosInputState(),
      [
        { _tag: 'pointer', action: 'begin', x: 0.5, y: 0.99 },
        { _tag: 'pointer', action: 'end', x: 0.5, y: 0.99 },
      ],
      'portrait',
    )
    expect(tap.ok).toBe(true)
    if (tap.ok) {
      expect(tap.messages.map(message => parseTaggedMessage(message)?.payload)).toEqual([
        { type: 'begin', x: 0.5, y: 0.99 },
        { type: 'end', x: 0.5, y: 0.99 },
      ])
    }

    const down = translateIosInputEvents(
      initialIosInputState(),
      [{ _tag: 'key', action: 'down', code: 'KeyB', key: 'b', modifiers: { alt: false, ctrl: false, meta: false, shift: false } }],
      'portrait',
    )
    expect(down.ok).toBe(true)
    if (down.ok) {
      const repeated = translateIosInputEvents(
        down.state,
        [{ _tag: 'key', action: 'down', code: 'KeyB', key: 'b', modifiers: { alt: false, ctrl: false, meta: false, shift: true } }],
        'portrait',
      )
      expect(repeated.ok).toBe(true)
      if (repeated.ok) {
        expect(repeated.messages.map(message => parseTaggedMessage(message)?.payload)).toEqual([
          { type: 'up', usage: 0x05 },
          { type: 'down', usage: 0x05, key: 'b', shifted: true },
        ])
      }
    }

    const metaModifiers = { alt: false, ctrl: false, meta: true, shift: false }
    const chord = translateIosInputEvents(
      initialIosInputState(),
      [{ _tag: 'key', action: 'down', code: 'KeyR', key: 'r', modifiers: metaModifiers }],
      'portrait',
    )
    expect(chord.ok).toBe(true)
    if (chord.ok) {
      expect(chord.messages.map(message => parseTaggedMessage(message)?.payload)).toEqual([
        { type: 'down', usage: 0xe3 },
        { type: 'down', usage: 0x15 },
        { type: 'up', usage: 0x15 },
        { type: 'up', usage: 0xe3 },
      ])
      expect(Array.from(chord.state.pressedUsages)).toEqual([])
      const laterUp = translateIosInputEvents(chord.state, [{ _tag: 'key', action: 'up', code: 'KeyR', key: 'r', modifiers: metaModifiers }], 'portrait')
      expect(laterUp.ok && laterUp.messages.length).toBe(0)
    }
    const heldCommand = translateIosInputEvents(
      { ...initialIosInputState(), pressedUsages: new Set([0xe3]) },
      [{ _tag: 'key', action: 'down', code: 'KeyA', key: 'a', modifiers: metaModifiers }],
      'portrait',
    )
    expect(heldCommand.ok).toBe(true)
    if (heldCommand.ok) {
      expect(heldCommand.messages.map(message => parseTaggedMessage(message)?.payload)).toEqual([
        { type: 'down', usage: 0x04 },
        { type: 'up', usage: 0x04 },
      ])
      expect(Array.from(heldCommand.state.pressedUsages)).toEqual([0xe3])
    }

    const text = translateIosInputEvents(initialIosInputState(), [{ _tag: 'text', text: 'hello' }], 'portrait')
    expect(text.ok && text.messages.length === 0).toBe(true)
    const unavailable = translateIosInputEvents(initialIosInputState(), [{ _tag: 'button', button: 'recents' }], 'portrait')
    expect(unavailable.ok).toBe(false)
  })
})
