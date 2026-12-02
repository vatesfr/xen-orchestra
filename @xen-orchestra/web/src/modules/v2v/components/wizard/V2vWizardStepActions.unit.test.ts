import V2vWizardStepActions from '@/modules/v2v/components/wizard/V2vWizardStepActions.vue'
import { createGlobalTestConfig } from '@/test/global-test-config.ts'
import { t } from '@/test/i18n.ts'
import UiButton from '@core/components/ui/button/UiButton.vue'
import { itEmitsOnClick } from '@core-test/emits-on-click.ts'
import { findButtonLabels } from '@core-test/get-button.ts'
import { mount } from '@vue/test-utils'
import { h } from 'vue'

const NEXT_LABEL = 'next step'

function mountActions() {
  return mount(V2vWizardStepActions, {
    slots: { default: () => h(UiButton, { accent: 'brand', variant: 'primary', size: 'medium' }, () => NEXT_LABEL) },
    global: createGlobalTestConfig(),
  })
}

it('offers to go back, then the action of the step', () => {
  const wrapper = mountActions()

  expect(findButtonLabels(wrapper)).toEqual([t('action:back'), NEXT_LABEL])
})

itEmitsOnClick('goes back', mountActions, t('action:back'), 'back')
