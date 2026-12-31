import BackupJobReviewSection from '@/modules/backup-job/components/form/review/BackupJobReviewSection.vue'
import { createGlobalTestConfig } from '@/test/global-test-config.ts'
import { t } from '@/test/i18n.ts'
import { getButton } from '@core-test/get-button.ts'
import { mount } from '@vue/test-utils'

function mountSection() {
  return mount(BackupJobReviewSection, {
    props: { title: 'Section title' },
    slots: { default: '<p class="content">Section content</p>' },
    global: createGlobalTestConfig(),
  })
}

it('shows the title and the content of the section', () => {
  const wrapper = mountSection()

  expect(wrapper.text()).toContain('Section title')
  expect(wrapper.get('.content').text()).toBe('Section content')
})

describe('edit', () => {
  it('emits edit from the edit button', async () => {
    const wrapper = mountSection()

    await getButton(wrapper, t('action:edit')).trigger('click')

    expect(wrapper.emitted('edit')).toHaveLength(1)
  })
})
