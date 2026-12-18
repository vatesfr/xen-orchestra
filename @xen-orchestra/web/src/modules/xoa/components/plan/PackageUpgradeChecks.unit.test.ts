import PackageUpgradeChecks from '@/modules/xoa/components/plan/PackageUpgradeChecks.vue'
import { createGlobalTestConfig } from '@/test/global-test-config.ts'
import { t } from '@/test/i18n.ts'
import UiInfo from '@core/components/ui/info/UiInfo.vue'
import { formatSize } from '@core/utils/size.util.ts'
import type { PackageUpgradeCheck } from '@vates/types'
import { mount } from '@vue/test-utils'

function findChecks(checks: PackageUpgradeCheck[]) {
  const wrapper = mount(PackageUpgradeChecks, { props: { checks }, global: createGlobalTestConfig() })

  return wrapper.findAllComponents(UiInfo).map(info => [info.props('accent'), info.text()])
}

it('shows a passed check as a success', () => {
  expect(
    findChecks([
      { id: 'running-tasks', status: 'ok', count: 0 },
      { id: 'package-lock', status: 'ok' },
      { id: 'interrupted-installation', status: 'ok', report: '' },
      { id: 'disk-space', status: 'ok', free: 5e9, required: 1e6 },
    ])
  ).toEqual([
    ['success', t('os-updates:check:no-running-task')],
    ['success', t('os-updates:check:package-lock-ok')],
    ['success', t('os-updates:check:no-interrupted-installation')],
    ['success', t('os-updates:check:enough-disk-space', { free: formatSize(5e9, 1), required: formatSize(1e6, 1) })],
  ])
})

it('shows the running tasks as a warning, with their count', () => {
  expect(findChecks([{ id: 'running-tasks', status: 'warning', count: 2 }])).toEqual([
    ['warning', t('os-updates:check:running-tasks', 2)],
  ])
})

it('shows what would make the upgrade fail as a danger', () => {
  expect(
    findChecks([
      { id: 'package-lock', status: 'error' },
      { id: 'interrupted-installation', status: 'error', report: 'The following packages are only half configured' },
      { id: 'disk-space', status: 'error', free: 1e6, required: 5e9 },
    ])
  ).toEqual([
    ['danger', t('os-updates:check:package-lock-error')],
    ['danger', t('os-updates:check:interrupted-installation')],
    ['danger', t('os-updates:check:not-enough-disk-space', { free: formatSize(1e6, 1), required: formatSize(5e9, 1) })],
  ])
})

it('shows a check which could not run as muted', () => {
  expect(findChecks([{ id: 'package-lock', status: 'unknown' }])).toEqual([
    ['muted', t('os-updates:check:package-lock-unknown')],
  ])
})
