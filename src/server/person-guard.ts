import { CurrentInvocation, callerIsPerson } from '@notrecode/kernel/invocation'
import { Effect, Stream } from 'effect'
import type { DeviceCockpitPersonOnly } from '../domain/device-errors.ts'
import { personOnlyError } from '../domain/device-errors.ts'

export const requirePerson: Effect.Effect<void, DeviceCockpitPersonOnly> = Effect.gen(function* () {
  if (yield* callerIsPerson) {
    return
  }
  return yield* personOnlyError()
})

export const requirePersonOrService: Effect.Effect<void, DeviceCockpitPersonOnly> = Effect.gen(function* () {
  const invocation = yield* CurrentInvocation
  if (invocation.participant.kind === 'service') {
    return
  }
  if (yield* callerIsPerson) {
    return
  }
  return yield* personOnlyError()
})

export const guardPerson = <A, E, R>(effect: Effect.Effect<A, E, R>): Effect.Effect<A, E | DeviceCockpitPersonOnly, R> =>
  Effect.gen(function* () {
    yield* requirePerson
    return yield* effect
  })

export const guardPersonOrService = <A, E, R>(effect: Effect.Effect<A, E, R>): Effect.Effect<A, E | DeviceCockpitPersonOnly, R> =>
  Effect.gen(function* () {
    yield* requirePersonOrService
    return yield* effect
  })

export const guardPersonStream = <A, E, R>(stream: Stream.Stream<A, E, R>): Stream.Stream<A, E | DeviceCockpitPersonOnly, R> =>
  Stream.unwrap(Effect.map(requirePerson, () => stream))

export const guardPersonOrServiceStream = <A, E, R>(stream: Stream.Stream<A, E, R>): Stream.Stream<A, E | DeviceCockpitPersonOnly, R> =>
  Stream.unwrap(Effect.map(requirePersonOrService, () => stream))
