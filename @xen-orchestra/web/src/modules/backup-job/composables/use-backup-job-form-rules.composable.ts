import { and, applyIf, decimal, minValue, queryFilter, requiredIf, withMessage } from '@core/packages/form-validation'
import { useI18n } from 'vue-i18n'

export function useBackupJobFormRules() {
  const { t } = useI18n()

  function atLeast(min: number, isActive: () => boolean) {
    // `minValue` alone accepts `NaN`, the value of a number input holding invalid text
    return withMessage(applyIf(isActive, and(decimal, minValue(min))), () => t('must-be-at-least-n', { n: min }))
  }

  function calendarRules(isActive: () => boolean, getWeekDays: () => number[]) {
    return {
      monthDays: {
        requiredIf: withMessage(
          requiredIf(() => isActive() && getWeekDays().length === 0),
          () => t('select-at-least-one-day')
        ),
      },
      hours: {
        requiredIf: withMessage(requiredIf(isActive), () => t('select-at-least-one-hour')),
      },
    }
  }

  function dynamicSelectionRules(isActive: () => boolean, noMatch?: { isEmpty: () => boolean; message: () => string }) {
    return {
      requiredIf: withMessage(requiredIf(isActive), () => t('query-required')),
      queryFilter: withMessage(queryFilter, () => t('invalid-query')),
      ...(noMatch !== undefined && {
        atLeastOneMatch: withMessage(() => !isActive() || !noMatch.isEmpty(), noMatch.message),
      }),
    }
  }

  return {
    atLeast,
    calendarRules,
    dynamicSelectionRules,
  }
}
