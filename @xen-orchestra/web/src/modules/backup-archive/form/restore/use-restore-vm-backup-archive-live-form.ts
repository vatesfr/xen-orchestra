import { useXoaVm } from '@/modules/appliance/composables/use-xoa-vm.composable.ts'
import { useRestoreVmBackupArchiveDestination } from '@/modules/backup-archive/form/restore/use-restore-vm-backup-archive-destination.ts'
import type {
  VmBackupArchiveRestoreDiskTarget,
  VmBackupArchiveRestoreVmPayload,
} from '@/modules/backup-archive/jobs/xo-backup-archive-restore-vm.job.ts'
import type { FrontXoVmBackupArchive } from '@/modules/backup-archive/remote-resources/use-xo-vm-backup-archive-collection.ts'
import type {
  VmBackupArchiveRestoreDiskAction,
  VmBackupArchiveRestoreDiskActionOption,
  VmBackupArchiveRestoreDiskRow,
} from '@/modules/backup-archive/types/vm-backup-archive-restore-disk-row.type.ts'
import {
  getBackupArchiveDiskSize,
  getBackupArchiveDisksTotalSize,
} from '@/modules/backup-archive/utils/xo-vm-backup-archive-disk.util.ts'
import type { FrontXoHost } from '@/modules/host/remote-resources/use-xo-host-collection.ts'
import type { FrontXoPool } from '@/modules/pool/remote-resources/use-xo-pool-collection.ts'
import { useXoSrUtils } from '@/modules/storage-repository/composables/xo-sr-utils.composable.ts'
import type { FrontXoSr } from '@/modules/storage-repository/remote-resources/use-xo-sr-collection.ts'
import { useXoVmCollection } from '@/modules/vm/remote-resources/use-xo-vm-collection.ts'
import { required, requiredIf, withMessage } from '@core/packages/form-validation'
import { useValidatedForm } from '@core/packages/validated-form'
import { formatSize } from '@core/utils/size.util.ts'
import { toComputed } from '@core/utils/to-computed.util.ts'
import { computed, type MaybeRefOrGetter, reactive, watch } from 'vue'
import { useI18n } from 'vue-i18n'

export type RestoreVmBackupArchiveLiveDiskAction = Extract<
  VmBackupArchiveRestoreDiskAction,
  'read-write' | 'read-only' | 'skip'
>

export type RestoreVmBackupArchiveLiveDiskSettings = {
  id: string
  action: RestoreVmBackupArchiveLiveDiskAction
  srId: FrontXoSr['id'] | undefined
}

export type RestoreVmBackupArchiveLiveFormData = {
  poolId: FrontXoPool['id'] | undefined
  hostId: FrontXoHost['id'] | undefined
  cacheSrId: FrontXoSr['id'] | undefined
  disks: RestoreVmBackupArchiveLiveDiskSettings[]
  newMacAddresses: boolean
}

export type RestoreVmBackupArchiveLiveForm = ReturnType<typeof useRestoreVmBackupArchiveLiveForm>

function createDisks(
  backupArchive: FrontXoVmBackupArchive,
  currentDisks: RestoreVmBackupArchiveLiveFormData['disks'] = []
): RestoreVmBackupArchiveLiveFormData['disks'] {
  return backupArchive.disks.map(
    disk => currentDisks.find(current => current.id === disk.id) ?? { id: disk.id, action: 'read-write', srId: undefined }
  )
}

export function useRestoreVmBackupArchiveLiveForm(rawBackupArchive: MaybeRefOrGetter<FrontXoVmBackupArchive>) {
  const { t } = useI18n()

  const backupArchive = toComputed(rawBackupArchive)

  const formData = reactive<RestoreVmBackupArchiveLiveFormData>({
    poolId: undefined,
    hostId: undefined,
    cacheSrId: undefined,
    disks: createDisks(backupArchive.value),
    newMacAddresses: false,
  })

  const {
    vmName,
    proxy,
    compatiblePools,
    selectedPool,
    poolStorageRepositories,
    poolHosts,
    poolMasterHost,
    poolDefaultStorageRepository,
    getSrById,
    getPoolById,
    getPoolStorageRepositories,
    getPoolDetails,
  } = useRestoreVmBackupArchiveDestination(backupArchive, () => formData.poolId)

  const selectedHost = computed(() => poolHosts.value.find(host => host.id === formData.hostId))

  const { getSrSelectLabel } = useXoSrUtils()

  const { xoaVm } = useXoaVm()

  const { useGetVmById } = useXoVmCollection()

  const proxyVm = useGetVmById(() => proxy.value?.vmUuid)

  const liveMountVm = computed(() => (proxy.value === undefined ? xoaVm.value : proxyVm.value))

  const liveMountPool = computed(() => getPoolById(liveMountVm.value?.$pool))

  const cacheStorageRepositories = computed(() => {
    const vm = liveMountVm.value

    if (vm === undefined) {
      return poolStorageRepositories.value.filter(sr => sr.shared || sr.$container === formData.hostId)
    }

    return getPoolStorageRepositories(vm.$pool).filter(sr => sr.shared || sr.$container === vm.$container)
  })

  function isCacheStorageRepository(srId: FrontXoSr['id'] | undefined) {
    return cacheStorageRepositories.value.some(sr => sr.id === srId)
  }

  const defaultCacheSrId = computed(() => {
    const pool = liveMountVm.value === undefined ? selectedPool.value : liveMountPool.value

    return isCacheStorageRepository(pool?.default_SR) ? pool?.default_SR : undefined
  })

  const vmSrId = computed(() => poolDefaultStorageRepository.value?.id ?? poolStorageRepositories.value[0]?.id)

  const hasReadWriteDisk = computed(() => formData.disks.some(disk => disk.action === 'read-write'))

  const cacheSrInfo = computed(() => {
    if (liveMountVm.value === undefined) {
      return proxy.value === undefined
        ? t('stores-what-vm-writes', { vm: vmName.value })
        : t('stores-what-vm-writes-reachable-by-proxy', { vm: vmName.value, proxy: proxy.value.name })
    }

    return proxy.value === undefined
      ? t('storages-of-pool-running-xo')
      : t('storages-of-pool-running-proxy', { proxy: proxy.value.name })
  })

  const selectedCacheSr = computed(() => getSrById(formData.cacheSrId))

  function getDiskSettings(diskId: string): RestoreVmBackupArchiveLiveDiskSettings {
    return formData.disks.find(disk => disk.id === diskId) ?? { id: diskId, action: 'read-write', srId: undefined }
  }

  const {
    useField,
    useFormSelect,
    useSelect,
    validate,
    reset: resetForm,
  } = useValidatedForm(formData, {
    errors: {
      onSubmit: () => {
        const hasDiskToRestore = formData.disks.some(disk => disk.action !== 'skip')

        return {
          poolId: { required: withMessage(required, () => t('pool-required')) },
          hostId: {
            requiredIf: withMessage(
              requiredIf(() => formData.poolId !== undefined),
              () => t('host-required')
            ),
          },
          cacheSrId: {
            requiredIf: withMessage(
              requiredIf(() => formData.poolId !== undefined && hasReadWriteDisk.value),
              () => t('cache-storage-required')
            ),
          },
          disks: {
            atLeastOneDisk: withMessage(
              () => hasDiskToRestore,
              () => t('restore-at-least-one-disk-use-it-read-write-or-read-only')
            ),
          },
        }
      },
    },
  })

  watch(
    () => backupArchive.value.disks.map(disk => disk.id).join(','),
    () => {
      formData.disks = createDisks(backupArchive.value, formData.disks)
    }
  )

  watch(
    () => formData.poolId,
    () => {
      formData.hostId = poolMasterHost.value?.id
    }
  )

  watch(
    () => cacheStorageRepositories.value.map(sr => sr.id).join(','),
    () => {
      if (!isCacheStorageRepository(formData.cacheSrId)) {
        formData.cacheSrId = defaultCacheSrId.value
      }

      formData.disks.forEach(disk => {
        if (disk.srId !== undefined && !isCacheStorageRepository(disk.srId)) {
          disk.srId = undefined
        }
      })
    },
    { immediate: true }
  )

  const { id: poolSelectId } = useFormSelect('poolId', compatiblePools, {
    searchable: true,
    required: true,
    placeholder: () => t('select-pool'),
    option: { label: 'name_label', value: 'id' },
  })

  const { id: hostSelectId } = useFormSelect('hostId', poolHosts, {
    searchable: true,
    required: true,
    disabled: () => formData.poolId === undefined,
    placeholder: () => t('select-a-host'),
    option: { label: 'name_label', value: 'id' },
  })

  const { id: cacheSrSelectId } = useFormSelect('cacheSrId', cacheStorageRepositories, {
    searchable: true,
    required: hasReadWriteDisk,
    disabled: () => formData.poolId === undefined,
    placeholder: () => t('select-cache-storage'),
    option: { label: sr => getSrSelectLabel(sr), value: 'id' },
  })

  const poolSelect = useSelect(poolSelectId, () => ({
    label: t('pool'),
    info: t('pools-where-vm-can-be-restored', { vm: vmName.value }),
  }))

  // `useSelect` erases the select type: the option slots of these selects need their properties
  const bindings = reactive({
    poolId: computed(() => ({ ...poolSelect.value, id: poolSelectId })),
    hostId: useSelect(hostSelectId, () => ({
      label: t('host'),
      disabledReason: formData.poolId === undefined ? t('select-pool-first') : undefined,
      info:
        selectedPool.value === undefined
          ? t('hosts-of-the-selected-pool')
          : t('hosts-of-pool', { pool: selectedPool.value.name_label }),
    })),
    cacheSrId: useSelect(cacheSrSelectId, () => ({
      label: t('cache-storage'),
      disabledReason: formData.poolId === undefined ? t('select-pool-first') : undefined,
      info: cacheSrInfo.value,
    })),
    disks: useField('disks'),
    newMacAddresses: useField('newMacAddresses', () => ({ label: t('generate-new-mac-addresses') })),
  })

  const diskActionOptions = computed<VmBackupArchiveRestoreDiskActionOption[]>(() => [
    { value: 'read-write', label: t('use-now-read-write') },
    { value: 'read-only', label: t('use-now-read-only') },
    { value: 'skip', label: t('dont-restore') },
  ])

  const defaultSrLabel = computed(() =>
    selectedCacheSr.value === undefined ? t('cache-storage') : t('cache-n', { name: selectedCacheSr.value.name_label })
  )

  const diskRows = computed<VmBackupArchiveRestoreDiskRow[]>(() =>
    backupArchive.value.disks.map(disk => {
      const { action, srId } = getDiskSettings(disk.id)

      return {
        id: disk.id,
        name: disk.name || t('unknown'),
        size: getBackupArchiveDiskSize(disk),
        action,
        srId,
        note: undefined,
        srError: undefined,
      }
    })
  )

  const disksSummary = computed(() => {
    const count = t('n-disks', { n: backupArchive.value.disks.length })
    const totalSize = getBackupArchiveDisksTotalSize(backupArchive.value.disks)

    return totalSize === undefined ? [count] : [count, formatSize(totalSize, 1)]
  })

  const diskSummaries = computed(() =>
    diskRows.value.map(row => {
      const sr = getSrById(row.srId ?? formData.cacheSrId)

      const label = {
        'read-write': t('use-now-read-write-on-n', { name: sr?.name_label ?? t('unknown') }),
        'read-only': t('use-now-read-only'),
        skip: t('not-restored'),
      }[row.action as RestoreVmBackupArchiveLiveDiskAction]

      return {
        id: row.id,
        name: row.name,
        label,
        size: row.action === 'skip' || row.size === undefined ? undefined : formatSize(row.size, 1),
      }
    })
  )

  function setDiskAction(diskId: string, action: VmBackupArchiveRestoreDiskAction) {
    const settings = formData.disks.find(disk => disk.id === diskId)

    if (settings !== undefined) {
      settings.action = action as RestoreVmBackupArchiveLiveDiskAction
    }
  }

  const restorePayload = computed<VmBackupArchiveRestoreVmPayload | undefined>(() => {
    const { hostId, cacheSrId } = formData

    const srId = vmSrId.value

    if (hostId === undefined || srId === undefined || (hasReadWriteDisk.value && cacheSrId === undefined)) {
      return undefined
    }

    const getDiskTarget = (diskId: string): VmBackupArchiveRestoreDiskTarget => {
      const { action, srId: diskSrId } = getDiskSettings(diskId)

      switch (action) {
        case 'read-write':
          return { type: 'live-mount', hostId, cacheSrId: diskSrId ?? cacheSrId }
        case 'read-only':
          return { type: 'live-mount', hostId }
        case 'skip':
          return { type: 'ignore' }
      }
    }

    return {
      body: {
        srId,
        targetByDiskUuid: Object.fromEntries(
          backupArchive.value.disks.map(disk => [disk.uuid, getDiskTarget(disk.id)])
        ),
        newMacAddresses: formData.newMacAddresses,
      },
      startVm: true,
    }
  })

  function setDiskSr(diskId: string, srId: FrontXoSr['id'] | undefined) {
    const settings = formData.disks.find(disk => disk.id === diskId)

    if (settings !== undefined) {
      settings.srId = srId
    }
  }

  function reset() {
    Object.assign(formData, {
      poolId: undefined,
      hostId: undefined,
      cacheSrId: undefined,
      disks: createDisks(backupArchive.value),
      newMacAddresses: false,
    })
    resetForm()
  }

  return {
    formData,
    bindings,
    vmName,
    proxy,
    selectedPool,
    selectedHost,
    selectedCacheSr,
    cacheStorageRepositories,
    diskRows,
    diskActionOptions,
    defaultSrLabel,
    disksSummary,
    diskSummaries,
    restorePayload,
    getPoolDetails,
    setDiskAction,
    setDiskSr,
    validate,
    reset,
  }
}
