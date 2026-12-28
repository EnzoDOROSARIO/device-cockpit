import { request as nodeRequest } from 'node:http'
import type { HttpRequestLike, HttpResponseLike, HttpStreamLike } from '../src/server/device-hub-real.ts'

export const nodeHttpRequest = (request: HttpRequestLike): Promise<HttpResponseLike> =>
  new Promise((resolve, reject) => {
    const url = new URL(request.url)
    const req = nodeRequest(
      {
        hostname: url.hostname,
        port: url.port,
        path: `${url.pathname}${url.search}`,
        method: request.method,
        headers: request.headers,
      },
      res => {
        const chunks: Array<Uint8Array> = []
        res.on('data', chunk => {
          if (ArrayBuffer.isView(chunk)) {
            chunks.push(new Uint8Array(chunk.buffer, chunk.byteOffset, chunk.byteLength))
          }
        })
        res.on('end', () => {
          const total = chunks.reduce((sum, chunk) => sum + chunk.length, 0)
          const body = new Uint8Array(total)
          let offset = 0
          for (const chunk of chunks) {
            body.set(chunk, offset)
            offset += chunk.length
          }
          resolve({ status: res.statusCode ?? 0, contentType: res.headers['content-type'] ?? null, body })
        })
        res.on('error', reject)
      },
    )
    req.on('error', reject)
    if (request.body !== undefined) {
      req.write(request.body)
    }
    req.end()
  })

export const nodeHttpStreamRequest = (request: HttpRequestLike, signal: AbortSignal): Promise<HttpStreamLike> =>
  new Promise((resolve, reject) => {
    const url = new URL(request.url)
    const req = nodeRequest(
      {
        hostname: url.hostname,
        port: url.port,
        path: `${url.pathname}${url.search}`,
        method: request.method,
        headers: request.headers,
      },
      res => {
        async function* chunks(): AsyncGenerator<Uint8Array> {
          for await (const chunk of res) {
            if (ArrayBuffer.isView(chunk)) {
              yield new Uint8Array(chunk.buffer, chunk.byteOffset, chunk.byteLength)
            }
          }
        }
        resolve({
          status: res.statusCode ?? 0,
          contentType: res.headers['content-type'] ?? null,
          body: chunks(),
        })
      },
    )
    const onAbort = () => {
      req.destroy()
      reject(new Error('aborted'))
    }
    if (signal.aborted) {
      onAbort()
      return
    }
    signal.addEventListener('abort', onAbort, { once: true })
    req.on('error', error => {
      if (!signal.aborted) {
        reject(error)
      }
    })
    if (request.body !== undefined) {
      req.write(request.body)
    }
    req.end()
  })
