import VtsActionItems from '@core/components/menu/VtsActionItems.vue'
import { createGlobalTestConfig } from '@core-test/create-global-test-config.ts'
import { t } from '@core-test/i18n.ts'
import { mount } from '@vue/test-utils'

function findHints({ restricted }: { restricted: boolean }) {
  const wrapper = mount(VtsActionItems, {
    global: createGlobalTestConfig(),
    props: { actions: [{ label: 'Copy', hint: 'Clipboard', restricted, onClick: () => undefined }] },
  })

  return wrapper.findAll('.em-dash-prefix').map(hint => hint.text())
}

it('shows the permission reason in place of the hint of a restricted action', () => {
  expect(findHints({ restricted: true })).toEqual([t('permission-required')])
  expect(findHints({ restricted: false })).toEqual(['Clipboard'])
})
