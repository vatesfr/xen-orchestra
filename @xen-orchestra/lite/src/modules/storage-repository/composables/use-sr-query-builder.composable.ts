import type { SrAllocationStrategy } from '@/libs/sr.ts'
import { percent } from '@/libs/utils.ts'
import type { XenApiPool, XenApiSr } from '@/libs/xen-api/xen-api.types.ts'
import { useGetPbdsInScope } from '@/modules/storage-repository/composables/sr-utils.composable.ts'
import { getPbdsConnectionStatus } from '@/modules/storage-repository/utils/pbd.util.ts'
import { useHostStore } from '@/stores/xen-api/host.store.ts'
import { usePbdStore } from '@/stores/xen-api/pbd.store.ts'
import { useSrStore } from '@/stores/xen-api/sr.store.ts'
import { useVdiStore } from '@/stores/xen-api/vdi.store.ts'
import type { SrScope } from '@core/types/storage-repository.type.ts'
import { useQueryBuilderSchema } from '@core/packages/query-builder/schema/use-query-builder-schema.ts'
import { useQueryBuilderFilter } from '@core/packages/query-builder/use-query-builder-filter.ts'
import { CONNECTION_STATUS } from '@core/types/connection.ts'
import { useBooleanSchema } from '@core/utils/query-builder/use-boolean-schema.ts'
import { useNumberSchema } from '@core/utils/query-builder/use-number-schema.ts'
import { useStringSchema } from '@core/utils/query-builder/use-string-schema.ts'
import { toComputed } from '@core/utils/to-computed.util.ts'
import { computed, type MaybeRefOrGetter } from 'vue'
import { useI18n } from 'vue-i18n'

const ONE_GB = 1024 ** 3

type SrStatus = ReturnType<typeof getPbdsConnectionStatus>

export type SrFilterableData = XenApiSr & {
  status: SrStatus
  isDefault: boolean
  usedSpace: number
  provisioning: SrAllocationStrategy
  isHa: boolean
  hostNames: string[]
  vdisCount: number
  snapshotVdisCount: number
}

export function useSrQueryBuilder(
  id: string,
  rawSrs: MaybeRefOrGetter<XenApiSr[]>,
  {
    pool: rawPool,
    scope: rawScope,
    ...filterOptions
  }: Parameters<typeof useQueryBuilderFilter>[2] & {
    pool: MaybeRefOrGetter<XenApiPool>
    scope: MaybeRefOrGetter<SrScope>
  }
) {
  const { t } = useI18n()

  const { isDefaultSr, isHaSr, getAllocationStrategy } = useSrStore().subscribe()
  const { getPbdsInScope } = useGetPbdsInScope()
  const { getPbdsForSr } = usePbdStore().subscribe()
  const { getByOpaqueRef: getHostByOpaqueRef } = useHostStore().subscribe()
  const { getByOpaqueRef: getVdiByOpaqueRef } = useVdiStore().subscribe()

  const srs = toComputed(rawSrs)
  const pool = toComputed(rawPool)
  const scope = toComputed(rawScope)

  const filterableSrs = computed(() =>
    srs.value.map(sr => {
      const vdis = sr.VDIs.map(vdiRef => getVdiByOpaqueRef(vdiRef)).filter(vdi => vdi !== undefined)
      const vdisCount = vdis.filter(vdi => !vdi.is_a_snapshot).length

      return {
        ...sr,
        status: getPbdsConnectionStatus(getPbdsInScope(sr, scope.value)),
        isDefault: isDefaultSr(sr, pool.value),
        usedSpace: sr.physical_size === 0 ? 0 : percent(sr.physical_utilisation, sr.physical_size, 0),
        provisioning: getAllocationStrategy(sr) ?? 'unknown',
        isHa: isHaSr(sr, pool.value),
        hostNames: getPbdsForSr(sr.$ref).map(pbd => getHostByOpaqueRef(pbd.host)?.name_label ?? ''),
        vdisCount,
        snapshotVdisCount: vdis.length - vdisCount,
      } satisfies SrFilterableData
    })
  )

  const { items, filter } = useQueryBuilderFilter(id, filterableSrs, filterOptions)

  const schema = useQueryBuilderSchema<SrFilterableData>({
    '': useStringSchema(t('any-property')),
    name_label: useStringSchema(t('name')),
    status: useStringSchema(t('status'), {
      [CONNECTION_STATUS.CONNECTED]: t('connected'),
      [CONNECTION_STATUS.PARTIALLY_CONNECTED]: t('partially-connected'),
      [CONNECTION_STATUS.DISCONNECTED]: t('disconnected'),
    } satisfies Record<SrStatus, string>),
    isDefault: useBooleanSchema(t('default-storage-repository'), {
      true: t('yes'),
      false: t('no'),
    }),
    name_description: useStringSchema(t('description')),
    type: useStringSchema(t('storage-format')),
    shared: useBooleanSchema(t('access-mode'), {
      true: t('shared'),
      false: t('local'),
    }),
    usedSpace: useNumberSchema(t('used-space'), {
      10: t('n-percent', { n: 10 }),
      20: t('n-percent', { n: 20 }),
      30: t('n-percent', { n: 30 }),
      40: t('n-percent', { n: 40 }),
      50: t('n-percent', { n: 50 }),
      60: t('n-percent', { n: 60 }),
      70: t('n-percent', { n: 70 }),
      80: t('n-percent', { n: 80 }),
      90: t('n-percent', { n: 90 }),
      100: t('n-percent', { n: 100 }),
    }),
    tags: useStringSchema(t('tags')),
    // "thin" and "thick" are technical names, not translated
    provisioning: useStringSchema(t('provisioning'), {
      thin: 'thin',
      thick: 'thick',
      unknown: t('unknown'),
    } satisfies Record<SrAllocationStrategy, string>),
    isHa: useBooleanSchema(t('high-availability'), {
      true: t('enabled'),
      false: t('disabled'),
    }),
    physical_size: useNumberSchema(t('total-space'), {
      [64 * ONE_GB]: t('n-gb', { n: 64 }),
      [128 * ONE_GB]: t('n-gb', { n: 128 }),
      [256 * ONE_GB]: t('n-gb', { n: 256 }),
      [512 * ONE_GB]: t('n-gb', { n: 512 }),
      [1024 * ONE_GB]: t('n-gb', { n: 1024 }),
      [2048 * ONE_GB]: t('n-gb', { n: 2048 }),
      [4096 * ONE_GB]: t('n-gb', { n: 4096 }),
    }),
    hostNames: useStringSchema(t('hosts')),
    vdisCount: useNumberSchema(t('vdis')),
    snapshotVdisCount: useNumberSchema(t('snapshot-vdis')),
    uuid: useStringSchema(t('uuid')),
  })

  return { items, filter, schema }
}
