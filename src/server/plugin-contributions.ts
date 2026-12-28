import { contribute } from '@notrecode/kernel/contribution'
import type { Contribution } from '@notrecode/kernel/contribution'
import type { OperationDef } from '@notrecode/kernel/operation'
import type { DeviceCockpitOperationError } from '../domain/device-errors.ts'
import type { PageHandlerEntry } from './page-handler.ts'

type UnaryOperation = OperationDef<unknown, unknown, DeviceCockpitOperationError, 'query' | 'mutation'>
type StreamingOperation = OperationDef<unknown, unknown, DeviceCockpitOperationError, 'stream' | 'subscription'>

export const pageContributions = (entries: ReadonlyArray<PageHandlerEntry>): ReadonlyArray<Contribution> =>
  entries.map(entry => {
    if ('invoke' in entry) {
      // oxlint-disable-next-line typescript/no-unsafe-type-assertion -- the handler list is the erased boundary between typed contracts and the kernel
      const operation = entry.operation as UnaryOperation
      const invoke = entry.invoke
      return contribute(operation).impl({
        name: 'device-cockpit',
        run: input => invoke(input),
      })
    }
    // oxlint-disable-next-line typescript/no-unsafe-type-assertion -- the handler list is the erased boundary between typed contracts and the kernel
    const operation = entry.operation as StreamingOperation
    const stream = entry.stream
    return contribute(operation).impl({
      name: 'device-cockpit',
      run: input => stream(input),
    })
  })
