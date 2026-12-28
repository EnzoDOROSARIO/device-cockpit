import { Context, Effect } from 'effect'

export interface Participant {
  readonly id: string
  readonly kind: string
  readonly installation?: string
  readonly onBehalfOf?: Participant
}

export interface ScopeChain {
  readonly thread?: string
  readonly [level: string]: string | undefined
}

export interface Invocation {
  readonly participant: Participant
  readonly scope: ScopeChain
  readonly correlationId: string
  readonly channel?: string
}

const localParticipant: Participant = { id: 'local', kind: 'human' }

export const CurrentInvocation = Context.Reference<Invocation>('notrecode/CurrentInvocation', {
  defaultValue: () => ({ participant: localParticipant, scope: {}, correlationId: 'local' }),
})

export class Participants {
  static readonly actsAsPerson = (participant: Participant): boolean => participant.kind === 'human' && participant.onBehalfOf === undefined
}

export const callerIsPerson: Effect.Effect<boolean> = Effect.map(CurrentInvocation, invocation => Participants.actsAsPerson(invocation.participant))

export const withInvocation =
  (invocation: Invocation) =>
  <A, E, R>(effect: Effect.Effect<A, E, R>): Effect.Effect<A, E, R> =>
    Effect.provideService(effect, CurrentInvocation, invocation)
