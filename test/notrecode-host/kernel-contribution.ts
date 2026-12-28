export const contribute = <Operation extends { readonly id: string }>(operation: Operation) => ({
  impl: <Spec>(spec: Spec) => ({ _tag: 'impl' as const, operation, spec }),
  observe: <Spec>(spec: Spec) => ({ _tag: 'observe' as const, operation, spec }),
  finalize: <Spec>(spec: Spec) => ({ _tag: 'finalize' as const, operation, spec }),
})
