<template>
  <ul class="package-upgrade-checks">
    <li v-for="check of checks" :key="check.id">
      <UiInfo :accent="ACCENT_BY_STATUS[check.status]" wrap>{{ getCheckMessage(check) }}</UiInfo>
    </li>
  </ul>
</template>

<script lang="ts" setup>
import UiInfo, { type InfoAccent } from '@core/components/ui/info/UiInfo.vue'
import { formatSize } from '@core/utils/size.util.ts'
import type { PackageUpgradeCheck } from '@vates/types'
import { useI18n } from 'vue-i18n'

defineProps<{
  checks: PackageUpgradeCheck[]
}>()

const { t } = useI18n()

const ACCENT_BY_STATUS: Record<PackageUpgradeCheck['status'], InfoAccent> = {
  ok: 'success',
  warning: 'warning',
  error: 'danger',
  unknown: 'muted',
}

function getCheckMessage(check: PackageUpgradeCheck): string {
  switch (check.id) {
    case 'running-tasks':
      return check.count === 0
        ? t('os-updates:check:no-running-task')
        : t('os-updates:check:running-tasks', check.count)
    case 'package-lock':
      return t(`os-updates:check:package-lock-${check.status}`)
    case 'interrupted-installation':
      return check.status === 'ok'
        ? t('os-updates:check:no-interrupted-installation')
        : t('os-updates:check:interrupted-installation')
    case 'disk-space': {
      const sizes = { free: formatSize(check.free, 1), required: formatSize(check.required, 1) }
      return check.status === 'ok'
        ? t('os-updates:check:enough-disk-space', sizes)
        : t('os-updates:check:not-enough-disk-space', sizes)
    }
  }
}
</script>

<style lang="postcss" scoped>
.package-upgrade-checks {
  display: flex;
  flex-direction: column;
  gap: 0.8rem;
  margin: 0;
  padding: 0;
  list-style: none;
}
</style>
