import http from 'node:http'
import type { IncomingMessage, ServerResponse } from 'node:http'
import { Effect, Stream } from 'effect'
import { DeviceOperationFailed } from '../domain/device-errors.ts'
import type { DeviceCockpitOperationError } from '../domain/device-errors.ts'
import type { DeviceHubShape, HubRequest, HubResponse, HubStreamResponse } from '../server/device-hub.ts'
import { parseJsonLine } from '../server/android-protocol.ts'
import type { Json } from '../server/android-protocol.ts'
import { acceptWebSocketUpgrade, connectWebSocket } from './loopback-websocket.ts'
import type { LoopbackServerSocket } from './loopback-websocket.ts'

export const FAKE_ANDROID_SERIAL = 'emulator-5554'
export const FAKE_ANDROID_PHONE_SERIAL = 'FAKE-PHONE-01'
export const FAKE_ANDROID_AVD = 'Fake Pixel AVD'

interface FakeAndroidHubDevice {
  readonly id: string
  readonly name: string
  readonly version: string
  readonly platform?: 'android'
  readonly booted: boolean
  readonly physical: boolean
}

export interface FakeAndroidHubOptions {
  readonly deviceId?: string
  readonly emulators?: ReadonlyArray<FakeAndroidHubDevice>
  readonly errors?: ReadonlyArray<Json>
  readonly apiSize?: { readonly width: number; readonly height: number }
  readonly apiStatus?: string
  readonly accessibilityBody?: Json
  readonly screenshotJpeg?: Uint8Array
}

interface FakeAndroidHubRequest {
  readonly method: string
  readonly path: string
  readonly search: string
  readonly query: Readonly<Record<string, string>>
  readonly body: Json | null
  readonly deviceId: string | null
}

interface FakeAndroidHubWsMessage {
  readonly path: string
  readonly query: Readonly<Record<string, string>>
  readonly payload: Json | null
  readonly raw: string
}

interface FakeHubResponseSpec {
  readonly status: number
  readonly body: Json
}

export interface FakeAndroidHub {
  readonly baseUrl: string
  readonly deviceId: string
  readonly requests: ReadonlyArray<FakeAndroidHubRequest>
  readonly violations: ReadonlyArray<string>
  readonly wsMessages: ReadonlyArray<FakeAndroidHubWsMessage>
  readonly setEmulators: (emulators: ReadonlyArray<FakeAndroidHubDevice>) => void
  readonly setErrors: (errors: ReadonlyArray<Json>) => void
  readonly setListResponse: (status: number, body: Json) => void
  readonly setListHang: (hang: boolean) => void
  readonly setBootResponse: (status: number, body: Json) => void
  readonly setBootHang: (hang: boolean) => void
  readonly setShutdownResponse: (status: number, body: Json) => void
  readonly setHealthSequence: (responses: ReadonlyArray<FakeHubResponseSpec>) => void
  readonly setAccessibilityResponse: (status: number, body: Json) => void
  readonly setApiResponse: (status: number, body: Json) => void
  readonly setWsReject: (reject: boolean) => void
  readonly setWsAck: (ack: { readonly ok: boolean; readonly error?: string }) => void
  readonly setWsAckHang: (hang: boolean) => void
  readonly sendVideoText: (text: string) => void
  readonly sendVideoBinary: (bytes: Uint8Array) => void
  readonly dropSockets: (code?: number) => void
  readonly videoWsCount: () => number
  readonly inputWsCount: () => number
  readonly liftedFingerCount: () => number
  readonly waitForWsMessageCount: (count: number) => Promise<void>
  readonly waitForVideoSocketCount: (count: number) => Promise<void>
  readonly waitForInputSocketCount: (count: number) => Promise<void>
  readonly waitForRequest: (predicate: (request: FakeAndroidHubRequest) => boolean) => Promise<void>
  readonly close: () => Promise<void>
}

const jsonResponse = (response: ServerResponse, status: number, value: Json): void => {
  const bytes = Buffer.from(JSON.stringify(value), 'utf8')
  response.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
    'Content-Length': String(bytes.length),
  })
  response.end(bytes)
}

const readBody = async (request: IncomingMessage): Promise<Buffer> => {
  const chunks: Array<Buffer> = []
  for await (const raw of request) {
    chunks.push(Buffer.isBuffer(raw) ? raw : Buffer.from(String(raw)))
  }
  return Buffer.concat(chunks)
}

const parseBodyJson = (bytes: Buffer): Json | null => (bytes.length === 0 ? null : parseJsonLine(bytes.toString('utf8')))

const isObject = (value: Json | null): value is Readonly<Record<string, Json>> => typeof value === 'object' && value !== null && !Array.isArray(value)

const defaultEmulators = (): Array<FakeAndroidHubDevice> => [
  { id: FAKE_ANDROID_SERIAL, name: FAKE_ANDROID_AVD, version: 'Android 15', booted: true, physical: false },
  { id: FAKE_ANDROID_PHONE_SERIAL, name: 'Fake Phone', version: 'Android 14', booted: true, physical: true },
]

const defaultAccessibility = (): Json => ({
  ok: true,
  capturedAt: '2026-12-28T08:00:00.000Z',
  screen: { width: 1080, height: 2400 },
  nodes: [
    {
      id: '0',
      text: 'Settings',
      contentDescription: '',
      resourceId: 'com.fake:id/title',
      className: 'android.widget.TextView',
      packageName: 'com.fake',
      clickable: false,
      enabled: true,
      bounds: { left: 108, top: 240, right: 972, bottom: 432 },
    },
    {
      id: '1',
      text: 'Open',
      contentDescription: 'Open settings',
      resourceId: '',
      className: 'android.widget.Button',
      packageName: 'com.fake',
      clickable: true,
      enabled: false,
      bounds: { left: 0, top: 1200, right: 540, bottom: 1440 },
    },
  ],
})

interface HubSocketRecord {
  readonly socket: LoopbackServerSocket
  readonly query: Readonly<Record<string, string>>
  pointerDown: boolean
}

const validateAndroidHubRequest = (method: string, url: URL, body: Json | null): string | null => {
  const path = url.pathname
  if (method === 'GET' && path === '/api/devices') {
    return null
  }
  if (method === 'POST' && path === '/api/devices/boot') {
    if (!isObject(body) || body['platform'] !== 'android' || typeof body['id'] !== 'string' || body['id'] === '' || body['id'] === 'booted') {
      return 'boot did not name an Android device'
    }
    return null
  }
  if (method === 'POST' && path === '/api/devices/shutdown') {
    if (!isObject(body) || body['platform'] !== 'android' || typeof body['id'] !== 'string' || body['id'] === '' || body['id'] === 'booted') {
      return 'shutdown did not name an Android device'
    }
    return null
  }
  if (method === 'GET' && (path === '/vendor/serve-emu/api' || path === '/vendor/serve-emu/health' || path === '/vendor/serve-emu/api/accessibility')) {
    const device = url.searchParams.get('device')
    return device !== null && device !== '' && device !== 'booted' ? null : `${path} did not name an Android device`
  }
  if (path === '/vendor/serve-emu/ws') {
    const device = url.searchParams.get('device')
    const video = url.searchParams.get('video')
    if (device === null || device === '' || device === 'booted') {
      return 'Android socket did not name a device'
    }
    if (video !== '0' && video !== '1') {
      return `Android socket had an unexpected video parameter: ${url.search}`
    }
    return null
  }
  return `unexpected request ${method} ${path}${url.search}`
}

export const startFakeAndroidHub = async (options: FakeAndroidHubOptions = {}): Promise<FakeAndroidHub> => {
  const deviceId = options.deviceId ?? FAKE_ANDROID_SERIAL
  const requests: Array<FakeAndroidHubRequest> = []
  const violations: Array<string> = []
  const wsMessages: Array<FakeAndroidHubWsMessage> = []
  const wsSockets = new Set<HubSocketRecord>()
  const waiters: Array<() => void> = []
  let emulators: Array<FakeAndroidHubDevice> = [...(options.emulators ?? defaultEmulators())]
  let listErrors: Array<Json> = [...(options.errors ?? [])]
  let listResponse: FakeHubResponseSpec | null = null
  let listHang = false
  let bootResponse: FakeHubResponseSpec = { status: 200, body: { ok: true, id: deviceId, serial: deviceId, errors: [] } }
  let bootHang = false
  let shutdownResponse: FakeHubResponseSpec = { status: 200, body: { ok: true, errors: [] } }
  let healthSequence: Array<FakeHubResponseSpec> = [{ status: 200, body: { ok: true, status: 'streaming' } }]
  let apiResponse: FakeHubResponseSpec = {
    status: 200,
    body: {
      generation: 0,
      serial: deviceId,
      device: 'Fake Pixel AVD',
      streamMode: 'grpc-screenshot',
      status: options.apiStatus ?? 'streaming',
      size: options.apiSize ?? { width: 300, height: 650 },
      pose: { mode: 'free', rotation: 0, orientation: 'portrait', pose: 'portrait', raw: 'free' },
      codec: 'h264',
      clients: 0,
    },
  }
  let accessibilityResponse: FakeHubResponseSpec = {
    status: 200,
    body: options.accessibilityBody ?? defaultAccessibility(),
  }
  let wsReject = false
  let wsAck: { readonly ok: boolean; readonly error?: string } = { ok: true }
  let wsAckHang = false
  let liftedFingers = 0

  const notify = () => {
    for (const waiter of waiters) {
      waiter()
    }
  }

  const waitFor = (condition: () => boolean): Promise<void> =>
    condition()
      ? Promise.resolve()
      : new Promise<void>(resolve => {
          const check = () => {
            if (condition()) {
              const index = waiters.indexOf(check)
              if (index >= 0) {
                waiters.splice(index, 1)
              }
              resolve()
            }
          }
          waiters.push(check)
          notify()
        })

  const nextHealth = (): FakeHubResponseSpec => {
    if (healthSequence.length === 0) {
      return { status: 503, body: { ok: false, error: 'stream starting' } }
    }
    if (healthSequence.length === 1) {
      return healthSequence[0] ?? { status: 503, body: { ok: false, error: 'stream starting' } }
    }
    return healthSequence.shift() ?? { status: 503, body: { ok: false, error: 'stream starting' } }
  }

  const server = http.createServer((request, response) => {
    const handle = async () => {
      const method = request.method ?? 'GET'
      const url = new URL(request.url ?? '/', 'http://127.0.0.1')
      const query = Object.fromEntries(url.searchParams.entries())
      const bodyBytes = method === 'GET' || method === 'HEAD' ? Buffer.alloc(0) : await readBody(request)
      const body = parseBodyJson(bodyBytes)
      const deviceFromQuery = query['device'] ?? null
      const deviceFromBody = isObject(body) && typeof body['id'] === 'string' ? body['id'] : null
      const requestDevice = deviceFromQuery ?? deviceFromBody
      const violation = validateAndroidHubRequest(method, url, body)
      if (violation !== null) {
        violations.push(violation)
      }
      requests.push({ method, path: url.pathname, search: url.search, query, body, deviceId: requestDevice })
      notify()
      if (violation !== null) {
        jsonResponse(response, 404, { ok: false, error: violation })
        return
      }
      if (method === 'GET' && url.pathname === '/api/devices') {
        if (listHang) {
          return
        }
        if (listResponse !== null) {
          jsonResponse(response, listResponse.status, listResponse.body)
          return
        }
        jsonResponse(response, 200, {
          simulators: [],
          emulators: parseJsonLine(JSON.stringify(emulators)) ?? [],
          errors: listErrors,
        })
        return
      }
      if (method === 'POST' && url.pathname === '/api/devices/boot') {
        if (bootHang) {
          return
        }
        jsonResponse(response, bootResponse.status, bootResponse.body)
        return
      }
      if (method === 'POST' && url.pathname === '/api/devices/shutdown') {
        jsonResponse(response, shutdownResponse.status, shutdownResponse.body)
        return
      }
      if (method === 'GET' && url.pathname === '/vendor/serve-emu/health') {
        const spec = nextHealth()
        jsonResponse(response, spec.status, spec.body)
        return
      }
      if (method === 'GET' && url.pathname === '/vendor/serve-emu/api') {
        jsonResponse(response, apiResponse.status, apiResponse.body)
        return
      }
      if (method === 'GET' && url.pathname === '/vendor/serve-emu/api/accessibility') {
        jsonResponse(response, accessibilityResponse.status, accessibilityResponse.body)
        return
      }
      jsonResponse(response, 404, { ok: false, error: `unhandled ${method} ${url.pathname}` })
    }
    handle().catch((error: unknown) => {
      if (!response.headersSent) {
        jsonResponse(response, 500, { ok: false, error: error instanceof Error ? error.message : String(error) })
      } else {
        response.end()
      }
    })
  })

  server.on('upgrade', (request, socket, head) => {
    const url = new URL(request.url ?? '/', 'http://127.0.0.1')
    const query = Object.fromEntries(url.searchParams.entries())
    const violation = validateAndroidHubRequest('WS', url, null)
    if (violation !== null) {
      violations.push(violation)
      socket.destroy()
      return
    }
    requests.push({
      method: 'WS',
      path: url.pathname,
      search: url.search,
      query,
      body: null,
      deviceId: query['device'] ?? null,
    })
    notify()
    if (wsReject) {
      socket.write('HTTP/1.1 503 Service Unavailable\r\nConnection: close\r\n\r\n')
      socket.end()
      return
    }
    const connection = acceptWebSocketUpgrade(request, socket, head)
    const record: HubSocketRecord = { socket: connection, query, pointerDown: false }
    wsSockets.add(record)
    notify()
    connection.onMessage(message => {
      if (typeof message !== 'string') {
        return
      }
      const payload = parseJsonLine(message)
      wsMessages.push({ path: url.pathname, query, payload, raw: message })
      notify()
      const wantsAck = !isObject(payload) || payload['ack'] !== false
      if (isObject(payload) && payload['type'] === 'touch') {
        const action = payload['action']
        if (action === 'down') {
          if (record.pointerDown) {
            connection.send(JSON.stringify({ ok: false, error: 'pointer is already down' }))
            return
          }
          record.pointerDown = true
        } else if (action === 'move' || action === 'up') {
          if (!record.pointerDown) {
            connection.send(JSON.stringify({ ok: false, error: 'pointer is not down' }))
            return
          }
          if (action === 'up') {
            record.pointerDown = false
          }
        }
      }
      if (!wsAck.ok) {
        connection.send(JSON.stringify({ ok: false, error: wsAck.error ?? 'Input was refused.' }))
        return
      }
      if (wantsAck && !wsAckHang) {
        connection.send(JSON.stringify({ ok: true }))
      }
    })
    connection.onClose(() => {
      if (record.pointerDown) {
        record.pointerDown = false
        liftedFingers += 1
      }
      wsSockets.delete(record)
      notify()
    })
  })

  const listen = await new Promise<number>((resolve, reject) => {
    server.once('error', reject)
    server.listen(0, '127.0.0.1', () => {
      const address = server.address()
      if (address === null || typeof address === 'string') {
        reject(new Error('Fake hub did not get a loopback port.'))
        return
      }
      resolve(address.port)
    })
  })
  const baseUrl = `http://127.0.0.1:${listen}`

  const sockets = (video: string | null): ReadonlyArray<HubSocketRecord> => [...wsSockets].filter(record => video === null || record.query['video'] === video)

  return {
    baseUrl,
    deviceId,
    requests,
    violations,
    wsMessages,
    setEmulators: next => {
      emulators = [...next]
    },
    setErrors: next => {
      listErrors = [...next]
    },
    setListResponse: (status, body) => {
      listResponse = { status, body }
    },
    setListHang: hang => {
      listHang = hang
    },
    setBootResponse: (status, body) => {
      bootResponse = { status, body }
    },
    setBootHang: hang => {
      bootHang = hang
    },
    setShutdownResponse: (status, body) => {
      shutdownResponse = { status, body }
    },
    setHealthSequence: responses => {
      healthSequence = [...responses]
    },
    setAccessibilityResponse: (status, body) => {
      accessibilityResponse = { status, body }
    },
    setApiResponse: (status, body) => {
      apiResponse = { status, body }
    },
    setWsReject: reject => {
      wsReject = reject
    },
    setWsAck: ack => {
      wsAck = ack
    },
    setWsAckHang: hang => {
      wsAckHang = hang
    },
    sendVideoText: text => {
      for (const record of sockets('1')) {
        record.socket.send(text)
      }
    },
    sendVideoBinary: bytes => {
      for (const record of sockets('1')) {
        record.socket.send(bytes)
      }
    },
    dropSockets: (code = 1011) => {
      for (const record of wsSockets) {
        record.socket.close(code)
      }
    },
    videoWsCount: () => sockets('1').length,
    inputWsCount: () => sockets('0').length,
    liftedFingerCount: () => liftedFingers,
    waitForWsMessageCount: count => waitFor(() => wsMessages.length >= count),
    waitForVideoSocketCount: count => waitFor(() => sockets('1').length >= count),
    waitForInputSocketCount: count => waitFor(() => sockets('0').length >= count),
    waitForRequest: predicate => waitFor(() => requests.some(predicate)),
    close: async () => {
      for (const record of wsSockets) {
        record.socket.close(1001)
      }
      wsSockets.clear()
      for (const waiter of waiters.splice(0)) {
        waiter()
      }
      const closed = new Promise<void>(resolve => {
        server.close(() => resolve())
      })
      server.closeAllConnections()
      await closed
    },
  }
}

const collectResponse = (baseUrl: string, request: HubRequest): Effect.Effect<HubResponse, DeviceCockpitOperationError> =>
  Effect.callback<HubResponse, DeviceCockpitOperationError>(resume => {
    const target = new URL(request.path, baseUrl)
    const payload = request.body === undefined ? undefined : JSON.stringify(request.body)
    const headers: Record<string, string> = { ...(request.headers ?? {}) }
    if (payload !== undefined) {
      headers['Content-Type'] = 'application/json'
      headers['Content-Length'] = String(Buffer.byteLength(payload))
    }
    const req = http.request(
      {
        hostname: target.hostname,
        port: Number(target.port),
        path: `${target.pathname}${target.search}`,
        method: request.method,
        headers,
      },
      res => {
        const chunks: Array<Buffer> = []
        res.on('data', (chunk: Buffer | string) => chunks.push(typeof chunk === 'string' ? Buffer.from(chunk) : chunk))
        res.on('end', () => {
          resume(
            Effect.succeed({
              status: res.statusCode ?? 0,
              contentType: res.headers['content-type'] ?? null,
              body: new Uint8Array(Buffer.concat(chunks)),
            }),
          )
        })
        res.on('error', error => resume(Effect.fail(new DeviceOperationFailed({ message: error.message }))))
      },
    )
    req.on('error', error => resume(Effect.fail(new DeviceOperationFailed({ message: error.message }))))
    if (payload !== undefined) {
      req.write(payload)
    }
    req.end()
    return Effect.sync(() => {
      req.destroy()
    })
  })

export const createAndroidLoopbackHub = (baseUrl: string): DeviceHubShape => ({
  ensureReady: Effect.succeed({ state: 'ready', detail: null }),
  stop: Effect.void,
  statusChanges: Stream.never,
  call: request => collectResponse(baseUrl, request),
  openStream: (_request): Effect.Effect<HubStreamResponse, DeviceCockpitOperationError> =>
    Effect.fail(new DeviceOperationFailed({ message: 'The Android platform does not use streaming HTTP responses.' })),
  openSocket: request => connectWebSocket(request.path, baseUrl),
})
