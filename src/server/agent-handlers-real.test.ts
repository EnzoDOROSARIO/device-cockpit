import { createHash } from 'node:crypto'
import { copyFileSync, existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { createServer } from 'node:http'
import type { Server } from 'node:http'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from '@effect/vitest'
import { Kernel } from '@notrecode/kernel/kernel-service'
import type { KernelShape } from '@notrecode/kernel/kernel-service'
import type { WireError } from '@notrecode/kernel/errors'
import { Effect, FileSystem, Layer } from 'effect'
import { deviceClose, deviceOpen } from '../contracts/device-agent-operations.ts'
import type { DeviceCockpitOperationError } from '../domain/device-errors.ts'
import { asDeviceId } from '../domain/device-values.ts'
import type { FakeDeviceServiceShape } from '../testing/fake-device-service.ts'
import { makeFakeDeviceService } from '../testing/fake-device-service.ts'
import { nodeFileSystem } from '../../test/node-platform.ts'
import { agentInvocation } from '../testing/test-invocations.ts'
import { invokeAs, kernelForEntries } from '../testing/handler-kernel.ts'
import { makeNodeAgentHttp, makeNodeCommandHost } from '../testing/node-agent-host.ts'
import { makeAgentCommands } from './agent-commands-real.ts'
import type { AgentCommandsShape } from './agent-commands.ts'
import type { DeviceServiceShape } from './device-service.ts'
import { deviceAgentHandlerEntries } from './handlers/index.ts'

const fixture = fileURLToPath(new URL('../testing/fixtures/fake-agent-device.mjs', import.meta.url))
const fixtureSha256 = createHash('sha256').update(readFileSync(fixture)).digest('hex')

interface FakeDaemon {
  readonly port: number
  readonly close: () => Promise<void>
}

const startFakeDaemon = (): Promise<FakeDaemon> =>
  new Promise((resolve, reject) => {
    const server: Server = createServer((request, response) => {
      request.resume()
      request.on('end', () => {
        if (request.url === '/health') {
          response.writeHead(200, { 'content-type': 'application/json' })
          response.end(JSON.stringify({ service: 'agent-device-daemon', version: '0.22.0' }))
          return
        }
        if (request.url === '/rpc') {
          response.writeHead(200, { 'content-type': 'application/json' })
          response.end(JSON.stringify({ jsonrpc: '2.0', id: null, result: { ok: true, data: {} } }))
          return
        }
        response.writeHead(404)
        response.end('not found')
      })
    })
    server.on('error', reject)
    server.listen(0, '127.0.0.1', () => {
      const address = server.address()
      const port = typeof address === 'object' && address !== null ? address.port : 0
      let closed = false
      resolve({
        port,
        close: () => {
          if (closed) {
            return Promise.resolve()
          }
          closed = true
          return new Promise<void>(done => {
            server.closeAllConnections()
            server.close(() => done())
          })
        },
      })
    })
  })

const hostFailure = (): Effect.Effect<never, WireError> => Effect.fail({ _tag: 'OperationFailed', message: 'unexpected host call' })

const hostKernel: KernelShape = {
  invokeEncoded: () => hostFailure(),
}

const hostLayer = Layer.succeed(Kernel, hostKernel)

const wrapService = (service: FakeDeviceServiceShape, commands: AgentCommandsShape): DeviceServiceShape => ({
  ...service,
  agentCommands: commands,
  close: input =>
    Effect.gen(function* () {
      const before = yield* service.state
      const matches = before.sessions.filter(
        session =>
          session.threadId === input.threadId && (input.deviceId === undefined || session.deviceId === input.deviceId || session.openedAs === input.deviceId),
      )
      const result = yield* service.close(input)
      if (input.shutdown === true) {
        for (const deviceId of new Set(matches.map(session => session.deviceId))) {
          yield* commands.endForDevice(deviceId)
        }
      } else {
        for (const session of matches) {
          yield* commands.endForSession(session.threadId, session.deviceId)
        }
      }
      return result
    }),
  saveSettings: patch =>
    Effect.gen(function* () {
      const previous = yield* service.readSettings
      const next = yield* service.saveSettings(patch)
      const projectRevoked = Object.entries(next.projectAgentAccess).some(([project, allowed]) => previous.projectAgentAccess[project] === true && !allowed)
      if ((previous.useDevices && !next.useDevices) || (previous.agentAccess && !next.agentAccess) || projectRevoked) {
        yield* commands.endAll
      }
      return next
    }),
})

const withRealAgentCommands = <A, E>(
  body: (context: {
    readonly service: DeviceServiceShape
    readonly commands: AgentCommandsShape
    readonly kernel: ReturnType<typeof kernelForEntries>
  }) => Effect.Effect<A, E>,
): Effect.Effect<A, E | DeviceCockpitOperationError> => {
  const dir = mkdtempSync(join(tmpdir(), 'agent-handlers-real-'))
  const entryPath = join(dir, 'fake-agent-device.mjs')
  copyFileSync(fixture, entryPath)
  const logPath = join(dir, 'fake-agent.jsonl')
  let daemon: FakeDaemon | null = null
  return Effect.gen(function* () {
    daemon = yield* Effect.promise(() => startFakeDaemon())
    const env = {
      PATH: process.env['PATH'] ?? '/usr/bin:/bin',
      HOME: process.env['HOME'] ?? '/tmp',
      TMPDIR: process.env['TMPDIR'] ?? '/tmp',
      FAKE_AGENT_DEVICE_LOG: logPath,
      FAKE_AGENT_DAEMON_PORT: String(daemon.port),
      FAKE_AGENT_DAEMON_TOKEN: 'secret-token-123',
      FAKE_AGENT_DAEMON_PID: String(process.pid),
    }
    const commands = yield* makeAgentCommands(makeNodeCommandHost({ env }), {
      dataDir: dir,
      agentEntryPath: Effect.succeed(entryPath),
      env,
      http: makeNodeAgentHttp(),
      recordedIosHelperSha256: fixtureSha256,
      timeouts: {
        daemonStartMs: 3000,
        pollMs: 5,
        healthMs: 500,
        rpcMs: 1000,
        daemonStopMs: 2000,
        startupCloseMs: 500,
      },
    })
    const fake = yield* makeFakeDeviceService()
    yield* fake.saveSettings({ useDevices: true, agentAccess: true })
    const service = wrapService(fake, commands)
    const entries = yield* deviceAgentHandlerEntries(service).pipe(Effect.provideService(FileSystem.FileSystem, nodeFileSystem))
    const hosted = entries.map(entry => ({
      ...entry,
      invoke: (input: unknown) => entry.invoke(input).pipe(Effect.provide(hostLayer)),
    }))
    return yield* body({ service, commands, kernel: kernelForEntries(hosted) })
  }).pipe(
    Effect.ensuring(
      Effect.promise(async () => {
        if (daemon !== null) {
          await daemon.close()
        }
        rmSync(dir, { recursive: true, force: true })
      }),
    ),
  )
}

const thread = 'thread-1'
const project = '/work/project-a'
const iosPhone = asDeviceId('fake-ios-phone')
const invocation = { ...agentInvocation(thread), scope: { ...agentInvocation(thread).scope, project } }

describe('agent device operations with real agent commands', () => {
  it.effect('answers a command file that exists, keeps it on reopen, and removes it on close and after access is off', () =>
    withRealAgentCommands(({ service, commands, kernel }) =>
      Effect.gen(function* () {
        const open = (input: { readonly deviceId?: typeof iosPhone }) => invokeAs(kernel, invocation, deviceOpen, input)
        const close = (input: { readonly deviceId?: typeof iosPhone }) => invokeAs(kernel, invocation, deviceClose, input)
        const first = yield* open({ deviceId: iosPhone })
        expect(existsSync(first.command)).toBe(true)
        expect(first.guide).toContain(first.command)
        expect((yield* commands.active).map(binding => binding.command)).toEqual([first.command])

        const again = yield* open({ deviceId: iosPhone })
        expect(again.command).toBe(first.command)
        expect(existsSync(first.command)).toBe(true)
        expect((yield* commands.active).map(binding => binding.command)).toEqual([first.command])

        const closed = yield* close({ deviceId: iosPhone })
        expect(closed.closedSessions).toBe(1)
        expect(existsSync(first.command)).toBe(false)
        expect(yield* commands.active).toEqual([])

        const reopened = yield* open({ deviceId: iosPhone })
        expect(existsSync(reopened.command)).toBe(true)
        yield* service.saveSettings({ agentAccess: false })
        expect(existsSync(reopened.command)).toBe(false)
        expect(yield* commands.active).toEqual([])
        expect((yield* service.state).sessions).toHaveLength(1)

        yield* service.saveSettings({ agentAccess: true })
        const fresh = yield* open({ deviceId: iosPhone })
        expect(existsSync(fresh.command)).toBe(true)
        expect((yield* commands.active).map(binding => binding.command)).toEqual([fresh.command])
      }),
    ),
  )
})
