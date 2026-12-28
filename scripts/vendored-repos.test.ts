import { execFileSync } from 'node:child_process'
import { mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from '@effect/vitest'
import { Schema } from 'effect'
import { deviceCockpitPluginId } from '../src/domain/device-cockpit-identity.ts'

const root = fileURLToPath(new URL('..', import.meta.url))

const PackageJson = Schema.Struct({ devDependencies: Schema.Record(Schema.String, Schema.String) })
const devDependencies = Schema.decodeUnknownSync(PackageJson)(JSON.parse(readFileSync(`${root}package.json`, 'utf8'))).devDependencies

/**
 * The vendored reference copies and the upstream split each one was taken from. `tree` is the git tree hash of the
 * subtree in the source commit: a local edit, addition or deletion changes it.
 */
const VENDORED = {
  'repos/effect': {
    split: '41ae3ce37fa43400c9ec758dfaaaa07ee7708e82',
    tree: '461adfd29c2096cd27c1c6b99638c05797718014',
  },
  'repos/effect-ui': {
    split: '4d6d7ec50244582eaf334d40aa6d17afeb5369c6',
    tree: 'a54d91d53f5663cc6e0c240bfda0905e4a4db264',
  },
} as const

/** The git tree hash of every file under `prefix`, computed in a throwaway bare repository from the working tree. */
const treeOf = (prefix: string): string => {
  const dir = mkdtempSync(join(tmpdir(), `${deviceCockpitPluginId}-tree-`))
  try {
    const gitDir = join(dir, 'repo.git')
    const index = join(dir, 'index')
    const env = { ...process.env, GIT_DIR: gitDir, GIT_WORK_TREE: root, GIT_INDEX_FILE: index }
    execFileSync('git', ['init', '--bare', '--quiet', gitDir])
    execFileSync('git', ['add', '-f', '--', prefix], { cwd: root, env })
    const whole = execFileSync('git', ['write-tree'], { cwd: root, env, encoding: 'utf8' }).trim()
    return execFileSync('git', ['rev-parse', `${whole}:${prefix}`], { cwd: root, env, encoding: 'utf8' }).trim()
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
}

/**
 * repos/ holds read-only reference copies of the libraries package.json installs, at the same versions. Move a copy
 * only with its dependency: bump package.json, then replace the copy with the matching upstream tree.
 */
describe('vendored repositories', () => {
  it('pins repos/effect to the effect version package.json installs', () => {
    const vendored = Schema.decodeUnknownSync(Schema.Struct({ version: Schema.String }))(
      JSON.parse(readFileSync(`${root}repos/effect/packages/effect/package.json`, 'utf8')),
    ).version
    const installed = devDependencies['effect']
    expect(vendored, `repos/effect is effect@${vendored}, package.json installs ${installed}`).toBe(installed)
  })

  it('pins repos/effect-ui to the @effect/ui commit package.json installs', () => {
    const installed = /@([0-9a-f]{7,40})$/u.exec(devDependencies['@effect/ui'] ?? '')?.[1] ?? ''
    const { split } = VENDORED['repos/effect-ui']
    expect(split.startsWith(installed) && installed !== '', `repos/effect-ui is ${split.slice(0, 7)}, package.json installs @effect/ui@${installed}`).toBe(true)
  })

  it.each(['repos/effect', 'repos/effect-ui'] as const)(
    'keeps %s exactly as its vendor commit wrote it: never edit it',
    prefix => {
      const { split, tree } = VENDORED[prefix]
      expect(treeOf(prefix), `${prefix} differs from its vendor commit ${split.slice(0, 9)}: revert the edit`).toBe(tree)
    },
    60_000,
  )
})
