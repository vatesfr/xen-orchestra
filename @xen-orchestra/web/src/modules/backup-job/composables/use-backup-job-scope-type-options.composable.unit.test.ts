import { useBackupJobScopeTypeOptions } from '@/modules/backup-job/composables/use-backup-job-scope-type-options.composable.ts'
import type { BackupJobScopeType } from '@/modules/backup-job/types/backup-job-form.type.ts'
import { itLabels } from '@/test/form-cases.ts'
import { t } from '@/test/i18n.ts'
import { mountComposable } from '@/test/mount-composable.ts'
import { type MaybeRefOrGetter, nextTick, ref } from 'vue'

function mountScopeTypeOptions(allLabel: MaybeRefOrGetter<string> = 'All the objects') {
  return mountComposable(() => useBackupJobScopeTypeOptions(allLabel)).wrapper.vm
}

describe('getScopeTypeLabel', () => {
  itLabels(mountScopeTypeOptions, (options, scopeType: BackupJobScopeType) => options.getScopeTypeLabel(scopeType), [
    ['all', 'All the objects'],
    ['manual', t('manual-selection')],
    ['smart', t('dynamic-selection')],
  ])

  it('follows the label of every object', async () => {
    const allLabel = ref('All the VMs')
    const options = mountScopeTypeOptions(allLabel)

    allLabel.value = 'All the pools'
    await nextTick()

    expect(options.getScopeTypeLabel('all')).toBe('All the pools')
  })
})

describe('scopeTypeOptions', () => {
  it('offers every object, a manual selection, then a dynamic one', () => {
    expect(mountScopeTypeOptions().scopeTypeOptions).toEqual([
      { label: 'All the objects', value: 'all' },
      { label: t('manual-selection'), value: 'manual' },
      { label: t('dynamic-selection'), value: 'smart' },
    ])
  })
})
