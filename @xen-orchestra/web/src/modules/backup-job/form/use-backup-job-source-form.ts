import { useBackupJobFormRules } from '@/modules/backup-job/composables/use-backup-job-form-rules.composable.ts'
import {
  type BackupJobMirrorVm,
  useBackupJobMirrorVms,
} from '@/modules/backup-job/composables/use-backup-job-mirror-vms.composable.ts'
import { useBackupJobScopeTypeOptions } from '@/modules/backup-job/composables/use-backup-job-scope-type-options.composable.ts'
import { useXoBackedUpVmsUtils } from '@/modules/backup-job/composables/use-xo-backed-up-vms-utils.composable.ts'
import type { FrontXoVmBackupJob } from '@/modules/backup-job/remote-resources/use-xo-backup-job-collection.ts'
import type { BackupJobFormOption, BackupJobScopeType } from '@/modules/backup-job/types/backup-job-form.type.ts'
import {
  type PoolExpressionContext,
  toPoolExpressionContext,
} from '@/modules/backup-job/utils/backup-job-expression-context.util.ts'
import { filterByQuery } from '@/modules/backup-job/utils/filter-by-query.util.ts'
import {
  type FrontXoBackupRepository,
  useXoBackupRepositoryCollection,
} from '@/modules/backup-repository/remote-resources/use-xo-backup-repository-collection.ts'
import { getBackupRepositoryType } from '@/modules/backup-repository/utils/xo-backup-repository-type.util.ts'
import { getBackupRepositoryIcon } from '@/modules/backup-repository/utils/xo-backup-repository.util.ts'
import { type FrontXoPool, useXoPoolCollection } from '@/modules/pool/remote-resources/use-xo-pool-collection.ts'
import { toPoolQueryPreviewItem } from '@/modules/pool/utils/xo-pool-query-preview-item.util.ts'
import { type FrontXoProxy, useXoProxyCollection } from '@/modules/proxy/remote-resources/use-xo-proxy-collection.ts'
import { useVmQueryPreviewItems } from '@/modules/vm/composables/use-vm-query-preview-items.composable.ts'
import { type FrontXoVm, useXoVmCollection } from '@/modules/vm/remote-resources/use-xo-vm-collection.ts'
import { toVmQueryPreviewItem } from '@/modules/vm/utils/xo-vm-query-preview-item.util.ts'
import type { QueryBuilderPreviewItem } from '@core/components/query-builder/VtsQueryBuilderPreview.vue'
import { required, requiredIf, withMessage } from '@core/packages/form-validation'
import { useQueryBuilderSchema } from '@core/packages/query-builder/schema/use-query-builder-schema.ts'
import { useValidatedForm } from '@core/packages/validated-form'
import { useNumberSchema } from '@core/utils/query-builder/use-number-schema.ts'
import { useStringSchema } from '@core/utils/query-builder/use-string-schema.ts'
import { VM_POWER_STATE } from '@vates/types'
import { computed, reactive, watch } from 'vue'
import { useI18n } from 'vue-i18n'

export type BackupJobDataSource = 'vm' | 'mirror' | 'metadata'

export type BackupJobMode = 'delta' | 'full'

export type BackupJobSourceFormData = {
  name: string
  enabled: boolean
  dataSource: BackupJobDataSource
  mode: BackupJobMode
  saveXoConfig: boolean
  savePoolsMetadata: boolean
  proxy: FrontXoProxy['id'] | undefined
  sourceBackupRepository: FrontXoBackupRepository['id'] | undefined
  scopeType: BackupJobScopeType
  vmIds: FrontXoVm['id'][]
  vmFilter: string
  smartModeVms?: FrontXoVmBackupJob['vms']
  poolIds: FrontXoPool['id'][]
  poolFilter: string
}

export type BackupJobSourceForm = ReturnType<typeof useBackupJobSourceForm>

export function useBackupJobSourceForm(
  formData: BackupJobSourceFormData,
  { isEditing = false }: { isEditing?: boolean } = {}
) {
  const { t } = useI18n()

  const { proxies } = useXoProxyCollection()

  const { backupRepositories, areBackupRepositoriesReady } = useXoBackupRepositoryCollection()

  const { vms, areVmsReady } = useXoVmCollection()

  const vmSchema = useQueryBuilderSchema<FrontXoVm>({
    '': useStringSchema(t('any-property')),
    id: useStringSchema(t('id')),
    name_label: useStringSchema(t('name')),
    name_description: useStringSchema(t('description')),
    power_state: useStringSchema(t('power-state'), {
      [VM_POWER_STATE.RUNNING]: t('status:running'),
      [VM_POWER_STATE.HALTED]: t('status:halted'),
      [VM_POWER_STATE.SUSPENDED]: t('status:suspended'),
      [VM_POWER_STATE.PAUSED]: t('status:paused'),
    }),
    'CPUs:number': useNumberSchema(t('vcpus')),
    tags: useStringSchema(t('tags')),
  })

  const { pools, arePoolsReady } = useXoPoolCollection()

  const poolSchema = useQueryBuilderSchema<PoolExpressionContext>({
    '': useStringSchema(t('any-property')),
    name_label: useStringSchema(t('name')),
    description: useStringSchema(t('description')),
    tags: useStringSchema(t('tags')),
  })

  const isMirror = computed(() => formData.dataSource === 'mirror')

  const isMetadata = computed(() => formData.dataSource === 'metadata')

  const isIncremental = computed(() => formData.mode === 'delta')

  const hasPoolSelection = computed(() => isMetadata.value && formData.savePoolsMetadata)

  const hasVmSelection = computed(() => formData.dataSource === 'vm' || isMirror.value)

  const { mirrorVms, mirrorVmSchema, areMirrorVmsReady } = useBackupJobMirrorVms(
    () => formData.sourceBackupRepository,
    () => formData.mode,
    isMirror
  )

  watch(
    () => [formData.sourceBackupRepository, formData.mode],
    () => {
      if (!isMirror.value) {
        return
      }

      formData.vmIds = []
      formData.vmFilter = ''
    }
  )

  const vmSelectionSchema = computed(() => (isMirror.value ? mirrorVmSchema : vmSchema))

  const smartModeCriteria = computed(() => (formData.scopeType === 'smart' ? formData.smartModeVms : undefined))

  const { backedUpVms: smartModeMatchedVms } = useXoBackedUpVmsUtils(() => smartModeCriteria.value ?? {})

  const matchedVms = computed(() =>
    smartModeCriteria.value !== undefined ? smartModeMatchedVms.value : filterByQuery(vms.value, formData.vmFilter)
  )

  const selectedVms = computed(() => vms.value.filter(vm => formData.vmIds.includes(vm.id)))

  const matchedVmItems = useVmQueryPreviewItems(matchedVms)

  const selectedVmItems = useVmQueryPreviewItems(selectedVms)

  function toMirrorVmPreviewItems(mirrorVms: BackupJobMirrorVm[]): QueryBuilderPreviewItem[] {
    return mirrorVms.map(mirrorVm => toVmQueryPreviewItem(mirrorVm.id, mirrorVm.name_label, mirrorVm.powerState))
  }

  const matchedSelectionItems = computed(() =>
    isMirror.value ? toMirrorVmPreviewItems(filterByQuery(mirrorVms.value, formData.vmFilter)) : matchedVmItems.value
  )

  const selectedSelectionItems = computed(() =>
    isMirror.value
      ? toMirrorVmPreviewItems(mirrorVms.value.filter(mirrorVm => formData.vmIds.includes(mirrorVm.id)))
      : selectedVmItems.value
  )

  function toPoolPreviewItems(selectedPools: FrontXoPool[]): QueryBuilderPreviewItem[] {
    return selectedPools.map(pool => toPoolQueryPreviewItem(pool.id, pool.name_label))
  }

  const matchedPoolItems = computed(() =>
    toPoolPreviewItems(filterByQuery(pools.value, formData.poolFilter, toPoolExpressionContext))
  )

  const selectedPoolItems = computed(() =>
    toPoolPreviewItems(pools.value.filter(pool => formData.poolIds.includes(pool.id)))
  )

  const { dynamicSelectionRules } = useBackupJobFormRules()

  const { useField, useFormSelect, useSelect, validate, reset } = useValidatedForm(formData, {
    errors: {
      onSubmit: () => ({
        name: {
          required: withMessage(required, () => t('name-required')),
        },
        sourceBackupRepository: {
          requiredIf: withMessage(
            requiredIf(() => isMirror.value),
            () => t('source-backup-repository-mandatory')
          ),
        },
        vmIds: {
          atLeastOne: withMessage(
            () => !hasVmSelection.value || formData.scopeType !== 'manual' || formData.vmIds.length > 0,
            () => t('select-at-least-one-object')
          ),
        },
        vmFilter: dynamicSelectionRules(
          () => hasVmSelection.value && formData.scopeType === 'smart' && smartModeCriteria.value === undefined
        ),
        poolIds: {
          atLeastOne: withMessage(
            () => !hasPoolSelection.value || formData.scopeType !== 'manual' || formData.poolIds.length > 0,
            () => t('select-at-least-one-object')
          ),
        },
        poolFilter: dynamicSelectionRules(() => hasPoolSelection.value && formData.scopeType === 'smart'),
        savePoolsMetadata: {
          atLeastOneOption: withMessage(
            () => !isMetadata.value || formData.saveXoConfig || formData.savePoolsMetadata,
            () => t('select-at-least-one-option')
          ),
        },
      }),
    },
  })

  const dataSourceLabels = computed<Record<BackupJobDataSource, string>>(() => ({
    vm: t('vms-on-sr'),
    mirror: t('vms-on-br'),
    metadata: t('pool-metadata-and-xo-config'),
  }))

  function getDataSourceLabel(dataSource: BackupJobDataSource): string {
    return dataSourceLabels.value[dataSource]
  }

  const dataSourceOptions = computed<BackupJobFormOption<BackupJobDataSource>[]>(() => [
    { label: dataSourceLabels.value.vm, value: 'vm' },
    { label: dataSourceLabels.value.mirror, value: 'mirror' },
    { label: dataSourceLabels.value.metadata, value: 'metadata' },
  ])

  const statusOptions = computed<BackupJobFormOption<'enabled' | 'disabled'>[]>(() => [
    { label: t('action:enable'), value: 'enabled' },
    { label: t('action:disable'), value: 'disabled' },
  ])

  const modeLabels = computed<Record<BackupJobMode, string>>(() => ({
    delta: t('incremental'),
    full: t('full'),
  }))

  function getModeLabel(mode: BackupJobMode): string {
    return modeLabels.value[mode]
  }

  const modeOptions = computed<BackupJobFormOption<BackupJobMode>[]>(() => [
    { label: modeLabels.value.delta, value: 'delta' },
    { label: modeLabels.value.full, value: 'full' },
  ])

  const { id: proxySelectId } = useFormSelect('proxy', proxies, {
    searchable: true,
    disabled: () => isEditing,
    emptyOption: { label: t('none'), value: undefined },
    option: { label: 'name', value: 'id' },
  })

  const compatibleSourceBackupRepositories = computed(() =>
    backupRepositories.value.filter(br => br.proxy === formData.proxy)
  )

  watch(compatibleSourceBackupRepositories, brs => {
    if (!areBackupRepositoriesReady.value) {
      return
    }

    if (formData.sourceBackupRepository !== undefined && !brs.some(br => br.id === formData.sourceBackupRepository)) {
      formData.sourceBackupRepository = undefined
    }
  })

  const { id: sourceBackupRepositorySelectId } = useFormSelect(
    'sourceBackupRepository',
    compatibleSourceBackupRepositories,
    {
      searchable: true,
      required: true,
      option: {
        label: 'name',
        value: 'id',
        properties: br => ({ icon: getBackupRepositoryIcon(br, getBackupRepositoryType(br.url)) }),
      },
    }
  )

  const { getScopeTypeLabel, scopeTypeOptions } = useBackupJobScopeTypeOptions(() =>
    isMetadata.value ? t('all-objects-pools') : t('all-objects-vms')
  )

  const bindings = reactive({
    name: useField('name', () => ({ label: t('name'), required: true })),
    enabled: useField('enabled', () => ({ label: t('status'), options: statusOptions.value })),
    dataSource: useField('dataSource', () => ({
      label: t('data-source'),
      options: dataSourceOptions.value,
      disabled: isEditing,
      disabledReason: isEditing ? t('data-source-cannot-be-changed-after-creation') : undefined,
    })),
    mode: useField('mode', () => ({
      label: t('backup-mode'),
      options: modeOptions.value,
      disabled: isEditing,
      disabledReason: isEditing ? t('backup-mode-cannot-be-changed-after-creation') : undefined,
    })),
    saveXoConfig: useField('saveXoConfig', () => ({ label: t('save-xo-config') })),
    savePoolsMetadata: useField('savePoolsMetadata', () => ({ label: t('save-pools-metadata') })),
    proxy: useSelect(proxySelectId, () => ({
      label: t('source-proxy'),
      disabledReason: isEditing ? t('proxy-cannot-be-changed-after-creation') : undefined,
      info:
        formData.proxy !== undefined
          ? t('only-backup-repositories-using-this-proxy')
          : t('only-backup-repositories-without-proxy'),
    })),
    sourceBackupRepository: useSelect(sourceBackupRepositorySelectId, () => ({
      label: t('source-backup-repository'),
    })),
    vmIds: useField('vmIds'),
    vmFilter: useField('vmFilter'),
    poolIds: useField('poolIds'),
    poolFilter: useField('poolFilter'),
    scopeType: useField('scopeType', () => ({ label: t('scope-type'), options: scopeTypeOptions.value })),
  })

  return {
    formData,
    bindings,
    vms,
    areVmsReady,
    mirrorVms,
    mirrorVmSchema,
    areMirrorVmsReady,
    isMirror,
    isMetadata,
    isIncremental,
    hasVmSelection,
    smartModeCriteria,
    vmSelectionSchema,
    matchedSelectionItems,
    selectedSelectionItems,
    pools,
    arePoolsReady,
    hasPoolSelection,
    poolSchema,
    matchedPoolItems,
    selectedPoolItems,
    validate,
    reset,
    getDataSourceLabel,
    getModeLabel,
    getScopeTypeLabel,
  }
}
