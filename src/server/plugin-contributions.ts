import { contribute } from '@notrecode/kernel/contribution'
import type { Contribution } from '@notrecode/kernel/contribution'
import type { PageHandlerEntry } from './page-handler.ts'

export const pageContributions = (entries: ReadonlyArray<PageHandlerEntry>): ReadonlyArray<Contribution> =>
  entries.map(entry => {
    if (entry.kind === 'unary') {
      return contribute(entry.operation).impl({
        name: 'device-cockpit',
        run: input => entry.invoke(input),
      })
    }
    return contribute(entry.operation).impl({
      name: 'device-cockpit',
      run: input => entry.stream(input),
    })
  })
