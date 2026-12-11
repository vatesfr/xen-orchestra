import type { ButtonAccent } from '@core/components/ui/button/UiButton.vue'
import { computed, type MaybeRefOrGetter, toValue } from 'vue'
import { useI18n } from 'vue-i18n'

// The confirm button of a creation form turns to "Create anyway", in warning accent, once a warning is displayed.
// Otherwise it takes the default accent, which is left undefined for overlay buttons to keep the accent of their overlay
export function useCreateAnywayButton<TDefaultAccent extends ButtonAccent | undefined = undefined>(
  hasWarnings: MaybeRefOrGetter<boolean>,
  defaultAccent?: TDefaultAccent
) {
  const { t } = useI18n()

  // The cast keeps the accent defined when a default is given: TDefaultAccent is undefined only when it is omitted
  const accent = computed(() => (toValue(hasWarnings) ? 'warning' : defaultAccent) as 'warning' | TDefaultAccent)

  const label = computed(() => (toValue(hasWarnings) ? t('action:create-anyway') : t('action:create')))

  return { accent, label }
}
