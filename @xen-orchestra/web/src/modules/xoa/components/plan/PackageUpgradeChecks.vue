<template>
  <ul class="package-upgrade-checks">
    <li v-for="check of notPassedChecks" :key="check.id">
      <UiInfo :accent="ACCENT_BY_STATUS[check.status]" wrap>{{ getCheckMessage(check) }}</UiInfo>
    </li>
    <li v-if="passedCheckCount > 0">
      <UiInfo accent="success" wrap>
        {{
          notPassedChecks.length === 0
            ? t('os-updates:all-checks-passed')
            : t('os-updates:n-other-checks-passed', passedCheckCount)
        }}
      </UiInfo>
    </li>
  </ul>
</template>

<script lang="ts" setup>
import UiInfo, { type InfoAccent } from '@core/components/ui/info/UiInfo.vue'
import { formatSize } from '@core/utils/size.util.ts'
import type { PackageUpgradeCheck } from '@vates/types'
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'

const { checks } = defineProps<{
  checks: PackageUpgradeCheck[]
}>()

const { t } = useI18n()

type NotPassedStatus = Exclude<PackageUpgradeCheck['status'], 'ok'>

type NotPassedCheck = PackageUpgradeCheck & { status: NotPassedStatus }

const ACCENT_BY_STATUS: Record<NotPassedStatus, InfoAccent> = {
  warning: 'warning',
  error: 'danger',
  unknown: 'muted',
}

function isNotPassed(check: PackageUpgradeCheck): check is NotPassedCheck {
  return check.status !== 'ok'
}

// the passed checks are only counted: the ones to look at come first
const notPassedChecks = computed(() => checks.filter(isNotPassed))

const passedCheckCount = computed(() => checks.length - notPassedChecks.value.length)

// why `check` did not pass
function getCheckMessage(check: PackageUpgradeCheck): string {
  switch (check.id) {
    case 'running-tasks':
      return t('os-updates:check:running-tasks', check.count)
    case 'package-lock':
      return check.status === 'unknown'
        ? t('os-updates:check:package-lock-unknown')
        : t('os-updates:check:package-lock-error')
    case 'interrupted-installation':
      return t('os-updates:check:interrupted-installation')
    case 'disk-space':
      return t('os-updates:check:not-enough-disk-space', {
        free: formatSize(check.free, 1),
        required: formatSize(check.required, 1),
      })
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
