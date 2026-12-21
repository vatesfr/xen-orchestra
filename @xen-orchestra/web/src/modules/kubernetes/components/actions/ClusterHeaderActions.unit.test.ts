import ClusterHeaderActions from '@/modules/kubernetes/components/actions/ClusterHeaderActions.vue'
import type { XoKubernetesCluster } from '@/modules/kubernetes/types/xo-kubernetes.type.ts'
import { createKubernetesCluster } from '@/test/create-kubernetes-cluster.ts'
import { createPrivilege } from '@/test/create-privilege.ts'
import { createGlobalTestConfig } from '@/test/global-test-config.ts'
import { findHeadBarActionLabels, findMenuEntries, openMoreActions } from '@/test/head-bar-actions.ts'
import { t } from '@/test/i18n.ts'
import { collapseOnOverflowMock, mockCollapseOnOverflow } from '@/test/mock-collapse-on-overflow.ts'
import { currentUserMock } from '@/test/mock-xo-current-user.ts'
import MenuItem from '@core/components/menu/MenuItem.vue'
import { mount, type VueWrapper } from '@vue/test-utils'

const { collapsedCount } = collapseOnOverflowMock

mockCollapseOnOverflow()

beforeEach(() => {
  collapseOnOverflowMock.reset()
})

function mountActions(cluster: XoKubernetesCluster = createKubernetesCluster()) {
  return mount(ClusterHeaderActions, { props: { cluster }, global: createGlobalTestConfig() })
}

// The labels of the actions showing "Permission required", inline or in the more actions menu
function findRestrictedActionLabels(wrapper: VueWrapper) {
  return wrapper
    .findAllComponents(MenuItem)
    .filter(item => item.props('restricted'))
    .map(item => item.text().replace(t('permission-required'), '').trim())
}

describe('when every quick action fits', () => {
  it('shows the upgrade and edit actions in the header', () => {
    const wrapper = mountActions()

    expect(findHeadBarActionLabels(wrapper)).toEqual([t('action:upgrade'), t('action:edit-and-scale')])
  })

  it('lists only the other actions in the more actions menu', async () => {
    const wrapper = mountActions()

    await openMoreActions(wrapper)

    expect(findMenuEntries(wrapper)).toEqual([
      t('action:pause-reconciliation'),
      t('action:download-kubeconfig-admin-file'),
      t('action:delete'),
    ])
  })
})

describe('when the quick actions do not fit', () => {
  it('moves the edit action first in the more actions menu', async () => {
    collapsedCount.value = 1

    const wrapper = mountActions()

    await openMoreActions(wrapper)

    expect(findHeadBarActionLabels(wrapper)).toEqual([t('action:upgrade')])
    expect(findMenuEntries(wrapper)[0]).toBe(t('action:edit-and-scale'))
  })

  it('moves the upgrade action before the edit action in the more actions menu', async () => {
    collapsedCount.value = 2

    const wrapper = mountActions()

    await openMoreActions(wrapper)

    expect(findHeadBarActionLabels(wrapper)).toEqual([])
    expect(findMenuEntries(wrapper).slice(0, 2)).toEqual([t('action:upgrade'), t('action:edit-and-scale')])
  })

  it('says why a cluster whose reconciliation is paused cannot be upgraded', async () => {
    collapsedCount.value = 2

    const wrapper = mountActions(createKubernetesCluster({ is_reconciliation_paused: true }))

    await openMoreActions(wrapper)

    const [upgradeEntry] = findMenuEntries(wrapper)

    expect(upgradeEntry).toContain(t('action:upgrade'))
    expect(upgradeEntry).toContain(t('job:cluster-upgrade:not-upgradable'))
  })

  it('says why a failed cluster cannot be edited', async () => {
    collapsedCount.value = 1

    const wrapper = mountActions(createKubernetesCluster({ phase: 'Failed' }))

    await openMoreActions(wrapper)

    const [editEntry] = findMenuEntries(wrapper)

    expect(editEntry).toContain(t('action:edit-and-scale'))
    expect(editEntry).toContain(t('cluster:bad-phase'))
  })
})

describe('for a user who is not an admin', () => {
  it('restricts the actions they have no privilege for', async () => {
    currentUserMock.logInUser()

    const wrapper = mountActions()

    await openMoreActions(wrapper)

    expect(findRestrictedActionLabels(wrapper)).toEqual([
      t('action:download-kubeconfig-admin-file'),
      t('action:delete'),
    ])
  })

  it('does not restrict the actions they have a privilege for', async () => {
    currentUserMock.logInUser([
      createPrivilege({ resource: 'kubernetes-cluster', action: 'read-config' }),
      createPrivilege({ resource: 'kubernetes-cluster', action: 'delete' }),
    ])

    const wrapper = mountActions()

    await openMoreActions(wrapper)

    expect(findRestrictedActionLabels(wrapper)).toEqual([])
  })
})
