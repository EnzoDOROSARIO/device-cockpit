import type { OperationDef } from '@notrecode/kernel/operation'
import { Schema } from 'effect'
import type { Effect } from 'effect'
import type { DeviceCockpitOperationError } from '../domain/device-errors.ts'
import type { UnaryPageHandlerEntry } from './page-handler.ts'

type UnaryOperation<I, O> = OperationDef<I, O, DeviceCockpitOperationError, 'query' | 'mutation'>

export const agentEntry = <I, O, R = never>(
  operation: UnaryOperation<I, O>,
  run: (input: I) => Effect.Effect<O, DeviceCockpitOperationError, R>,
): UnaryPageHandlerEntry<R> => ({
  kind: 'unary',
  operation,
  invoke: input => run(Schema.decodeUnknownSync(operation.input)(input)),
})
