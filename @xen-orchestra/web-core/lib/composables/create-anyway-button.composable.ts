import { computed, type MaybeRefOrGetter, toValue } from 'vue'
import { useI18n } from 'vue-i18n'

// The confirm button of a creation form turns to "Create anyway", in warning accent, once a warning is displayed.
// Otherwise the accent is left undefined, for overlay buttons to keep the accent of their overlay
export function useCreateAnywayButton(hasWarnings: MaybeRefOrGetter<boolean>) {
  const { t } = useI18n()

  const accent = computed(() => (toValue(hasWarnings) ? 'warning' : undefined))

  const label = computed(() => (toValue(hasWarnings) ? t('action:create-anyway') : t('action:create')))

  return { accent, label }
}
