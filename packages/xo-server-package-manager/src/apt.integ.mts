/**
 * Integration tests of the apt wrapper
 *
 * Requires a Debian system with apt and root access, upgrades one real package (the plan and the checks run as any
 * user)
 *
 * Run: sudo node --test dist/apt.integ.mjs
 */
import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import {
  checkAptAvailable,
  getFreeDiskSpace,
  getInterruptedInstallationReport,
  getRebootRequiredPackages,
  listUpgradablePackages,
  planUpgrade,
  upgradePackages,
} from './apt.mjs'

describe('apt', () => {
  it('checkAptAvailable does not throw on a Debian system', async () => {
    await checkAptAvailable()
  })

  it('listUpgradablePackages returns packages with all fields', async () => {
    for (const pkg of await listUpgradablePackages()) {
      assert.ok(pkg.name !== '')
      assert.ok(pkg.version !== '', `version of ${pkg.name}`)
      assert.ok(pkg.installedVersion !== '', `installed version of ${pkg.name}`)
      assert.ok(pkg.release !== '', `release of ${pkg.name}`)
      assert.equal(typeof pkg.description, 'string')
    }
  })

  it('upgrades a single package and reports progress', async t => {
    const packages = await listUpgradablePackages()
    const target = packages.find(p => p.name === 'tzdata') ?? packages.find(p => p.name === 'distro-info-data')
    if (target === undefined) {
      t.skip('no safe package to upgrade')
      return
    }

    const progresses: number[] = []
    await upgradePackages({ packageNames: [target.name], onProgress: percentage => progresses.push(percentage) })

    assert.equal(progresses.at(-1), 100)
    assert.equal(
      (await listUpgradablePackages()).find(p => p.name === target.name),
      undefined
    )
  })

  it('rejects an invalid package name', async () => {
    await assert.rejects(
      upgradePackages({ packageNames: ['-oAPT::foo=bar'], onProgress: () => {} }),
      /invalid package name/
    )
  })

  it('plans the upgrade of all packages without changing anything', async () => {
    const packages = await listUpgradablePackages()
    const plan = await planUpgrade()

    assert.deepStrictEqual([...plan.upgraded].sort(), packages.map(p => p.name).sort())
    assert.deepStrictEqual(plan.newlyInstalled, [])
    assert.ok(plan.downloadSize >= 0)
    assert.equal(typeof plan.additionalDiskSpace, 'number')
    assert.equal((await listUpgradablePackages()).length, packages.length)
  })

  it('plans the upgrade of one package', async t => {
    const target = (await listUpgradablePackages())[0]
    if (target === undefined) {
      t.skip('no upgradable package')
      return
    }

    const plan = await planUpgrade([target.name])
    assert.ok(plan.upgraded.includes(target.name))
  })

  it('rejects an invalid package name in a plan', async () => {
    await assert.rejects(planUpgrade(['-oAPT::foo=bar']), /invalid package name/)
  })

  it('runs the pre-checks', async () => {
    assert.ok(Array.isArray(await getRebootRequiredPackages()))
    assert.equal(typeof (await getInterruptedInstallationReport()), 'string')
    assert.ok((await getFreeDiskSpace()) > 0)
  })
})
