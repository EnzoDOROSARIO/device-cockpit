import { contribute } from '@notrecode/kernel/contribution'
import { defineOperation } from '@notrecode/kernel/operation'
import { whenLoaded } from '@notrecode/kernel/when-loaded'
import { Effect, Schema } from 'effect'
import type { AgentCommandsShape } from './agent-commands.ts'

const threadsArchiveObserved = defineOperation({
  id: 'threads.archive',
  kind: 'mutation',
  input: Schema.Struct({ thread: Schema.String }),
  output: Schema.Struct({ id: Schema.String }),
})

const threadsPurgeObserved = defineOperation({
  id: 'threads.purge',
  kind: 'mutation',
  input: Schema.Struct({ threads: Schema.Array(Schema.String), confirm: Schema.optionalKey(Schema.Boolean) }),
  output: Schema.Struct({ purged: Schema.Array(Schema.String) }),
})

export const threadCleanupContributions = (agentCommands: AgentCommandsShape) => [
  whenLoaded(
    contribute(threadsArchiveObserved).observe({
      name: 'end-archived-thread-agent-commands',
      tap: event => (event._tag === 'Succeeded' ? agentCommands.endForThread(event.output.id).pipe(Effect.ignore) : Effect.void),
    }),
  ),
  whenLoaded(
    contribute(threadsPurgeObserved).observe({
      name: 'end-purged-thread-agent-commands',
      tap: event =>
        event._tag === 'Succeeded'
          ? Effect.forEach(event.output.purged, threadId => agentCommands.endForThread(threadId), { discard: true }).pipe(Effect.ignore)
          : Effect.void,
    }),
  ),
]
