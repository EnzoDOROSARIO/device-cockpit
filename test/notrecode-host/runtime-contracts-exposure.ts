export const exposeTools = <Options extends object>(options: Options) => ({ _tag: 'exposeTools' as const, options })
