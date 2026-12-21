import EditClusterDrawer from '@/modules/kubernetes/components/drawer/EditClusterDrawer.vue'
import type { XoKubernetesCluster } from '@/modules/kubernetes/types/xo-kubernetes.type.ts'
import { createKubernetesCluster } from '@/test/create-kubernetes-cluster.ts'
import { submitDrawer } from '@/test/drawer.ts'
import { getInputWrapper } from '@/test/find-input-labels.ts'
import { t } from '@/test/i18n.ts'
import { mountWithProps } from '@/test/mount-with-props.ts'
import type { VueWrapper } from '@vue/test-utils'

const CLUSTER = createKubernetesCluster({ description: 'Production cluster' })

const PAUSED_CLUSTER: XoKubernetesCluster = { ...CLUSTER, is_reconciliation_paused: true }

const REPLICAS_LABELS = [t('control-plane-replicas'), t('worker-replicas')]

function mountDrawer(cluster: XoKubernetesCluster) {
  return mountWithProps(EditClusterDrawer, { cluster })
}

function getReplicasStates(wrapper: VueWrapper) {
  return REPLICAS_LABELS.map(label => {
    const field = getInputWrapper(wrapper, label)

    return { disabled: field.get('input').element.disabled, disabledReason: field.props('disabledReason') }
  })
}

const editable = { disabled: false, disabledReason: undefined }

const locked = { disabled: true, disabledReason: t('scaling-disabled-while-reconciliation-paused') }

it('lets the replicas be changed while the reconciliation runs', () => {
  expect(getReplicasStates(mountDrawer(CLUSTER))).toEqual([editable, editable])
})

it('disables the replicas of a paused cluster, which CAPI refuses to scale, and tells why', () => {
  const wrapper = mountDrawer(PAUSED_CLUSTER)

  expect(getReplicasStates(wrapper)).toEqual([locked, locked])
  expect(wrapper.get('textarea').element.disabled).toBe(false)
})

it('disables the replicas of a cluster being upgraded, which CAPI refuses to scale, and tells why', () => {
  const wrapper = mountDrawer({ ...CLUSTER, is_upgrading: true })
  const upgradeLock = { disabled: true, disabledReason: t('scaling-disabled-while-upgrade-in-progress') }

  expect(getReplicasStates(wrapper)).toEqual([upgradeLock, upgradeLock])
  expect(wrapper.get('textarea').element.disabled).toBe(false)
})

it('disables the replicas when the cluster is paused while the drawer is open', async () => {
  const wrapper = mountDrawer(CLUSTER)

  await wrapper.setProps({ cluster: PAUSED_CLUSTER })

  expect(getReplicasStates(wrapper)).toEqual([locked, locked])
})

it('confirms the edited description of a paused cluster', async () => {
  const wrapper = mountDrawer(PAUSED_CLUSTER)
  await wrapper.get('textarea').setValue('Staging cluster')

  await submitDrawer(wrapper)

  expect(wrapper.emitted('confirm')).toEqual([
    [
      {
        description: 'Staging cluster',
        control_plane_replicas: CLUSTER.control_plane_status.desired_replicas,
        worker_replicas: CLUSTER.worker_status.desired_replicas,
      },
    ],
  ])
})
