import { spawnSync } from 'node:child_process'
import { chmodSync, existsSync, mkdirSync, readFileSync, readdirSync, renameSync, rmSync, writeFileSync } from 'node:fs'
import { request as httpRequest } from 'node:http'
import { basename, dirname, join } from 'node:path'
import { Effect } from 'effect'
import type { AgentCommandHost, AgentProcessRequest, AgentProcessResult } from '../server/agent-command-host.ts'
import type { AgentHttp, AgentHttpRequest, AgentHttpResponse } from '../server/agent-commands-real.ts'
import { DeviceOperationFailed } from '../domain/device-errors.ts'

const errorCode = (error: unknown): string | undefined => {
  if (typeof error !== 'object' || error === null || !('code' in error)) {
    return undefined
  }
  return typeof error.code === 'string' ? error.code : undefined
}

export const makeNodeCommandHost = (options: {
  readonly nodePath?: string | undefined
  readonly env?: Readonly<Record<string, string | undefined>> | undefined
  readonly run?: ((request: AgentProcessRequest) => AgentProcessResult) | undefined
}): AgentCommandHost => ({
  nodePath: options.nodePath ?? process.execPath,
  env: options.env ?? process.env,
  readFile: file =>
    Effect.sync(() => {
      try {
        return readFileSync(file, 'utf8')
      } catch {
        return null
      }
    }),
  writeFile: (file, content, mode) =>
    Effect.try({
      try: () => {
        writeFileSync(file, content, { mode })
        chmodSync(file, mode)
      },
      catch: error => new DeviceOperationFailed({ message: `Could not write ${file}: ${String(error)}` }),
    }),
  makeDirectory: (dir, mode) =>
    Effect.try({
      try: () => {
        mkdirSync(dir, { recursive: true, mode })
        chmodSync(dir, mode)
      },
      catch: error => new DeviceOperationFailed({ message: `Could not create ${dir}: ${String(error)}` }),
    }),
  chmod: (file, mode) =>
    Effect.sync(() => {
      try {
        chmodSync(file, mode)
      } catch {
        void 0
      }
    }),
  remove: (file, recursive) =>
    Effect.sync(() => {
      try {
        rmSync(file, { recursive, force: true })
      } catch {
        void 0
      }
    }),
  rename: (from, to) =>
    Effect.try({
      try: () => renameSync(from, to),
      catch: error => new DeviceOperationFailed({ message: `Could not move ${from}: ${String(error)}` }),
    }),
  listDirectory: dir =>
    Effect.sync(() => {
      try {
        return readdirSync(dir)
      } catch {
        return []
      }
    }),
  exists: file => Effect.sync(() => existsSync(file)),
  join: (...parts) => join(...parts),
  dirname: target => dirname(target),
  basename: target => basename(target),
  isProcessAlive: pid => {
    try {
      process.kill(pid, 0)
      return true
    } catch (error) {
      return errorCode(error) === 'EPERM'
    }
  },
  run: request =>
    Effect.sync(() => {
      if (options.run !== undefined) {
        return options.run(request)
      }
      const result = spawnSync(request.command, [...request.args], {
        env: request.env,
        encoding: 'utf8',
        timeout: request.timeoutMs,
        killSignal: 'SIGTERM',
        stdio: 'ignore',
      })
      const timedOut = errorCode(result.error) === 'ETIMEDOUT'
      const spawnError = result.error !== undefined && !timedOut ? result.error.message : null
      return { exitCode: result.status, timedOut, spawnError }
    }),
  randomId: () => globalThis.crypto.randomUUID(),
  now: () => Date.now(),
})

export const makeNodeAgentHttp = (): AgentHttp => (request: AgentHttpRequest) =>
  Effect.tryPromise({
    try: () =>
      new Promise<AgentHttpResponse>((resolve, reject) => {
        const url = new URL(request.url)
        const outgoing = httpRequest(
          {
            hostname: url.hostname,
            port: url.port === '' ? 80 : Number(url.port),
            path: `${url.pathname}${url.search}`,
            method: request.method,
            headers: request.headers === undefined ? undefined : { ...request.headers },
            timeout: Math.max(1, request.timeoutMs),
            agent: false,
          },
          incoming => {
            let body = ''
            incoming.setEncoding('utf8')
            incoming.on('data', chunk => {
              body += String(chunk)
            })
            incoming.on('end', () => {
              resolve({ status: incoming.statusCode ?? 0, body })
            })
          },
        )
        outgoing.on('timeout', () => {
          outgoing.destroy(new Error('timeout'))
        })
        outgoing.on('error', reject)
        if (request.body !== undefined) {
          outgoing.write(request.body)
        }
        outgoing.end()
      }),
    catch: error => new DeviceOperationFailed({ message: `HTTP failed: ${String(error)}` }),
  })
