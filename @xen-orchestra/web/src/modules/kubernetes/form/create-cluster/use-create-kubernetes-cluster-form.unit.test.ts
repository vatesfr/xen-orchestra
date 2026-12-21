import {
  DESCRIPTION_MAX_LENGTH,
  useCreateKubernetesClusterForm,
} from '@/modules/kubernetes/form/create-cluster/use-create-kubernetes-cluster-form.ts'
import { useKubernetesVersionOptions } from '@/modules/kubernetes/form/create-cluster/use-kubernetes-version-options.ts'
import {
  type KubernetesReleaseGroup,
  useXoKubernetesReleaseCollection,
} from '@/modules/kubernetes/remote-resources/use-xo-kubernetes-release-collection.ts'
import {
  buildKubernetesClusterCreatePayload,
  type CreateKubernetesClusterFormData,
  kubernetesClusterToFormData,
} from '@/modules/kubernetes/utils/kubernetes-cluster-form.util.ts'
import { createKubernetesCluster } from '@/test/create-kubernetes-cluster.ts'
import { t } from '@/test/i18n.ts'
import { mountComposable } from '@/test/mount-composable.ts'
import { mockedExport } from '@/test/spy-on-module.ts'
import { toDangerMessage } from '@core/utils/input-wrapper-message.util.ts'

const kubernetesReleaseGroups = { value: [] as KubernetesReleaseGroup[] }

const useReleaseCollection = mockedExport(useXoKubernetesReleaseCollection)

beforeEach(() => {
  kubernetesReleaseGroups.value = [
    { version: '1.37', releases: ['1.37.1'] },
    { version: '1.36', releases: ['1.36.5'] },
  ]
  useReleaseCollection.mockReturnValue({ kubernetesReleaseGroups, areKubernetesReleasesReady: { value: true } })
})

const clusterVersions = [{ replicas: 1, version: 'v1.36.5' }]

const editedCluster = createKubernetesCluster({
  control_plane_status: { ...createKubernetesCluster().control_plane_status, versions: clusterVersions },
  worker_status: { ...createKubernetesCluster().worker_status, desired_replicas: 2, versions: clusterVersions },
})

type ValidCreateKubernetesClusterFormData = CreateKubernetesClusterFormData & { kubernetes_version: string }

function createFormData(
  overrides: Partial<ValidCreateKubernetesClusterFormData> = {}
): ValidCreateKubernetesClusterFormData {
  return {
    name: 'prod-cluster',
    description: '',
    tagsRaw: '',
    control_plane_replicas: 1,
    worker_replicas: 2,
    control_plane_ip: '10.0.0.1',
    vm_name_prefix: 'k8s-',
    kubernetes_version: '1.36.5',
    ...overrides,
  }
}

function mountCreateKubernetesClusterForm() {
  return mountComposable(() => useCreateKubernetesClusterForm()).wrapper.vm
}

function updateField<T>(binding: { 'onUpdate:modelValue': (value: T) => void }, value: T) {
  binding['onUpdate:modelValue'](value)
}

function fillValidForm(result: ReturnType<typeof mountCreateKubernetesClusterForm>) {
  updateField(result.bindings.name, 'prod-cluster')
  updateField(result.bindings.controlPlaneIp, '10.0.0.1')
  updateField(result.bindings.vmNamePrefix, 'k8s-')
  updateField(result.bindings.controlPlaneReplicas, 1)
  updateField(result.bindings.workerReplicas, 2)
}

describe('buildKubernetesClusterCreatePayload', () => {
  it('builds the required payload fields', () => {
    expect(buildKubernetesClusterCreatePayload(createFormData())).toEqual({
      name: 'prod-cluster',
      control_plane_replicas: 1,
      worker_replicas: 2,
      control_plane_ip: '10.0.0.1',
      vm_name_prefix: 'k8s-',
      kubernetes_version: '1.36.5',
    })
  })

  it('omits description when it is empty', () => {
    expect(buildKubernetesClusterCreatePayload(createFormData({ description: '' }))).not.toHaveProperty('description')
  })

  it('includes description when it is set', () => {
    expect(buildKubernetesClusterCreatePayload(createFormData({ description: 'Production cluster' }))).toEqual(
      expect.objectContaining({ description: 'Production cluster' })
    )
  })

  it('omits tags when tagsRaw is empty', () => {
    expect(buildKubernetesClusterCreatePayload(createFormData({ tagsRaw: '' }))).not.toHaveProperty('tags')
  })

  it('parses and includes tags when tagsRaw is valid', () => {
    expect(buildKubernetesClusterCreatePayload(createFormData({ tagsRaw: 'env=prod,team=infra' }))).toEqual(
      expect.objectContaining({ tags: { env: 'prod', team: 'infra' } })
    )
  })
})

describe('validateAndBuildPayload', () => {
  it('builds a payload from valid form data', async () => {
    const result = mountCreateKubernetesClusterForm()

    fillValidForm(result)
    updateField(result.bindings.description, 'Production cluster')
    updateField(result.bindings.tags, 'env=prod')

    await expect(result.validateAndBuildPayload()).resolves.toEqual({
      name: 'prod-cluster',
      description: 'Production cluster',
      tags: { env: 'prod' },
      control_plane_replicas: 1,
      worker_replicas: 2,
      control_plane_ip: '10.0.0.1',
      vm_name_prefix: 'k8s-',
      kubernetes_version: '1.37.1',
    })
  })

  it('builds no payload when no Kubernetes release is available', async () => {
    kubernetesReleaseGroups.value = []

    const result = mountCreateKubernetesClusterForm()

    fillValidForm(result)

    await expect(result.validateAndBuildPayload()).resolves.toBeUndefined()
  })

  it('builds no payload when the name is empty', async () => {
    const result = mountCreateKubernetesClusterForm()

    fillValidForm(result)
    updateField(result.bindings.name, '')

    await expect(result.validateAndBuildPayload()).resolves.toBeUndefined()
  })

  it('builds no payload when the control plane IP is invalid', async () => {
    const result = mountCreateKubernetesClusterForm()

    fillValidForm(result)
    updateField(result.bindings.controlPlaneIp, 'not-an-ip')

    await expect(result.validateAndBuildPayload()).resolves.toBeUndefined()
  })

  it('builds no payload when the VM name prefix is empty', async () => {
    const result = mountCreateKubernetesClusterForm()

    fillValidForm(result)
    updateField(result.bindings.vmNamePrefix, '')

    await expect(result.validateAndBuildPayload()).resolves.toBeUndefined()
  })

  it.each(['controlPlaneReplicas', 'workerReplicas'] as const)(
    'builds no payload and tells the minimum when %s is below 1',
    async field => {
      const result = mountCreateKubernetesClusterForm()

      fillValidForm(result)
      updateField(result.bindings[field], 0)

      await expect(result.validateAndBuildPayload()).resolves.toBeUndefined()
      expect(result.bindings[field].error).toEqual(toDangerMessage(t('form:error:minimum', { min: 1 })))
    }
  )

  it('builds no payload when tags syntax is invalid', async () => {
    const result = mountCreateKubernetesClusterForm()

    fillValidForm(result)
    updateField(result.bindings.tags, 'invalid-tag')

    await expect(result.validateAndBuildPayload()).resolves.toBeUndefined()
  })

  it('builds no payload when description exceeds the max length', async () => {
    const result = mountCreateKubernetesClusterForm()

    fillValidForm(result)
    updateField(result.bindings.description, 'a'.repeat(DESCRIPTION_MAX_LENGTH + 1))

    await expect(result.validateAndBuildPayload()).resolves.toBeUndefined()
  })
})

describe('kubernetesClusterToFormData', () => {
  it('prefills the Kubernetes version with the cluster version', () => {
    expect(kubernetesClusterToFormData(editedCluster)).toEqual(
      expect.objectContaining({ kubernetes_version: 'v1.36.5' })
    )
  })
})

describe('edit mode', () => {
  function mountEditKubernetesClusterForm() {
    return mountComposable(() => useCreateKubernetesClusterForm(editedCluster)).wrapper.vm
  }

  it('does not fetch the available Kubernetes releases', () => {
    mountEditKubernetesClusterForm()

    expect(useReleaseCollection).not.toHaveBeenCalled()
  })

  it('builds the edit payload without requiring a Kubernetes release', async () => {
    kubernetesReleaseGroups.value = []

    const result = mountEditKubernetesClusterForm()

    await expect(result.validateAndBuildEditPayload()).resolves.toEqual({
      description: '',
      control_plane_replicas: 1,
      worker_replicas: 2,
    })
  })

  it('explains why the fields set at creation are disabled', () => {
    const { bindings } = mountEditKubernetesClusterForm()

    expect(bindings.name.disabledReason).toBe(t('cluster-name-cannot-be-changed-after-creation'))
    expect(bindings.version.disabledReason).toBe(t('use-upgrade-action-to-change-version'))
    expect(bindings.controlPlaneIp.disabledReason).toBe(t('control-plane-ip-cannot-be-changed-after-creation'))
    expect(bindings.vmNamePrefix.disabledReason).toBe(t('vm-name-prefix-cannot-be-changed-after-creation'))
  })

  it('keeps the replicas editable while the reconciliation runs', () => {
    const { bindings } = mountEditKubernetesClusterForm()

    expect(bindings.controlPlaneReplicas).toMatchObject({ disabled: false, disabledReason: undefined })
    expect(bindings.workerReplicas).toMatchObject({ disabled: false, disabledReason: undefined })
  })

  it.each([
    ['paused', { is_reconciliation_paused: true }, 'scaling-disabled-while-reconciliation-paused'],
    ['being upgraded', { is_upgrading: true }, 'scaling-disabled-while-upgrade-in-progress'],
  ] as const)(
    'disables the replicas of a cluster %s, which CAPI refuses to scale, and tells why',
    (_, clusterLock, reasonKey) => {
      const { bindings } = mountComposable(() => useCreateKubernetesClusterForm({ ...editedCluster, ...clusterLock }))
        .wrapper.vm
      const lock = { disabled: true, disabledReason: t(reasonKey) }

      expect(bindings.controlPlaneReplicas).toMatchObject(lock)
      expect(bindings.workerReplicas).toMatchObject(lock)
    }
  )
})

describe('creation mode', () => {
  it('gives no disabled reason', () => {
    const { bindings } = mountCreateKubernetesClusterForm()

    expect(bindings.name.disabledReason).toBeUndefined()
    expect(bindings.version.disabledReason).toBeUndefined()
    expect(bindings.controlPlaneIp.disabledReason).toBeUndefined()
    expect(bindings.vmNamePrefix.disabledReason).toBeUndefined()
  })
})

describe('useKubernetesVersionOptions', () => {
  it('groups the releases by minor version', () => {
    kubernetesReleaseGroups.value = [
      { version: '1.37', releases: ['1.37.1', '1.37.0'] },
      { version: '1.36', releases: ['1.36.5'] },
    ]

    const { options } = mountComposable(() => useKubernetesVersionOptions()).wrapper.vm

    expect(options).toEqual([
      { value: '1.37.1', label: 'v1.37.1', group: 'v1.37' },
      { value: '1.37.0', label: 'v1.37.0', group: 'v1.37' },
      { value: '1.36.5', label: 'v1.36.5', group: 'v1.36' },
    ])
  })

  it('does not group the current version in edit mode', () => {
    const { options } = mountComposable(() => useKubernetesVersionOptions(editedCluster)).wrapper.vm

    expect(options).toEqual([{ value: 'v1.36.5', label: 'v1.36.5' }])
  })
})
