import type { Invocation } from '@notrecode/kernel/invocation'
import { CurrentInvocation, withInvocation } from '@notrecode/kernel/invocation'
import type { OperationDef } from '@notrecode/kernel/operation'
import { Effect, Stream } from 'effect'
import { KernelClient } from '@notrecode/web-plugin/client'
import type { ClientError } from '@notrecode/web-plugin/client'
import type { DeviceCockpitOperationError } from '../domain/device-errors.ts'
import type { PageHandlerEntry } from '../server/page-handler.ts'
import { answerOperation, makeFakeKernelClient, streamOperation } from '../views/testing/fake-kernel-client.ts'
import type { FakeKernelClient } from '../views/testing/fake-kernel-client.ts'

export const kernelForEntries = (entries: ReadonlyArray<PageHandlerEntry>): FakeKernelClient =>
  makeFakeKernelClient(
    entries.map(entry => {
      if ('invoke' in entry) {
        // oxlint-disable-next-line typescript/no-unsafe-type-assertion -- the handler list is the erased boundary between typed contracts and the fake kernel
        const operation = entry.operation as OperationDef<unknown, unknown, DeviceCockpitOperationError, 'query' | 'mutation'>
        const invoke = entry.invoke
        return answerOperation(operation, input => invoke(input))
      }
      // oxlint-disable-next-line typescript/no-unsafe-type-assertion -- the handler list is the erased boundary between typed contracts and the fake kernel
      const operation = entry.operation as OperationDef<unknown, unknown, DeviceCockpitOperationError, 'stream' | 'subscription'>
      const stream = entry.stream
      return streamOperation(operation, input => stream(input))
    }),
  )

export const invokeAs = <I, O, E>(
  kernel: FakeKernelClient,
  invocation: Invocation,
  operation: OperationDef<I, O, E, 'query' | 'mutation'>,
  input: I,
): Effect.Effect<O, E | ClientError> =>
  withInvocation(invocation)(
    Effect.gen(function* () {
      const client = yield* KernelClient
      return yield* client.invoke(operation, input)
    }),
  ).pipe(Effect.provide(kernel.layer))

export const streamAs = <I, O, E>(
  kernel: FakeKernelClient,
  invocation: Invocation,
  operation: OperationDef<I, O, E, 'stream' | 'subscription'>,
  input: I,
): Stream.Stream<O, E | ClientError> =>
  Stream.unwrap(
    withInvocation(invocation)(
      Effect.gen(function* () {
        const client = yield* KernelClient
        return client.stream(operation, input)
      }),
    ).pipe(Effect.provide(kernel.layer)),
  ).pipe(Stream.provideService(CurrentInvocation, invocation))
