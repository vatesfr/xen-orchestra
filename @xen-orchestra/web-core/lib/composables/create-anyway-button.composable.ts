import { computed, type MaybeRefOrGetter, toValue } from 'vue'
import { useI18n } from 'vue-i18n'

// Without warnings, the accent is left undefined for overlay buttons to keep the accent of their overlay
export function useCreateAnywayButton(hasWarnings: MaybeRefOrGetter<boolean>) {
  const { t } = useI18n()

  const accent = computed(() => (toValue(hasWarnings) ? 'warning' : undefined))

  const label = computed(() => (toValue(hasWarnings) ? t('action:create-anyway') : t('action:create')))

  return { accent, label }
}
