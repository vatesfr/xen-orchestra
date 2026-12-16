#!/usr/bin/env node

'use strict'

const { join, relative, sep } = require('path')

const [, , script, ...files] = process.argv

// these packages are too heavy to be run on each commit (type-check, vitest…), only
// their colocated unit tests are run (see `scripts/run-colocated-unit-tests.js`)
//
// they are still run by the CI (`yarn test-unit`) and can be run manually,
// e.g.: `yarn workspace @xen-orchestra/web test`
const SKIPPED_PKGS = new Set(['@xen-orchestra/lite', '@xen-orchestra/web', '@xen-orchestra/web-core'].map(_ => join(_)))

const pkgs = new Set()
const root = join(__dirname, '..')
for (const file of files) {
  const parts = relative(root, file).split(sep)
  if ((parts.length > 2 && parts[0] === 'packages') || parts[0][0] === '@') {
    const pkg = parts.slice(0, 2).join(sep)
    if (!SKIPPED_PKGS.has(pkg)) {
      pkgs.add(pkg)
    }
  }
}

if (pkgs.size !== 0) {
  const args = ['run', '--if-present', script]
  for (const pkg of pkgs) {
    args.push('-w', pkg)
  }

  const { status } = require('child_process').spawnSync('npm', args, { stdio: 'inherit' })
  if (status !== 0) {
    process.exit(status)
  }
}
