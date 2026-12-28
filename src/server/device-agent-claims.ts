import { Effect, Ref } from 'effect'
import type { AgentCommandBinding } from '../domain/device-agent.ts'
import type { DeviceSession } from '../domain/device-state.ts'

export interface AgentClaimRecord {
  readonly binding: AgentCommandBinding
}

export interface DeviceAgentClaimsShape {
  readonly get: (threadId: string, deviceId: string) => Effect.Effect<AgentClaimRecord | undefined>
  readonly set: (record: AgentClaimRecord) => Effect.Effect<void>
  readonly remove: (threadId: string, deviceId: string) => Effect.Effect<void>
  readonly forDevice: (deviceId: string) => Effect.Effect<ReadonlyArray<AgentClaimRecord>>
  readonly prune: (sessions: ReadonlyArray<DeviceSession>) => Effect.Effect<void>
}

const claimKey = (threadId: string, deviceId: string): string => `${threadId}\u0000${deviceId}`

export const makeDeviceAgentClaims: Effect.Effect<DeviceAgentClaimsShape> = Effect.gen(function* () {
  const claims = yield* Ref.make<ReadonlyMap<string, AgentClaimRecord>>(new Map())

  const remove = (threadId: string, deviceId: string): Effect.Effect<void> =>
    Ref.update(claims, current => {
      const next = new Map(current)
      next.delete(claimKey(threadId, deviceId))
      return next
    })

  return {
    get: (threadId, deviceId) => Effect.map(Ref.get(claims), current => current.get(claimKey(threadId, deviceId))),
    set: record => Ref.update(claims, current => new Map(current).set(claimKey(record.binding.threadId, record.binding.deviceId), record)),
    remove,
    forDevice: deviceId => Effect.map(Ref.get(claims), current => [...current.values()].filter(record => record.binding.deviceId === deviceId)),
    prune: sessions =>
      Ref.update(claims, current => {
        const live = new Set(sessions.map(session => claimKey(session.threadId, session.deviceId)))
        return new Map([...current.entries()].filter(([key]) => live.has(key)))
      }),
  }
})
