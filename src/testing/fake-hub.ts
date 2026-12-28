import http from 'node:http'
import type { IncomingMessage, ServerResponse } from 'node:http'
import { Effect } from 'effect'
import { DeviceOperationFailed } from '../domain/device-errors.ts'
import type { DeviceCockpitOperationError } from '../domain/device-errors.ts'
import type { HubRequest, HubResponse } from '../server/device-hub.ts'
import { parseJsonLine } from '../server/json.ts'
import type { Json } from '../server/json.ts'

export interface FakeHubRequest {
  readonly method: string
  readonly path: string
  readonly search: string
  readonly query: Readonly<Record<string, string>>
  readonly body: Json | null
  readonly deviceId: string | null
}

export const jsonResponse = (response: ServerResponse, status: number, value: unknown): void => {
  const bytes = Buffer.from(JSON.stringify(value), 'utf8')
  response.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
    'Content-Length': String(bytes.length),
  })
  response.end(bytes)
}

export const readBody = async (request: IncomingMessage): Promise<Buffer> => {
  const chunks: Array<Buffer> = []
  for await (const raw of request) {
    chunks.push(Buffer.isBuffer(raw) ? raw : Buffer.from(String(raw)))
  }
  return Buffer.concat(chunks)
}

export const parseBodyJson = (bytes: Buffer): Json | null => (bytes.length === 0 ? null : parseJsonLine(bytes.toString('utf8')))

export const buildRequestHeaders = (
  payload: string | undefined,
  headers: Readonly<Record<string, string>> | undefined,
  extra: Readonly<Record<string, string>> | undefined,
): Record<string, string> => {
  const result: Record<string, string> = {}
  if (payload !== undefined) {
    result['Content-Type'] = 'application/json'
    result['Content-Length'] = String(Buffer.byteLength(payload))
  }
  Object.assign(result, headers, extra ?? {})
  return result
}

export const collectResponse = (
  baseUrl: string,
  request: HubRequest,
  headers: Readonly<Record<string, string>> = {},
): Effect.Effect<HubResponse, DeviceCockpitOperationError> =>
  Effect.callback<HubResponse, DeviceCockpitOperationError>(resume => {
    const target = new URL(request.path, baseUrl)
    const payload = request.body === undefined ? undefined : JSON.stringify(request.body)
    const req = http.request(
      {
        hostname: target.hostname,
        port: Number(target.port),
        path: `${target.pathname}${target.search}`,
        method: request.method,
        headers: buildRequestHeaders(payload, headers, request.headers),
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

export const listenOnLoopback = (server: http.Server): Promise<number> =>
  new Promise<number>((resolve, reject) => {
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

export const createFakeHubWaiters = () => {
  const waiters: Array<() => void> = []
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
  const releaseAll = () => {
    for (const waiter of waiters.splice(0)) {
      waiter()
    }
  }
  return { notify, waitFor, releaseAll }
}
