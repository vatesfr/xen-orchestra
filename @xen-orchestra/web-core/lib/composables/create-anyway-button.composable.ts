import type { ButtonAccent } from '@core/components/ui/button/UiButton.vue'
import { computed, type MaybeRefOrGetter, toValue } from 'vue'
import { useI18n } from 'vue-i18n'

// The confirm button of a creation form turns to "Create anyway", in warning accent, once only warnings are displayed.
// Otherwise its accent is left undefined, so that the button keeps its own default accent
export function useCreateAnywayButton(hasWarningsOnly: MaybeRefOrGetter<boolean>) {
  const { t } = useI18n()

  const accent = computed<ButtonAccent | undefined>(() => (toValue(hasWarningsOnly) ? 'warning' : undefined))

  const label = computed(() => (toValue(hasWarningsOnly) ? t('action:create-anyway') : t('action:create')))

  return { accent, label }
}
