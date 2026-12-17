import { type FrontXoHost, useXoHostCollection } from '@/modules/host/remote-resources/use-xo-host-collection.ts'
import { type FrontXoPool, useXoPoolCollection } from '@/modules/pool/remote-resources/use-xo-pool-collection.ts'
import { useNewSrProbe } from '@/modules/storage-repository/form/new/use-new-sr-probe.ts'
import type { NewSrRestPayload } from '@/modules/storage-repository/jobs/xo-sr-create.job.ts'
import {
  NFS_VERSIONS,
  type NewSrFormData,
  type NewSrType,
  SR_CONTENT_GROUP,
  SR_PREFERRED_IMAGE_FORMATS,
  type SrContentGroup,
} from '@/modules/storage-repository/types/xo-sr-create.type.ts'
import {
  buildNewSrInput,
  buildNewSrRestPayload,
  getAvailableSrTypes,
  groupSrTypesByContent,
  SR_TYPE_META,
} from '@/modules/storage-repository/utils/xo-sr-create.util.ts'
import { useTypeToConfirmModal } from '@core/composables/modals/use-type-to-confirm-modal.ts'
import { objectIcon, type IconName } from '@core/icons'
import { required, requiredIf, withMessage } from '@core/packages/form-validation'
import { useValidatedForm } from '@core/packages/validated-form'
import { SR_ACCESS_MODE } from '@core/types/storage-repository.type.ts'
import { toDangerMessage } from '@core/utils/input-wrapper-message.util.ts'
import { formatSize } from '@core/utils/size.util.ts'
import { toComputed } from '@core/utils/to-computed.util.ts'
import { toLower } from 'lodash-es'
import { computed, type MaybeRefOrGetter, reactive, toRef, watch } from 'vue'
import { useI18n } from 'vue-i18n'

export function useNewSrForm(
  rawPoolId: MaybeRefOrGetter<FrontXoPool['id']>,
  rawHostId?: MaybeRefOrGetter<FrontXoHost['id'] | undefined>
) {
  const { t } = useI18n()

  const contextPoolId = toComputed(rawPoolId)
  const contextHostId = toComputed(rawHostId)

  const defaultAccessMode = contextHostId.value !== undefined ? SR_ACCESS_MODE.LOCAL : SR_ACCESS_MODE.SHARED

  const formData = reactive<NewSrFormData>({
    poolId: undefined,
    hostId: undefined,
    accessMode: defaultAccessMode,
    type: undefined,
    name: '',
    description: '',
    device: '',
    server: '',
    path: '',
    username: '',
    password: '',
    useAuth: false,
    preferredImageFormats: '',
    nfsVersion: '',
    nfsOptions: '',
    serverPath: '',
    subdirectory: '',
    port: '',
    iqn: undefined,
    scsiId: '',
    zfsLocation: '',
  })

  const {
    nfsExports,
    iscsiIqns,
    iscsiLuns,
    hbaDevices,
    zfsPools,
    existingSrUuids,
    isProbing,
    probeError,
    scanServer,
    waitForExistingSrsCheck,
  } = useNewSrProbe(formData)

  const { pools, getPoolById } = useXoPoolCollection()

  const { hostsByPool } = useXoHostCollection()

  const poolHosts = computed(() => (formData.poolId ? (hostsByPool.value.get(formData.poolId) ?? []) : []))

  const isLocalAccessMode = computed(() => formData.accessMode === SR_ACCESS_MODE.LOCAL)

  const isHostSelectDisabled = computed(() => !isLocalAccessMode.value)

  const availableSrTypes = computed(() => getAvailableSrTypes(formData.accessMode))

  const srTypeLabels = computed(
    () =>
      ({
        lvm: t('lvm'),
        ext: t('ext'),
        zfs: t('zfs'),
        hba: t('hba'),
        iscsi: t('iscsi'),
        nfs: t('nfs'),
        smb: t('smb'),
        local: t('local'),
        nfsiso: t('nfsiso'),
        smbiso: t('smbiso'),
      }) satisfies Record<NewSrType, string>
  )

  const typeGroups = computed(() => groupSrTypesByContent(availableSrTypes.value))

  const typeOptions = computed(() => {
    const groups = typeGroups.value

    const result: Array<{
      id: NewSrType
      label: string
      value: NewSrType
      icon: IconName
      group: SrContentGroup
      isFirstInGroup: boolean
    }> = []

    for (const group of Object.values(SR_CONTENT_GROUP)) {
      groups[group].forEach((srType, index) => {
        result.push({
          id: srType,
          label: srTypeLabels.value[srType],
          value: srType,
          icon: 'object:sr',
          group,
          isFirstInGroup: index === 0,
        })
      })
    }

    return result
  })

  const poolOptions = computed(() =>
    pools.value.map(pool => ({
      id: pool.id,
      label: pool.name_label,
      value: pool.id,
      icon: 'object:pool' as const,
    }))
  )

  const hostOptions = computed(() =>
    poolHosts.value.map(host => ({
      id: host.id,
      label: host.name_label,
      value: host.id,
      icon: objectIcon('host', toLower(host.power_state)),
    }))
  )

  const usesServerScan = computed(
    () => formData.type === 'nfs' || formData.type === 'nfsiso' || formData.type === 'iscsi'
  )

  const scsiDevices = computed(() =>
    formData.type === 'hba'
      ? (hbaDevices.value ?? []).map(device => ({
          scsiId: device.scsiId,
          label: `${device.vendor} ${device.id}: ${device.scsiId} - LUN: ${device.lun} - ${device.path} (${formatSize(device.size, 2)})`,
        }))
      : (iscsiLuns.value ?? []).map(lun => ({
          scsiId: lun.scsiId,
          label: `LUN ${lun.id}: ${lun.serial} - ${lun.size !== undefined ? formatSize(Number(lun.size), 2) : t('unknown')} - (${lun.vendor})`,
        }))
  )

  const zfsPoolOptions = computed(() =>
    Object.entries(zfsPools.value ?? {}).map(([name, { mountpoint }]) => ({
      label: `${name} - ${mountpoint}`,
      mountpoint,
    }))
  )

  const eraseConfirmDescription = computed(() => {
    const srType = formData.type

    if (srType !== undefined && SR_TYPE_META[srType].requiresEraseConfirm) {
      return t('sr-create-erase-confirm', { device: formData.device })
    }

    const device = scsiDevices.value.find(scsiDevice => scsiDevice.scsiId === formData.scsiId)?.label

    if (device === undefined) {
      return undefined
    }

    if (existingSrUuids.value === undefined) {
      return t('sr-create-erase-confirm', { device })
    }

    if (existingSrUuids.value.length > 0) {
      return t('sr-create-erase-existing-srs-confirm', { device, n: existingSrUuids.value.length })
    }

    return undefined
  })

  const probeErrorExtras = computed(() =>
    probeError.value !== undefined ? { error: toDangerMessage(probeError.value) } : {}
  )

  function getProbePlaceholder(results: unknown[] | undefined) {
    return results?.length === 0 ? t('no-result') : ''
  }

  const supportsPreferredImageFormats = computed(() => {
    const srType = formData.type

    return srType !== undefined && SR_TYPE_META[srType].supportsPreferredImageFormats
  })

  const preferredImageFormatsOptions = computed(() =>
    SR_PREFERRED_IMAGE_FORMATS.map(format => ({
      id: format,
      label: format,
      value: format,
    }))
  )

  const { useField, useFormSelect, useSelect, validate } = useValidatedForm(formData, {
    errors: {
      onSubmit: () => ({
        poolId: { required: withMessage(required, () => t('pool-required')) },
        hostId: { required: withMessage(required, () => t('host-required')) },
        type: { required },
        name: { required },
        device: {
          requiredIf: requiredIf(() => formData.type === 'lvm' || formData.type === 'ext'),
        },
        server: {
          requiredIf: requiredIf(() => usesServerScan.value || formData.type === 'smb' || formData.type === 'smbiso'),
        },
        path: {
          requiredIf: requiredIf(() => formData.type === 'local'),
        },
        serverPath: {
          requiredIf: requiredIf(() => formData.type === 'nfs' || formData.type === 'nfsiso'),
        },
        iqn: {
          requiredIf: requiredIf(() => formData.type === 'iscsi'),
        },
        scsiId: {
          requiredIf: requiredIf(() => formData.type === 'iscsi' || formData.type === 'hba'),
        },
        zfsLocation: {
          requiredIf: requiredIf(() => formData.type === 'zfs'),
        },
      }),
    },
  })

  const { id: poolSelectId } = useFormSelect('poolId', poolOptions, {
    searchable: true,
    required: true,
    option: { label: 'label', value: 'value', properties: source => ({ icon: source.icon }) },
  })

  const { id: hostSelectId } = useFormSelect('hostId', hostOptions, {
    searchable: true,
    required: true,
    disabled: isHostSelectDisabled,
    option: { label: 'label', value: 'value', properties: source => ({ icon: source.icon }) },
  })

  const { id: typeSelectId } = useFormSelect('type', typeOptions, {
    required: true,
    option: {
      label: 'label',
      value: 'value',
      properties: source => ({
        icon: source.icon,
        group: source.group,
        isFirstInGroup: source.isFirstInGroup,
      }),
    },
  })

  const { id: preferredImageFormatsSelectId } = useFormSelect('preferredImageFormats', preferredImageFormatsOptions, {
    emptyOption: {
      label: '',
      value: '',
    },
    option: { label: 'label', value: 'value' },
  })

  const { id: nfsVersionSelectId } = useFormSelect('nfsVersion', [...NFS_VERSIONS], {
    emptyOption: { label: t('default'), value: '' },
    option: { label: version => version, value: version => version },
  })

  const { id: serverPathSelectId } = useFormSelect('serverPath', () => nfsExports.value ?? [], {
    required: true,
    loading: isProbing,
    placeholder: () => getProbePlaceholder(nfsExports.value),
    option: { id: 'path', label: 'path', value: 'path' },
  })

  const { id: iqnSelectId } = useFormSelect('iqn', () => iscsiIqns.value ?? [], {
    required: true,
    loading: isProbing,
    placeholder: () => getProbePlaceholder(iscsiIqns.value),
    option: { id: 'iqn', label: iqn => `${iqn.iqn} (${iqn.ip})`, value: iqn => iqn },
  })

  const { id: scsiIdSelectId } = useFormSelect('scsiId', scsiDevices, {
    required: true,
    loading: isProbing,
    placeholder: () => getProbePlaceholder(formData.type === 'hba' ? hbaDevices.value : iscsiLuns.value),
    option: { id: 'scsiId', label: 'label', value: 'scsiId' },
  })

  const { id: zfsLocationSelectId } = useFormSelect('zfsLocation', zfsPoolOptions, {
    required: true,
    loading: isProbing,
    placeholder: () => getProbePlaceholder(zfsPools.value && zfsPoolOptions.value),
    option: { id: 'mountpoint', label: 'label', value: 'mountpoint' },
  })

  const nameInputBindings = useField('name', () => ({ label: t('name'), required: true }))
  const descriptionInputBindings = useField('description', () => ({
    label: t('description'),
  }))
  const accessModeInputBindings = useField('accessMode', () => ({
    label: t('access-mode'),
  }))
  const poolSelect = useSelect(poolSelectId, () => ({ label: t('pool') }))
  const hostSelect = useSelect(hostSelectId, () => ({
    label: t('host'),
    disabledReason: isHostSelectDisabled.value ? t('only-available-for-local-storage-repositories') : undefined,
  }))
  const typeSelect = useSelect(typeSelectId, () => ({ label: t('type') }))

  // `useSelect` erases the select type: the option slots of these selects need their properties
  const poolSelectBindings = computed(() => ({ ...poolSelect.value, id: poolSelectId }))
  const hostSelectBindings = computed(() => ({ ...hostSelect.value, id: hostSelectId }))
  const typeSelectBindings = computed(() => ({ ...typeSelect.value, id: typeSelectId }))
  const preferredImageFormatsSelectBindings = useSelect(preferredImageFormatsSelectId, () => ({
    label: t('sr-preferred-image-formats'),
    info: t('sr-preferred-image-formats-info'),
    ...(formData.preferredImageFormats.includes('qcow2') && {
      warning: { content: t('sr-preferred-image-formats-qcow2-warning'), accent: 'warning' },
    }),
  }))
  const deviceInputBindings = useField('device', () => ({ label: t('device'), required: true }))
  const serverInputBindings = useField('server', () => ({
    label: t('server'),
    required: true,
    ...(usesServerScan.value && probeErrorExtras.value),
  }))
  const pathInputBindings = useField('path', () => ({ label: t('path'), required: true }))
  const usernameInputBindings = useField('username', () => ({ label: t('username') }))
  const passwordInputBindings = useField('password', () => ({ label: t('password') }))
  const nfsVersionSelectBindings = useSelect(nfsVersionSelectId, () => ({ label: t('version') }))
  const nfsOptionsInputBindings = useField('nfsOptions', () => ({ label: t('options') }))
  const serverPathSelectBindings = useSelect(serverPathSelectId, () => ({ label: t('path') }))
  const subdirectoryInputBindings = useField('subdirectory', () => ({ label: t('subfolder'), prefix: '/' }))
  const portInputBindings = useField('port', () => ({ label: t('port'), type: 'number' as const }))
  const iqnSelectBindings = useSelect(iqnSelectId, () => ({ label: t('iscsi-iqn') }))
  const scsiIdSelectBindings = useSelect(scsiIdSelectId, () => ({
    label: formData.type === 'hba' ? t('device') : t('lun'),
    ...(existingSrUuids.value !== undefined &&
      existingSrUuids.value.length > 0 && {
        warning: { content: t('sr-create-existing-srs', { n: existingSrUuids.value.length }), accent: 'warning' },
      }),
    ...(formData.type === 'hba' && probeErrorExtras.value),
  }))
  const zfsLocationSelectBindings = useSelect(zfsLocationSelectId, () => ({
    label: t('zfs-pool'),
    ...probeErrorExtras.value,
  }))

  /** Set formData.hostId to the selected pool's master host */
  function selectPoolMaster() {
    if (formData.poolId === undefined) {
      return
    }

    const masterHostId = getPoolById(formData.poolId)?.master

    if (masterHostId !== undefined) {
      formData.hostId = masterHostId
    }
  }

  /** Select pool from page context on form init */
  watch(
    [pools, contextPoolId],
    () => {
      if (formData.poolId !== undefined) {
        return
      }

      formData.poolId = getPoolById(contextPoolId.value)?.id
    },
    { immediate: true }
  )

  /** Select the pool's master host on init, pool change, switch to shared access mode, or when pools are loaded */
  watch(
    [() => formData.poolId, isLocalAccessMode, pools],
    () => {
      if (isLocalAccessMode.value) {
        return
      }

      selectPoolMaster()
    },
    { immediate: true }
  )

  /** Select host from page context on form init if access mode is local */
  watch(
    [poolHosts, contextHostId, isLocalAccessMode],
    () => {
      if (!isLocalAccessMode.value || formData.hostId !== undefined || contextHostId.value === undefined) {
        return
      }

      const host = poolHosts.value.find(poolHost => poolHost.id === contextHostId.value)

      if (host) {
        formData.hostId = host.id
      }
    },
    { immediate: true }
  )

  /**
   * Select the pool's master host when the pool changes
   * Skip if there was no previous pool selection (on form init)
   * Skip if shared access mode: selectPoolMaster already called by the shared access mode watcher
   */
  watch(
    () => formData.poolId,
    (_newPoolId, oldPoolId) => {
      if (oldPoolId === undefined || !isLocalAccessMode.value) {
        return
      }

      selectPoolMaster()
    }
  )

  /** Reset type and type-specific fields when the access mode changes */
  watch(
    () => formData.accessMode,
    () => {
      formData.type = undefined
      formData.device = ''
      formData.server = ''
      formData.path = ''
      formData.username = ''
      formData.password = ''
      formData.useAuth = false
      formData.preferredImageFormats = ''
      formData.nfsVersion = ''
      formData.nfsOptions = ''
      formData.subdirectory = ''
      formData.port = ''
    }
  )

  /** Reset preferred image formats when needed */
  watch(
    () => formData.type,
    type => {
      if (type === undefined || !SR_TYPE_META[type].supportsPreferredImageFormats) {
        formData.preferredImageFormats = ''
      }
    }
  )

  async function validateAndBuildPayload(): Promise<NewSrRestPayload | undefined> {
    const isValid = await validate()

    if (!isValid) {
      return undefined
    }

    const hostId = formData.hostId
    const { type } = formData

    if (hostId === undefined || type === undefined) {
      return undefined
    }

    const input = buildNewSrInput({ ...formData, type }, hostId)

    return buildNewSrRestPayload(input)
  }

  const { open: openEraseConfirmModal } = useTypeToConfirmModal()

  /** Validate the form and build its payload, once the user agreed to erase the device of an SR type that formats it */
  async function submit(): Promise<NewSrRestPayload | undefined> {
    const restPayload = await validateAndBuildPayload()

    if (restPayload === undefined) {
      return undefined
    }

    await waitForExistingSrsCheck()

    if (eraseConfirmDescription.value === undefined) {
      return restPayload
    }

    const response = await openEraseConfirmModal({
      props: {
        accent: 'warning',
        icon: 'status:warning-picto',
        title: t('action:create-sr'),
        description: eraseConfirmDescription.value,
        confirmationText: t('action:create-sr'),
        confirmLabel: t('action:create'),
      },
    })

    return response.event === 'onConfirm' ? restPayload : undefined
  }

  return {
    nameInputBindings,
    descriptionInputBindings,
    accessModeInputBindings,
    poolSelectBindings,
    hostSelectBindings,
    typeSelectBindings,
    type: toRef(formData, 'type'),
    deviceInputBindings,
    serverInputBindings,
    pathInputBindings,
    usernameInputBindings,
    passwordInputBindings,
    useAuth: toRef(formData, 'useAuth'),
    supportsPreferredImageFormats,
    preferredImageFormatsSelectBindings,
    nfsVersionSelectBindings,
    nfsOptionsInputBindings,
    serverPathSelectBindings,
    subdirectoryInputBindings,
    portInputBindings,
    iqnSelectBindings,
    scsiIdSelectBindings,
    zfsLocationSelectBindings,
    isProbing,
    usesServerScan,
    scanServer,
    submit,
  }
}
