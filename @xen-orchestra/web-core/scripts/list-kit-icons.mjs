#!/usr/bin/env node

// Lists the Font Awesome icons used by the code, to know which icons the kit must contain.
//
// Usage: list-kit-icons.mjs [--kit path/to/icons.json] [git-ref...]
//
// Scans the working tree, or the given git refs (e.g. `master vmk-master`) to list the icons needed by all of them.
// Prints the used icons by style, then the ones missing from the kit and the ones it contains that nothing uses.
// Detects both the kit namespaces (`solid.faServer`) and the `@fortawesome/free-*-svg-icons` imports of branches not
// migrated to the kit yet.
//
// --kit: kit metadata to compare with, e.g. a new export to check before replacing scripts/fa-kit/icons.json.
//
// Aliases are resolved from the kit: an icon missing from it is listed under the name used in the code, which may be an
// alias (`faClose` → `close` instead of `xmark`).

import { execFileSync } from 'node:child_process'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { parseArgs } from 'node:util'

const DEFAULT_KIT_PATH = fileURLToPath(new URL('./fa-kit/icons.json', import.meta.url))

const PACKAGE_STYLES = {
  'free-solid-svg-icons': 'solid',
  'free-regular-svg-icons': 'regular',
  'free-brands-svg-icons': 'brands',
}

const STYLES = ['solid', 'regular', 'brands', 'custom']

const FILE_PATTERN = String.raw`@fortawesome/free-|kit\.generated`
const SOURCE_PATHS = ['*.ts', '*.vue', ':!*.generated.ts']
const IMPORT_PATTERN = /import\s*(?:type\s*)?\{([^}]*)\}\s*from\s*'@fortawesome\/([\w-]+)'/g
const NAMESPACE_PATTERN = /\b(solid|regular|brands|custom)\.(fa[A-Z0-9]\w*)/g

const git = (cwd, args) => execFileSync('git', args, { cwd, encoding: 'utf8' })

const ROOT = git(fileURLToPath(new URL('.', import.meta.url)), ['rev-parse', '--show-toplevel']).trim()

// "arrow-down-a-z" → "ArrowDownAZ", as in generate-kit-icons.mjs
const toPascalCase = name =>
  name
    .split('-')
    .map(part => part.charAt(0).toUpperCase() + part.slice(1))
    .join('')

// "faArrowDownAZ" → "arrow-down-a-z", for icons not in the kit. Approximate for names with digits ("faArrowDown19")
const toKebabCase = faName =>
  faName
    .slice(2)
    .replace(/(?<!^)([A-Z])/g, '-$1')
    .toLowerCase()

const compare = (a, b) => (a < b ? -1 : a > b ? 1 : 0)

// Files that may use icons, relative to the repository root. `undefined` ref: the working tree, untracked files included
function findSourceFiles(ref) {
  const args = ['grep', ...(ref === undefined ? ['--untracked'] : []), '-l', '-E', FILE_PATTERN]

  try {
    const output = git(ROOT, [...args, ...(ref === undefined ? [] : [ref]), '--', ...SOURCE_PATHS])

    return output
      .split('\n')
      .filter(Boolean)
      .map(line => (ref === undefined ? line : line.slice(ref.length + 1)))
  } catch (error) {
    // git grep exits with 1 when nothing matches
    if (error.status === 1) {
      return []
    }

    throw error
  }
}

function* findIcons(source) {
  for (const [, specifiers, pkg] of source.matchAll(IMPORT_PATTERN)) {
    const style = PACKAGE_STYLES[pkg]

    if (style === undefined) {
      continue
    }

    for (const specifier of specifiers.split(',')) {
      // `faSquare as checkboxEmpty` → `faSquare`
      const faName = specifier.trim().split(/\s+as\s+/)[0]

      if (/^fa[A-Z0-9]/.test(faName)) {
        yield [style, faName]
      }
    }
  }

  for (const [, style, faName] of source.matchAll(NAMESPACE_PATTERN)) {
    yield [style, faName]
  }
}

function main({ kitPath = DEFAULT_KIT_PATH, refs }) {
  const kit = JSON.parse(readFileSync(kitPath, 'utf8'))

  // Canonical kit name of each `faXxx` export, aliases included (e.g. `faClose` → `xmark`)
  const kitNames = new Map()

  for (const [name, entry] of Object.entries(kit)) {
    for (const alias of [name, ...(entry.aliases?.names ?? [])]) {
      kitNames.set(`fa${toPascalCase(alias)}`, name)
    }
  }

  // `name:style` → refs using it
  const usage = new Map()

  for (const ref of refs.length > 0 ? refs : [undefined]) {
    for (const file of findSourceFiles(ref)) {
      const source = ref === undefined ? readFileSync(join(ROOT, file), 'utf8') : git(ROOT, ['show', `${ref}:${file}`])

      for (const [style, faName] of findIcons(source)) {
        const pair = `${kitNames.get(faName) ?? toKebabCase(faName)}:${style}`

        if (!usage.has(pair)) {
          usage.set(pair, new Set())
        }

        usage.get(pair).add(ref)
      }
    }
  }

  // With several refs, tells which ones need an icon that is not used everywhere
  const format = (label, pair) => {
    const usedOn = usage.get(pair)

    return refs.length > 1 && usedOn !== undefined && usedOn.size < refs.length
      ? `${label} (${[...usedOn].join(', ')})`
      : label
  }

  const byName = (a, b) => compare(a.split(':')[0], b.split(':')[0])
  const used = [...usage.keys()].sort(byName)

  console.log(`Icons used in ${refs.length > 0 ? refs.join(', ') : 'the working tree'} (${used.length}):`)

  for (const style of STYLES) {
    const pairs = used.filter(pair => pair.endsWith(`:${style}`))

    if (pairs.length > 0) {
      console.log(`\n${style} (${pairs.length})`)
      pairs.forEach(pair => console.log(`  ${format(pair.split(':')[0], pair)}`))
    }
  }

  const kitPairs = new Set(
    Object.entries(kit).flatMap(([name, entry]) => Object.keys(entry.svg ?? {}).map(style => `${name}:${style}`))
  )

  const missing = used.filter(pair => !kitPairs.has(pair))
  const unused = [...kitPairs].filter(pair => !usage.has(pair)).sort(byName)

  console.log(`\nMissing from ${kitPath} (${missing.length}):`)
  missing.forEach(pair => console.log(`  ${format(pair, pair)}`))

  console.log(`\nIn ${kitPath} but unused (${unused.length}):`)
  unused.forEach(pair => console.log(`  ${pair}`))
}

const { values, positionals } = parseArgs({ options: { kit: { type: 'string' } }, allowPositionals: true })

main({ kitPath: values.kit, refs: positionals })
