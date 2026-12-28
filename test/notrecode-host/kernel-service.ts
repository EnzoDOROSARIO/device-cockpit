import { Context } from 'effect'
import type { Effect, Schema } from 'effect'
import type { WireError } from '@notrecode/kernel/errors'

export interface KernelShape {
  readonly invokeEncoded: (operationId: string, input: unknown) => Effect.Effect<Schema.Json, WireError>
}

export class Kernel extends Context.Service<Kernel, KernelShape>()('notrecode/Kernel') {}
