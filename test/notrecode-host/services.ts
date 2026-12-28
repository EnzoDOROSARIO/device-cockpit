import { Context } from 'effect'

export interface RuntimeConfigShape {
  readonly home: string
  readonly project: string | null
  readonly dataDir: string
  readonly sqlite: string
  readonly approvals: { readonly mode: string }
}

export class RuntimeConfig extends Context.Service<RuntimeConfig, RuntimeConfigShape>()('notrecode/runtime/RuntimeConfig') {}

export interface PluginControlShape {
  readonly home: string
  readonly project: string | null
}

export class PluginControl extends Context.Service<PluginControl, PluginControlShape>()('notrecode/runtime/PluginControl') {}
