import { type HostProbe, probeHost } from '@/modules/host/utils/xo-host-probe.util.ts'
import type {
  HbaDevice,
  IscsiIqn,
  IscsiLun,
  NewSrFormData,
  NfsExport,
  ZfsPools,
} from '@/modules/storage-repository/types/xo-sr-create.type.ts'
import { useApiErrorMessage } from '@/shared/composables/api-error-message.composable.ts'
import { computed, ref, watch } from 'vue'

type ProbeAnswer<TResult> = { isStale: true } | { isStale: false; result: TResult | undefined }

export function useNewSrProbe(formData: NewSrFormData) {
  const { getErrorMessage } = useApiErrorMessage()

  const nfsExports = ref<NfsExport[]>()
  const iscsiIqns = ref<IscsiIqn[]>()
  const iscsiLuns = ref<IscsiLun[]>()
  const hbaDevices = ref<HbaDevice[]>()
  const zfsPools = ref<ZfsPools>()
  const existingSrUuids = ref<string[] | undefined>([])
  const pendingProbeCount = ref(0)
  const isProbing = computed(() => pendingProbeCount.value > 0)
  const probeError = ref<string>()

  const latestProbeIds = { devices: 0, server: 0, luns: 0, existingSrs: 0 }

  type ProbeKind = keyof typeof latestProbeIds

  function discardProbe(kind: ProbeKind) {
    latestProbeIds[kind]++
  }

  async function probe<TResult>(kind: ProbeKind, hostProbe: HostProbe, body?: object): Promise<ProbeAnswer<TResult>> {
    discardProbe(kind)

    const probeId = latestProbeIds[kind]
    const { hostId } = formData

    if (hostId === undefined) {
      return { isStale: false, result: undefined }
    }

    pendingProbeCount.value++
    probeError.value = undefined

    try {
      const result = await probeHost<TResult>(hostId, hostProbe, body)

      return probeId === latestProbeIds[kind] ? { isStale: false, result } : { isStale: true }
    } catch (error) {
      if (probeId !== latestProbeIds[kind]) {
        return { isStale: true }
      }

      probeError.value = getErrorMessage(error)

      return { isStale: false, result: undefined }
    } finally {
      pendingProbeCount.value--
    }
  }

  function getIscsiTargetBody() {
    return {
      targetIp: formData.server,
      ...(formData.port !== '' && { port: Number(formData.port) }),
      ...(formData.useAuth && { chapUser: formData.username, chapPassword: formData.password }),
    }
  }

  async function scanServer() {
    if (formData.type === 'nfs' || formData.type === 'nfsiso') {
      const answer = await probe<NfsExport[]>('server', 'nfs', {
        server: formData.server,
        ...(formData.nfsVersion !== '' && { nfsVersion: formData.nfsVersion }),
      })

      if (!answer.isStale) {
        nfsExports.value = answer.result
      }

      return
    }

    const answer = await probe<IscsiIqn[]>('server', 'iscsi_iqns', getIscsiTargetBody())

    if (answer.isStale) {
      return
    }

    iscsiIqns.value = answer.result

    if (iscsiIqns.value?.length === 1) {
      formData.iqn = iscsiIqns.value[0]
    }
  }

  function resetServerScan() {
    discardProbe('server')
    nfsExports.value = undefined
    iscsiIqns.value = undefined
    formData.serverPath = ''
    formData.iqn = undefined
  }

  watch(
    [() => formData.hostId, () => formData.type],
    async ([, type]) => {
      resetServerScan()
      discardProbe('devices')
      hbaDevices.value = undefined
      zfsPools.value = undefined
      probeError.value = undefined
      formData.scsiId = ''
      formData.zfsLocation = ''

      if (type === 'hba') {
        const answer = await probe<HbaDevice[]>('devices', 'hba')

        if (answer.isStale) {
          return
        }

        hbaDevices.value = answer.result

        if (hbaDevices.value?.length === 1) {
          formData.scsiId = hbaDevices.value[0].scsiId
        }
      } else if (type === 'zfs') {
        const answer = await probe<ZfsPools>('devices', 'zfs')

        if (!answer.isStale) {
          zfsPools.value = answer.result
        }
      }
    },
    { immediate: true }
  )

  watch(
    () => [formData.server, formData.nfsVersion, formData.port, formData.useAuth, formData.username, formData.password],
    resetServerScan
  )

  watch(
    () => formData.iqn,
    async iqn => {
      discardProbe('luns')
      iscsiLuns.value = undefined

      if (formData.type === 'iscsi') {
        formData.scsiId = ''
      }

      if (iqn === undefined) {
        return
      }

      const answer = await probe<IscsiLun[]>('luns', 'iscsi_luns', {
        ...getIscsiTargetBody(),
        targetIp: iqn.ip,
        targetIqn: iqn.iqn,
      })

      if (answer.isStale) {
        return
      }

      iscsiLuns.value = answer.result

      if (iscsiLuns.value?.length === 1) {
        formData.scsiId = iscsiLuns.value[0].scsiId
      }
    }
  )

  async function checkExistingSrs(scsiId: string) {
    discardProbe('existingSrs')

    const { type, iqn } = formData
    let answer: ProbeAnswer<string[]>

    existingSrUuids.value = undefined

    if (scsiId !== '' && type === 'hba') {
      answer = await probe<string[]>('existingSrs', 'hba_exists', { scsiId })
    } else if (scsiId !== '' && type === 'iscsi' && iqn !== undefined) {
      answer = await probe<string[]>('existingSrs', 'iscsi_exists', {
        ...getIscsiTargetBody(),
        targetIp: iqn.ip,
        targetIqn: iqn.iqn,
        scsiId,
      })
    } else {
      existingSrUuids.value = []

      return
    }

    if (!answer.isStale) {
      existingSrUuids.value = answer.result
    }
  }

  let existingSrsCheck = Promise.resolve()

  watch(
    () => formData.scsiId,
    scsiId => {
      existingSrsCheck = checkExistingSrs(scsiId)
    }
  )

  async function waitForExistingSrsCheck() {
    let check: Promise<void>

    do {
      check = existingSrsCheck
      await check
    } while (check !== existingSrsCheck)
  }

  return {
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
  }
}
