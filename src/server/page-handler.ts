import type { AnyOperation, OperationDef } from '@notrecode/kernel/operation'
import { Schema } from 'effect'
import type { Effect, Stream } from 'effect'
import type { DeviceCockpitOperationError } from '../domain/device-errors.ts'
import { guardPerson, guardPersonOrServiceStream, guardPersonStream } from './person-guard.ts'

export interface UnaryPageHandlerEntry {
  readonly operation: AnyOperation
  readonly invoke: (input: unknown) => Effect.Effect<unknown, DeviceCockpitOperationError, never>
}

export interface StreamPageHandlerEntry {
  readonly operation: AnyOperation
  readonly stream: (input: unknown) => Stream.Stream<unknown, DeviceCockpitOperationError, never>
}

export type PageHandlerEntry = UnaryPageHandlerEntry | StreamPageHandlerEntry

type UnaryOperation<I, O> = OperationDef<I, O, DeviceCockpitOperationError, 'query' | 'mutation'>
type StreamingOperation<I, O> = OperationDef<I, O, DeviceCockpitOperationError, 'stream' | 'subscription'>

export const unaryEntry = <I, O>(operation: UnaryOperation<I, O>, run: (input: I) => Effect.Effect<O, DeviceCockpitOperationError>): UnaryPageHandlerEntry => ({
  operation,
  invoke: input => guardPerson(run(Schema.decodeUnknownSync(operation.input)(input))),
})

export const streamEntry = <I, O>(
  operation: StreamingOperation<I, O>,
  run: (input: I) => Stream.Stream<O, DeviceCockpitOperationError>,
): StreamPageHandlerEntry => ({
  operation,
  stream: input => guardPersonStream(run(Schema.decodeUnknownSync(operation.input)(input))),
})

export const serviceStreamEntry = <I, O>(
  operation: StreamingOperation<I, O>,
  run: (input: I) => Stream.Stream<O, DeviceCockpitOperationError>,
): StreamPageHandlerEntry => ({
  operation,
  stream: input => guardPersonOrServiceStream(run(Schema.decodeUnknownSync(operation.input)(input))),
})
