import { Effect } from 'effect'

export const serveUiFolder = <Options extends object>(options: Options) => Effect.succeed({ _tag: 'serveUiFolder' as const, options })
