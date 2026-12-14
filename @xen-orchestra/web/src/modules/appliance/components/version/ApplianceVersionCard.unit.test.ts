import ApplianceUpgradeButton from '@/modules/appliance/components/actions/upgrade/ApplianceUpgradeButton.vue'
import AppliancePackagesAccordion from '@/modules/appliance/components/packages/AppliancePackagesAccordion.vue'
import ApplianceUpgradeProgress from '@/modules/appliance/components/version/ApplianceUpgradeProgress.vue'
import ApplianceVersionBlock from '@/modules/appliance/components/version/ApplianceVersionBlock.vue'
import ApplianceVersionCard from '@/modules/appliance/components/version/ApplianceVersionCard.vue'
import { useXoaPackages } from '@/modules/appliance/remote-resources/use-xoa-packages.ts'
import type { AppliancePackage } from '@/modules/appliance/types/appliance-package.type.ts'
import type { ApplianceUpgrade } from '@/modules/appliance/types/appliance-upgrade.type.ts'
import type { FrontXoVmSnapshot } from '@/modules/snapshot/components/remote-resources/use-xo-vm-snapshot-collection.ts'
import { XO_LINKS } from '@/shared/constants.ts'
import { createVmSnapshot } from '@/test/create-vm-snapshot.ts'
import { findParts } from '@/test/find-parts.ts'
import { findCardLabelledValues } from '@/test/find-rendered-values.ts'
import { createGlobalTestConfig } from '@/test/global-test-config.ts'
import { t } from '@/test/i18n.ts'
import { mockedExport } from '@/test/spy-on-module.ts'
import VtsStateHero from '@core/components/state-hero/VtsStateHero.vue'
import VtsStateHeroIllustration from '@core/components/state-hero/VtsStateHeroIllustration.vue'
import UiAlert from '@core/components/ui/alert/UiAlert.vue'
import UiButton from '@core/components/ui/button/UiButton.vue'
import { formatDateTime } from '@core/utils/time.util.ts'
import { findAccentedInfos, findAccentedTags } from '@core-test/find-accented-labels.ts'
import { findLinks } from '@core-test/find-links.ts'
import { mount, type VueWrapper } from '@vue/test-utils'

type VersionCardProps = {
  channel: string
  changelogUrl: string
  checking: boolean
  checkFailed: boolean
  lastCheckedAt?: number
  hasUpdates: boolean
  packages: AppliancePackage[]
  registered: boolean
  currentVersion?: string
  nextVersion?: string
  upgrade?: ApplianceUpgrade
  upgradeSnapshots?: FrontXoVmSnapshot[]
}

const PACKAGES: AppliancePackage[] = [{ name: 'xo-server', installedVersion: '5.100.0', availableVersion: '5.101.0' }]

const CHANGELOG_URL = `${XO_LINKS.CHANGELOG}#stable`

const UPDATE_AVAILABLE: VersionCardProps = {
  channel: 'stable',
  changelogUrl: CHANGELOG_URL,
  checking: false,
  checkFailed: false,
  hasUpdates: true,
  packages: PACKAGES,
  registered: true,
  currentVersion: '5.100.0',
  nextVersion: '5.101.0',
}

const packagesResource = mockedExport(useXoaPackages)

const checkUpdates = vi.fn()

beforeEach(() => {
  checkUpdates.mockReset()

  packagesResource.mockReturnValue({ checkUpdates })
})

// The upgrade button runs its own jobs, the progress, the version blocks and the packages are covered by their own test
function mountCard(props: Partial<VersionCardProps> = {}) {
  return mount(ApplianceVersionCard, {
    props: { ...UPDATE_AVAILABLE, ...props },
    global: createGlobalTestConfig({
      stubs: {
        ApplianceUpgradeButton: true,
        ApplianceUpgradeProgress: true,
        ApplianceVersionBlock: true,
        AppliancePackagesAccordion: true,
      },
    }),
  })
}

function findDescription(wrapper: VueWrapper) {
  return wrapper.get('.ui-card-title .description').text()
}

function findVersionBlocks(wrapper: VueWrapper) {
  return wrapper.findAllComponents(ApplianceVersionBlock).map(block => ({
    label: block.props('label'),
    version: block.props('version'),
    detail: block.props('detail'),
    variant: block.props('variant'),
  }))
}

describe('tag', () => {
  it('shows no tag while the updates are being checked', () => {
    expect(findAccentedTags(mountCard({ checking: true }))).toEqual([])
  })

  it('tells an update is being installed, even while checking', () => {
    expect(findAccentedTags(mountCard({ checking: true, upgrade: { phase: 'upgrade' } }))).toEqual([
      { label: t('appliance:installing'), accent: 'info' },
    ])
  })

  it('warns the updates are blocked when the appliance is not registered', () => {
    expect(findAccentedTags(mountCard({ registered: false }))).toEqual([
      { label: t('appliance:updates-blocked'), accent: 'warning' },
    ])
  })

  it('tells the appliance is up to date', () => {
    expect(findAccentedTags(mountCard({ hasUpdates: false }))).toEqual([{ label: t('up-to-date'), accent: 'success' }])
  })

  it('shows no tag when the check failed', () => {
    expect(findAccentedTags(mountCard({ checkFailed: true, hasUpdates: false }))).toEqual([])
  })

  it('still warns the updates are blocked when the check failed on a not registered appliance', () => {
    expect(findAccentedTags(mountCard({ checkFailed: true, hasUpdates: false, registered: false }))).toEqual([
      { label: t('appliance:updates-blocked'), accent: 'warning' },
    ])
  })

  it('tells an update is available', () => {
    expect(findAccentedTags(mountCard())).toEqual([{ label: t('appliance:update-available'), accent: 'info' }])
  })
})

describe('description', () => {
  it('shows the channel', () => {
    expect(findDescription(mountCard())).toBe(t('appliance:channel', { channel: 'stable' }))
  })

  it('tells the channel is being checked', () => {
    expect(findParts(mountCard({ checking: true }), '.ui-card-title .description .vts-inline-parts')).toEqual([
      t('appliance:channel', { channel: 'stable' }),
      t('appliance:checking-now'),
    ])
  })

  it('shows the date of the last check, in monospace', () => {
    const lastCheckedAt = Date.UTC(2026, 11, 1, 9, 30)
    const date = formatDateTime(lastCheckedAt)
    const wrapper = mountCard({ lastCheckedAt })

    expect(findParts(wrapper, '.ui-card-title .description .vts-inline-parts')).toEqual([
      t('appliance:channel', { channel: 'stable' }),
      t('appliance:last-check', { date }),
    ])
    expect(wrapper.get('.ui-card-title .description code').text()).toBe(date)
  })

  it('tells the channel is being checked, even after a previous check', () => {
    expect(
      findParts(
        mountCard({ checking: true, lastCheckedAt: Date.UTC(2026, 11, 1, 9, 30) }),
        '.ui-card-title .description .vts-inline-parts'
      )
    ).toEqual([t('appliance:channel', { channel: 'stable' }), t('appliance:checking-now')])
  })
})

describe('while an update is being installed', () => {
  const UPGRADE: ApplianceUpgrade = { phase: 'upgrade', start: 1_000 }

  it('shows the progress of the upgrade', () => {
    expect(mountCard({ upgrade: UPGRADE }).getComponent(ApplianceUpgradeProgress).props('upgrade')).toEqual(UPGRADE)
  })

  it('keeps the install button, which shows itself as busy', () => {
    expect(mountCard({ upgrade: UPGRADE }).findComponent(ApplianceUpgradeButton).exists()).toBe(true)
  })

  it('shows no package list', () => {
    expect(
      mountCard({ upgrade: { phase: 'snapshot' } })
        .findComponent(AppliancePackagesAccordion)
        .exists()
    ).toBe(false)
  })

  it('shows no versions', () => {
    expect(findVersionBlocks(mountCard({ upgrade: UPGRADE }))).toEqual([])
  })
})

describe('while the packages are first loaded', () => {
  // nothing known yet: no update and no error, so the card shows the up to date layout
  const FIRST_LOAD: Partial<VersionCardProps> = {
    checking: true,
    hasUpdates: false,
    currentVersion: undefined,
    nextVersion: undefined,
  }

  it('shows the large loader in place of the illustration, with the check message', () => {
    const wrapper = mountCard(FIRST_LOAD)

    expect(wrapper.getComponent(VtsStateHero).props()).toMatchObject({ type: 'busy', size: 'large' })
    expect(wrapper.get('.appliance-version-up-to-date [role="status"]').text()).toBe(
      t('appliance:checking-for-updates')
    )
  })

  it('shows no version, no link and no install', () => {
    const wrapper = mountCard(FIRST_LOAD)

    expect(findCardLabelledValues(wrapper)).toEqual({})
    expect(findLinks(wrapper)).toEqual([])
    expect(wrapper.findComponent(ApplianceUpgradeButton).exists()).toBe(false)
  })
})

describe('while the updates are being checked again', () => {
  it('replaces the illustration of an up to date appliance by a large loader, beside the check message', () => {
    const wrapper = mountCard({ checking: true, hasUpdates: false })

    expect(wrapper.getComponent(VtsStateHero).props()).toMatchObject({ type: 'busy', size: 'large' })
    expect(wrapper.findComponent(VtsStateHeroIllustration).exists()).toBe(false)
    expect(wrapper.get('.appliance-version-up-to-date [role="status"]').text()).toBe(
      t('appliance:checking-for-updates')
    )
  })

  it('shows only the check message of an up to date appliance, without its version and way back', () => {
    const wrapper = mountCard({ checking: true, hasUpdates: false, upgradeSnapshots: [] })

    expect(wrapper.find('.appliance-version-up-to-date .content').exists()).toBe(false)
    expect(findCardLabelledValues(wrapper)).toEqual({})
    expect(findLinks(wrapper)).toEqual([])
  })

  it('replaces the available update and its install button by the large loader', () => {
    const wrapper = mountCard({ checking: true })

    expect(wrapper.getComponent(VtsStateHero).props()).toMatchObject({ type: 'busy', size: 'large' })
    expect(findVersionBlocks(wrapper)).toEqual([])
    expect(wrapper.findComponent(ApplianceUpgradeButton).exists()).toBe(false)
  })

  it('shows no package list', () => {
    expect(mountCard({ checking: true }).findComponent(AppliancePackagesAccordion).exists()).toBe(false)
  })

  it('replaces the not registered warning by the large loader', () => {
    const wrapper = mountCard({ checking: true, registered: false })

    expect(wrapper.getComponent(VtsStateHero).props()).toMatchObject({ type: 'busy', size: 'large' })
    expect(findVersionBlocks(wrapper)).toEqual([])
    expect(findAccentedInfos(wrapper)).toEqual([])
  })
})

describe('when up to date', () => {
  it('tells the appliance runs the latest version, and which one', () => {
    const wrapper = mountCard({ hasUpdates: false })

    expect(wrapper.getComponent(VtsStateHeroIllustration).props('type')).toBe('all-done')
    expect(wrapper.get('.appliance-version-up-to-date .content .typo-h3').text()).toBe(t('appliance:on-latest-version'))
    expect(wrapper.get('.appliance-version-up-to-date .content .description').text()).toBe(t('appliance:nothing-to-do'))
    expect(findCardLabelledValues(wrapper)).toEqual({ [t('version')]: '5.100.0' })
  })

  it('links the latest update snapshot in a sentence telling how many there are', () => {
    const latest = createVmSnapshot({ id: 'snapshot-2' as FrontXoVmSnapshot['id'], snapshot_time: 1700000000 })
    const older = createVmSnapshot({ id: 'snapshot-1' as FrontXoVmSnapshot['id'], snapshot_time: 1600000000 })
    const latestDate = formatDateTime(latest.snapshot_time * 1000)

    const wrapper = mountCard({ hasUpdates: false, upgradeSnapshots: [older, latest] })

    expect(findCardLabelledValues(wrapper)[t('appliance:way-back')]).toBe(
      t('appliance:n-upgrade-snapshots-way-back', { snapshot: latestDate, count: 2 }, 2)
    )
    expect(findLinks(wrapper)).toContainEqual([latestDate, `/vm/${latest.$snapshot_of}/snapshots`])
  })

  it('tells when the update snapshot is the only one', () => {
    const snapshot = createVmSnapshot()
    const date = formatDateTime(snapshot.snapshot_time * 1000)

    const wrapper = mountCard({ hasUpdates: false, upgradeSnapshots: [snapshot] })

    expect(findCardLabelledValues(wrapper)[t('appliance:way-back')]).toBe(
      t('appliance:n-upgrade-snapshots-way-back', { snapshot: date, count: 1 }, 1)
    )
  })

  it('tells the XOA VM has no update snapshot', () => {
    const wrapper = mountCard({ hasUpdates: false, upgradeSnapshots: [] })

    expect(findCardLabelledValues(wrapper)[t('appliance:way-back')]).toBe(t('no-snapshot-detected'))
  })

  it('hides the way back while the update snapshots are unknown', () => {
    const wrapper = mountCard({ hasUpdates: false })

    expect(findCardLabelledValues(wrapper)).not.toHaveProperty(t('appliance:way-back'))
  })

  it('links to what is new in the installed version', () => {
    expect(findLinks(mountCard({ hasUpdates: false }))).toEqual([
      [t('appliance:whats-new-in', { version: '5.100.0' }), CHANGELOG_URL],
    ])
  })

  it('offers no version and no link to what is new while the installed version is unknown', () => {
    const wrapper = mountCard({ hasUpdates: false, currentVersion: undefined })

    expect(findCardLabelledValues(wrapper)).not.toHaveProperty(t('version'))
    expect(findLinks(wrapper)).toEqual([])
  })

  it('offers no install', () => {
    expect(mountCard({ hasUpdates: false }).findComponent(ApplianceUpgradeButton).exists()).toBe(false)
  })

  it('lists the packages', () => {
    expect(mountCard({ hasUpdates: false }).getComponent(AppliancePackagesAccordion).props('packages')).toEqual(
      PACKAGES
    )
  })
})

describe('when an update is available', () => {
  it('shows the installed version and the next one, on the channel', () => {
    expect(findVersionBlocks(mountCard())).toEqual([
      { label: t('appliance:you-run'), version: '5.100.0', detail: undefined, variant: 'neutral' },
      {
        label: t('appliance:next-version'),
        version: '5.101.0',
        detail: t('appliance:channel', { channel: 'stable' }),
        variant: 'highlighted',
      },
    ])
  })

  it('shows an unknown installed version and an unknown next version', () => {
    expect(findVersionBlocks(mountCard({ currentVersion: undefined, nextVersion: undefined }))).toEqual([
      { label: t('appliance:you-run'), version: t('unknown'), detail: undefined, variant: 'neutral' },
      { label: t('appliance:next-version'), version: t('unknown'), detail: undefined, variant: 'unknown' },
    ])
  })

  it('links to what is new', () => {
    expect(findLinks(mountCard())).toEqual([
      [t('appliance:blog-post'), XO_LINKS.BLOG],
      [t('appliance:changelog'), CHANGELOG_URL],
    ])
  })

  it('lists the packages', () => {
    expect(mountCard().getComponent(AppliancePackagesAccordion).props('packages')).toEqual(PACKAGES)
  })

  it('shows no package list when there is no package', () => {
    expect(mountCard({ packages: [] }).findComponent(AppliancePackagesAccordion).exists()).toBe(false)
  })

  it('offers to install the update', () => {
    expect(mountCard().findComponent(ApplianceUpgradeButton).exists()).toBe(true)
  })

  it('keeps the install button once the card switched to the progress', async () => {
    const wrapper = mountCard()

    await wrapper.setProps({ upgrade: { phase: 'snapshot' } })

    expect(wrapper.findComponent(ApplianceUpgradeButton).exists()).toBe(true)
  })
})

describe('when the check failed', () => {
  // a failed check lists no package, hence no update
  const CHECK_FAILED: Partial<VersionCardProps> = {
    checkFailed: true,
    hasUpdates: false,
    packages: [],
    currentVersion: undefined,
    nextVersion: undefined,
  }

  it('does not tell the appliance is up to date', () => {
    const wrapper = mountCard(CHECK_FAILED)

    expect(wrapper.find('.appliance-version-up-to-date').exists()).toBe(false)
    expect(findVersionBlocks(wrapper)).toEqual([
      { label: t('appliance:you-run'), version: t('unknown'), detail: undefined, variant: 'neutral' },
      { label: t('appliance:next-version'), version: t('unknown'), detail: undefined, variant: 'unknown' },
    ])
  })

  it('offers no install', () => {
    expect(mountCard(CHECK_FAILED).findComponent(ApplianceUpgradeButton).exists()).toBe(false)
  })

  it('tells the check failed, and offers to check again', async () => {
    const wrapper = mountCard(CHECK_FAILED)
    const alert = wrapper.getComponent(UiAlert)

    expect(alert.props('accent')).toBe('danger')
    expect(alert.text()).toContain(t('appliance:check-failed'))
    expect(alert.text()).toContain(t('appliance:check-failed-description'))

    await alert.getComponent(UiButton).trigger('click')

    expect(checkUpdates).toHaveBeenCalledOnce()
  })

  it('offers no link to what is new', () => {
    expect(findLinks(mountCard(CHECK_FAILED))).toEqual([])
  })

  it('tells nothing failed while checking again', () => {
    expect(
      mountCard({ ...CHECK_FAILED, checking: true })
        .findComponent(UiAlert)
        .exists()
    ).toBe(false)
  })

  it('shows the check message while checking again', () => {
    const wrapper = mountCard({ ...CHECK_FAILED, checking: true })

    expect(wrapper.get('.appliance-version-up-to-date [role="status"]').text()).toBe(
      t('appliance:checking-for-updates')
    )
  })
})

describe('when not registered', () => {
  it('tells registering is needed to know the next version', () => {
    const [, nextVersionBlock] = findVersionBlocks(mountCard({ registered: false, nextVersion: undefined }))

    expect(nextVersionBlock).toMatchObject({
      version: t('unknown'),
      detail: t('appliance:register-to-check-updates'),
      variant: 'unknown',
    })
  })

  it('warns the updates are blocked, and offers no install', () => {
    const wrapper = mountCard({ registered: false })

    expect(findAccentedInfos(wrapper)).toEqual([
      { label: t('appliance:updates-blocked-until-registered'), accent: 'warning' },
    ])
    expect(wrapper.findComponent(ApplianceUpgradeButton).exists()).toBe(false)
    expect(findLinks(wrapper)).toEqual([])
  })
})
