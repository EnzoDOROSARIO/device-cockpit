import { fileURLToPath } from 'node:url'
import { build } from 'vite'
import type { Plugin } from 'vite'
import { yumcssExtractVite } from 'yumcss/vite'
import { deviceCockpitPluginId } from '../src/domain/device-cockpit-identity.ts'
import { css } from '../src/views/design/css.ts'
import { IMPORT_CLAUSE, isLent, LENT_GLOBAL, PAGE_OWNED, unlent, UNLENT_HINT } from './lent-modules.ts'

interface IslandEntry {
  readonly entry: string
  readonly name: string
}

const ISLANDS: ReadonlyArray<IslandEntry> = [
  { entry: 'src/views/device/device-panel.ts', name: 'device-panel' },
  { entry: 'src/views/device/device-header.ts', name: 'device-header' },
  { entry: 'src/views/device/device-listener.ts', name: 'device-listener' },
  { entry: 'src/views/device/live-preview.ts', name: 'live-preview' },
]

const ENTRY_PREFIX = `\0${deviceCockpitPluginId}-island:`

const destructuringPatternOfClause = (named: string) =>
  `{${named
    .split(',')
    .map(binding => binding.trim())
    .filter(binding => binding !== '')
    .map(binding => binding.replace(/^(\S+)\s+as\s+(\S+)$/u, '$1: $2'))
    .join(', ')}}`

const load = (specifier: string) => `(await globalThis.${LENT_GLOBAL}.load(${specifier}))`

const rewriteLentImports = (code: string): string =>
  code
    .replaceAll(/\bimport\s*\*\s*as\s+([\w$]+)\s*from\s*(["'][^"']+["'])\s*;?/gu, (all, name: string, specifier: string) =>
      isLent(specifier.slice(1, -1)) ? `const ${name} = ${load(specifier)};` : all,
    )
    .replaceAll(/\bimport\s*([\w$]+)\s*,\s*\{([^}]*)\}\s*from\s*(["'][^"']+["'])\s*;?/gu, (all, name: string, named: string, specifier: string) =>
      isLent(specifier.slice(1, -1))
        ? `const { default: ${name}, ...${name}$named } = ${load(specifier)}; const ${destructuringPatternOfClause(named)} = { ...${name}$named };`
        : all,
    )
    .replaceAll(/\bimport\s*\{([^}]*)\}\s*from\s*(["'][^"']+["'])\s*;?/gu, (all, named: string, specifier: string) =>
      isLent(specifier.slice(1, -1)) ? `const ${destructuringPatternOfClause(named)} = ${load(specifier)};` : all,
    )
    .replaceAll(/\bimport\s+([\w$]+)\s+from\s*(["'][^"']+["'])\s*;?/gu, (all, name: string, specifier: string) =>
      isLent(specifier.slice(1, -1)) ? `const ${name} = ${load(specifier)}.default;` : all,
    )
    .replaceAll(/\bimport\s*(["'][^"']+["'])\s*;?/gu, (all, specifier: string) => (isLent(specifier.slice(1, -1)) ? `${load(specifier)};` : all))
    .replaceAll(/\bimport\s*\(\s*(["'][^"']+["'])\s*\)/gu, (all, specifier: string) =>
      isLent(specifier.slice(1, -1)) ? `globalThis.${LENT_GLOBAL}.load(${specifier})` : all,
    )

const lentImportCount = (code: string): number => [...code.matchAll(/\bfrom\s*["']([^"']+)["']/gu)].filter(match => isLent(match[1] ?? '')).length

const lendFromPage = (): Plugin => ({
  name: `${deviceCockpitPluginId}-island-lend`,
  enforce: 'pre',
  resolveId(source, importer) {
    if (isLent(source)) {
      return { id: source, external: true }
    }
    if (PAGE_OWNED.test(source)) {
      this.error(
        `${importer ?? 'the island'} imports ${source}, which the NOTREcode page does not lend: bundling it would run a second copy beside the page's. ${UNLENT_HINT}`,
      )
    }
    return null
  },
  transform(code, id) {
    if (id.includes('/node_modules/')) {
      return null
    }
    const refused = unlent(code)
    if (refused.length > 0) {
      this.error(`${id} imports ${refused.join(', ')}, which the NOTREcode page does not lend to plugin islands. ${UNLENT_HINT}`)
    }
    return null
  },
  renderChunk(code, chunk) {
    const read = [...code.matchAll(IMPORT_CLAUSE)].filter(match => isLent(match[2] ?? '')).length
    if (read !== lentImportCount(code)) {
      this.error(`${chunk.fileName}: ${lentImportCount(code) - read} of its imports of lent modules could not be read, so they cannot be checked`)
    }
    const refused = unlent(code)
    if (refused.length > 0) {
      this.error(`${chunk.fileName} would read ${refused.join(', ')} from the NOTREcode page, which does not lend it to plugin islands. ${UNLENT_HINT}`)
    }
    return { code: rewriteLentImports(code), map: null }
  },
})

const ATOM_CLASS_SELECTOR_RULE = /^(?:@(?:media|supports|container)[^{]*\{)?\./u

/** Keeps the island's own atoms: the preset's `:root` tokens and globals are the page's, and must not override them. */
const atomsOnly = (): Plugin => ({
  name: `${deviceCockpitPluginId}-island-atoms`,
  enforce: 'post',
  generateBundle: {
    order: 'post',
    handler: (_options, bundle) => {
      for (const output of Object.values(bundle)) {
        if (output.type !== 'asset' || !output.fileName.endsWith('.css')) {
          continue
        }
        const text = typeof output.source === 'string' ? output.source : new TextDecoder().decode(output.source)
        output.source = `${text
          .split('\n')
          .filter(line => ATOM_CLASS_SELECTOR_RULE.test(line))
          .join('\n')}\n`
      }
    },
  },
})

const islandEntry = (island: IslandEntry, file: string): Plugin => ({
  name: `${deviceCockpitPluginId}-island-entry`,
  enforce: 'pre',
  resolveId: source => (source === `${ENTRY_PREFIX}${island.name}` ? source : null),
  load: id => (id === `${ENTRY_PREFIX}${island.name}` ? `import 'yumcss:css'\nexport { default } from ${JSON.stringify(file)}\n` : null),
})

const root = fileURLToPath(new URL('..', import.meta.url))
const outDir = `${root}src/ui`
const watch = process.argv.includes('--watch')

for (const island of ISLANDS) {
  await build({
    root,
    configFile: false,
    logLevel: 'warn',
    mode: 'production',
    plugins: [
      lendFromPage(),
      islandEntry(island, `${root}${island.entry}`),
      yumcssExtractVite(css, { root, include: [/[\\/]src[\\/]/], exclude: [/[\\/]repos[\\/]/] }),
      atomsOnly(),
    ],
    build: {
      outDir,
      emptyOutDir: false,
      cssCodeSplit: false,
      copyPublicDir: false,
      watch: watch ? {} : null,
      rolldownOptions: {
        input: { [island.name]: `${ENTRY_PREFIX}${island.name}` },
        preserveEntrySignatures: 'strict',
        treeshake: { propertyReadSideEffects: false },
        output: { format: 'es', entryFileNames: '[name].js', assetFileNames: `${island.name}[extname]`, codeSplitting: false },
      },
    },
  })
  if (!watch) {
    process.stdout.write(`built src/ui/${island.name}.js and src/ui/${island.name}.css\n`)
  }
}
