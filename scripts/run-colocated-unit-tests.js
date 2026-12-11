#!/usr/bin/env node

'use strict'

// Pre-commit hook for the Vitest packages: only run the unit tests colocated with
// the changed files (`foo.ts` or `foo.vue` → `foo.unit.test.ts`), the full test
// suites and the type-checks are too long to be run on each commit.
//
// They are run by the CI (`yarn test-unit`) and can be run manually, e.g.:
// `yarn workspace @xen-orchestra/web test`

const { existsSync } = require('fs')
const { join, relative, sep } = require('path')
const { spawnSync } = require('child_process')

const PKGS = ['@xen-orchestra/web', '@xen-orchestra/web-core'].map(_ => join(_))
const TEST_SUFFIX = '.unit.test.ts'

const root = join(__dirname, '..')

const testsByPkg = new Map()
for (const file of process.argv.slice(2)) {
  const path = relative(root, file)
  const pkg = PKGS.find(pkg => path.startsWith(pkg + sep))
  if (pkg === undefined) {
    continue
  }

  let test
  if (path.endsWith(TEST_SUFFIX)) {
    test = path
  } else {
    const match = /^(.+)\.(?:ts|vue)$/.exec(path)
    if (match === null) {
      continue
    }
    test = match[1] + TEST_SUFFIX
  }

  if (existsSync(join(root, test))) {
    let tests = testsByPkg.get(pkg)
    if (tests === undefined) {
      testsByPkg.set(pkg, (tests = new Set()))
    }
    tests.add(relative(pkg, test))
  }
}

for (const [pkg, tests] of testsByPkg) {
  const { status } = spawnSync('npx', ['--no', '--', 'vitest', 'run', ...tests], {
    cwd: join(root, pkg),
    stdio: 'inherit',
  })
  if (status !== 0) {
    process.exit(status ?? 1)
  }
}
