import {
  decimal,
  defineFormValidationConfig,
  integer,
  minValue,
  outOfRange,
  required,
  withMessage,
} from '@core/packages/form-validation'
import { useI18n } from 'vue-i18n'

export const formValidationConfig = defineFormValidationConfig({
  rules: () => {
    const { t } = useI18n()

    return {
      required: withMessage(required, () => t('form:error:required')),
      decimal: withMessage(decimal, () => t('form:error:numeric')),
      integer: withMessage(integer, () => t('form:error:integer')),
      minValue: withMessage(minValue, ({ $params: [min] }) => t('form:error:minimum', { min })),
      outOfRange: withMessage(outOfRange, ({ $params: [min, max] }) => t('form:warning:out-of-range', { min, max })),
    }
  },
})
