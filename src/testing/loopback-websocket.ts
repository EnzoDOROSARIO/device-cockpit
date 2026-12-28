import { createHash, randomBytes } from 'node:crypto'
import http from 'node:http'
import type { IncomingMessage } from 'node:http'
import type { Duplex } from 'node:stream'
import { Effect, Queue, Stream } from 'effect'
import type { Cause } from 'effect'
import { DeviceOperationFailed } from '../domain/device-errors.ts'
import type { DeviceCockpitOperationError } from '../domain/device-errors.ts'
import type { HubSocket } from '../server/device-hub.ts'

const WS_GUID = '258EAFA5-E914-47DA-95CA-C5AB0DC85B11'

const frameBytes = (opcode: number, payload: Uint8Array, masked: boolean): Buffer => {
  const length = payload.length
  const maskLength = masked ? 4 : 0
  const headerLength = length < 126 ? 2 : length < 65_536 ? 4 : 10
  const frame = Buffer.allocUnsafe(headerLength + maskLength + length)
  frame[0] = 0x80 | opcode
  let offset = 2
  if (length < 126) {
    frame[1] = (masked ? 0x80 : 0) | length
  } else if (length < 65_536) {
    frame[1] = (masked ? 0x80 : 0) | 126
    frame.writeUInt16BE(length, 2)
    offset = 4
  } else {
    frame[1] = (masked ? 0x80 : 0) | 127
    frame.writeBigUInt64BE(BigInt(length), 2)
    offset = 10
  }
  if (masked) {
    const mask = randomBytes(4)
    mask.copy(frame, offset)
    offset += 4
    for (let index = 0; index < length; index += 1) {
      frame[offset + index] = (payload[index] ?? 0) ^ (mask[index % 4] ?? 0)
    }
  } else {
    frame.set(payload, offset)
  }
  return frame
}

const closePayload = (code: number): Buffer => {
  const payload = Buffer.allocUnsafe(2)
  payload.writeUInt16BE(code, 0)
  return payload
}

export interface LoopbackServerSocket {
  readonly send: (message: Uint8Array | string) => void
  readonly close: (code?: number) => void
  readonly onMessage: (handler: (message: Uint8Array | string) => void) => void
  readonly onClose: (handler: () => void) => void
  readonly isOpen: () => boolean
}

export const acceptWebSocketUpgrade = (request: IncomingMessage, socket: Duplex, head: Buffer): LoopbackServerSocket => {
  const key = request.headers['sec-websocket-key']
  const accept = createHash('sha1')
    .update(`${Array.isArray(key) ? (key[0] ?? '') : (key ?? '')}${WS_GUID}`)
    .digest('base64')
  socket.write(['HTTP/1.1 101 Switching Protocols', 'Upgrade: websocket', 'Connection: Upgrade', `Sec-WebSocket-Accept: ${accept}`, '', ''].join('\r\n'))
  const messageHandlers = new Set<(message: Uint8Array | string) => void>()
  const closeHandlers = new Set<() => void>()
  let buffer = head.length > 0 ? Buffer.from(head) : Buffer.alloc(0)
  let open = true
  let closedNotified = false

  const notifyClose = () => {
    if (closedNotified) {
      return
    }
    closedNotified = true
    open = false
    for (const handler of closeHandlers) {
      handler()
    }
    closeHandlers.clear()
    messageHandlers.clear()
  }

  const sendFrame = (opcode: number, payload: Uint8Array) => {
    if (!open || socket.destroyed) {
      return
    }
    socket.write(frameBytes(opcode, payload, false))
  }

  const send = (message: Uint8Array | string) => {
    if (typeof message === 'string') {
      sendFrame(0x1, Buffer.from(message, 'utf8'))
    } else {
      sendFrame(0x2, Buffer.from(message.buffer, message.byteOffset, message.byteLength))
    }
  }

  const close = (code = 1000) => {
    if (!open) {
      return
    }
    sendFrame(0x8, closePayload(code))
    open = false
    socket.end()
    notifyClose()
  }

  const process = () => {
    while (buffer.length >= 2) {
      const first = buffer[0] ?? 0
      const second = buffer[1] ?? 0
      const opcode = first & 0x0f
      const masked = (second & 0x80) !== 0
      let length = second & 0x7f
      let offset = 2
      if (length === 126) {
        if (buffer.length < 4) {
          return
        }
        length = buffer.readUInt16BE(2)
        offset = 4
      } else if (length === 127) {
        if (buffer.length < 10) {
          return
        }
        length = Number(buffer.readBigUInt64BE(2))
        offset = 10
      }
      const maskLength = masked ? 4 : 0
      if (buffer.length < offset + maskLength + length) {
        return
      }
      let payload: Buffer
      if (masked) {
        const mask = buffer.subarray(offset, offset + 4)
        offset += 4
        payload = Buffer.allocUnsafe(length)
        for (let index = 0; index < length; index += 1) {
          payload[index] = (buffer[offset + index] ?? 0) ^ (mask[index % 4] ?? 0)
        }
      } else {
        payload = Buffer.from(buffer.subarray(offset, offset + length))
      }
      buffer = buffer.subarray(offset + length)
      if (opcode === 0x8) {
        close()
        return
      }
      if (opcode === 0x9) {
        sendFrame(0xa, payload)
        continue
      }
      if (opcode === 0xa) {
        continue
      }
      if (opcode === 0x1) {
        const text = payload.toString('utf8')
        for (const handler of messageHandlers) {
          handler(text)
        }
      } else if (opcode === 0x2) {
        const bytes = new Uint8Array(payload)
        for (const handler of messageHandlers) {
          handler(bytes)
        }
      }
    }
  }

  socket.on('data', (chunk: Buffer) => {
    buffer = buffer.length === 0 ? Buffer.from(chunk) : Buffer.concat([buffer, chunk])
    process()
  })
  socket.on('close', notifyClose)
  socket.on('error', notifyClose)
  if (buffer.length > 0) {
    process()
  }

  return {
    send,
    close,
    onMessage: handler => {
      if (!open) {
        return
      }
      messageHandlers.add(handler)
    },
    onClose: handler => {
      if (!open) {
        handler()
        return
      }
      closeHandlers.add(handler)
    },
    isOpen: () => open,
  }
}

const headerString = (value: string | ReadonlyArray<string> | undefined): string => (typeof value === 'string' ? value : (value?.[0] ?? ''))

const queueHandlers = <A, E>(queue: Queue.Queue<A, E | Cause.Done>): { readonly onMessage: (message: A) => void; readonly onClose: () => void } => ({
  onMessage: message => {
    Queue.offerUnsafe(queue, message)
  },
  onClose: () => {
    Queue.endUnsafe(queue)
  },
})

export const connectWebSocket = (
  requestPath: string,
  baseUrl: string,
  headers: Readonly<Record<string, string>> = {},
): Effect.Effect<HubSocket, DeviceCockpitOperationError> =>
  Effect.callback<HubSocket, DeviceCockpitOperationError>(resume => {
    const target = new URL(requestPath, baseUrl)
    const key = randomBytes(16).toString('base64')
    let settled = false
    let socketRef: Duplex | null = null
    const request = http.request({
      hostname: target.hostname,
      port: Number(target.port),
      path: `${target.pathname}${target.search}`,
      method: 'GET',
      headers: {
        Connection: 'Upgrade',
        Upgrade: 'websocket',
        'Sec-WebSocket-Key': key,
        'Sec-WebSocket-Version': '13',
        ...headers,
      },
    })

    const failOnce = (message: string) => {
      if (settled) {
        return
      }
      settled = true
      request.destroy()
      resume(Effect.fail(new DeviceOperationFailed({ message })))
    }

    request.on('response', response => {
      failOnce(`WebSocket upgrade answered HTTP ${response.statusCode ?? 0}.`)
    })
    request.on('error', error => failOnce(`WebSocket connection failed: ${error.message}`))
    request.on('upgrade', (response, socket, head) => {
      if (settled) {
        socket.destroy()
        return
      }
      const accept = createHash('sha1').update(`${key}${WS_GUID}`).digest('base64')
      if (headerString(response.headers['sec-websocket-accept']) !== accept) {
        socket.destroy()
        failOnce('WebSocket upgrade returned the wrong accept value.')
        return
      }
      settled = true
      socketRef = socket
      const messageHandlers = new Set<(message: Uint8Array | string) => void>()
      const closeHandlers = new Set<() => void>()
      const pendingMessages: Array<Uint8Array | string> = []
      const deliver = (message: Uint8Array | string) => {
        if (messageHandlers.size === 0) {
          pendingMessages.push(message)
          return
        }
        for (const handler of messageHandlers) {
          handler(message)
        }
      }
      let buffer = head.length > 0 ? Buffer.from(head) : Buffer.alloc(0)
      let open = true
      let notified = false
      const notifyClose = () => {
        if (notified) {
          return
        }
        notified = true
        open = false
        for (const handler of closeHandlers) {
          handler()
        }
        closeHandlers.clear()
        messageHandlers.clear()
      }
      const sendFrame = (opcode: number, payload: Uint8Array) => {
        if (!open || socket.destroyed) {
          return
        }
        socket.write(frameBytes(opcode, payload, true))
      }
      const socketObject: HubSocket = {
        send: message =>
          Effect.gen(function* () {
            if (!open || socket.destroyed) {
              return yield* Effect.fail(new DeviceOperationFailed({ message: 'The WebSocket is closed.' }))
            }
            if (typeof message === 'string') {
              sendFrame(0x1, Buffer.from(message, 'utf8'))
            } else {
              sendFrame(0x2, Buffer.from(message.buffer, message.byteOffset, message.byteLength))
            }
          }),
        messages: Stream.callback<Uint8Array | string, DeviceCockpitOperationError>(queue =>
          Effect.acquireRelease(
            Effect.sync(() => {
              const { onMessage, onClose } = queueHandlers(queue)
              messageHandlers.add(onMessage)
              closeHandlers.add(onClose)
              for (const pending of pendingMessages.splice(0)) {
                onMessage(pending)
              }
              if (!open) {
                Queue.endUnsafe(queue)
              }
              return { onMessage, onClose }
            }),
            handlers =>
              Effect.sync(() => {
                messageHandlers.delete(handlers.onMessage)
                closeHandlers.delete(handlers.onClose)
              }),
          ).pipe(Effect.asVoid),
        ),
        close: Effect.sync(() => {
          if (!open) {
            return
          }
          sendFrame(0x8, closePayload(1000))
          open = false
          socket.end()
          socket.destroy()
          notifyClose()
        }),
      }
      const process = () => {
        while (buffer.length >= 2) {
          const first = buffer[0] ?? 0
          const second = buffer[1] ?? 0
          const opcode = first & 0x0f
          const masked = (second & 0x80) !== 0
          let length = second & 0x7f
          let offset = 2
          if (length === 126) {
            if (buffer.length < 4) {
              return
            }
            length = buffer.readUInt16BE(2)
            offset = 4
          } else if (length === 127) {
            if (buffer.length < 10) {
              return
            }
            length = Number(buffer.readBigUInt64BE(2))
            offset = 10
          }
          const maskLength = masked ? 4 : 0
          if (buffer.length < offset + maskLength + length) {
            return
          }
          let payload: Buffer
          if (masked) {
            const mask = buffer.subarray(offset, offset + 4)
            offset += 4
            payload = Buffer.allocUnsafe(length)
            for (let index = 0; index < length; index += 1) {
              payload[index] = (buffer[offset + index] ?? 0) ^ (mask[index % 4] ?? 0)
            }
          } else {
            payload = Buffer.from(buffer.subarray(offset, offset + length))
          }
          buffer = buffer.subarray(offset + length)
          if (opcode === 0x8) {
            open = false
            socket.end()
            socket.destroy()
            notifyClose()
            return
          }
          if (opcode === 0x9) {
            sendFrame(0xa, payload)
            continue
          }
          if (opcode === 0xa) {
            continue
          }
          if (opcode === 0x1) {
            deliver(payload.toString('utf8'))
          } else if (opcode === 0x2) {
            deliver(new Uint8Array(payload))
          }
        }
      }
      socket.on('data', (chunk: Buffer) => {
        buffer = buffer.length === 0 ? Buffer.from(chunk) : Buffer.concat([buffer, chunk])
        process()
      })
      socket.on('close', notifyClose)
      socket.on('error', notifyClose)
      if (buffer.length > 0) {
        process()
      }
      resume(Effect.succeed(socketObject))
    })
    request.end()

    return Effect.sync(() => {
      if (!settled) {
        request.destroy()
      } else if (socketRef !== null && !socketRef.destroyed) {
        socketRef.destroy()
      }
    })
  })
