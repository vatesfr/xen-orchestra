import VdfSharedDraft from '@/modules/vdf/components/draft/VdfSharedDraft.vue'
import { ApiError } from '@/shared/error/api.error.ts'
import { fetchGet, fetchPost } from '@/shared/utils/fetch.util.ts'
import { createGlobalTestConfig } from '@/test/global-test-config.ts'
import { t } from '@/test/i18n.ts'
import { mockedExport } from '@/test/spy-on-module.ts'
import { flushPromises, mount } from '@vue/test-utils'

const get = mockedExport(fetchGet)
const post = mockedExport(fetchPost)
const local = {
  baseDocId: 'published',
  baseDocument: { groups: {}, policies: [] },
  document: { groups: { web: { tags: ['web'] } }, policies: [] },
  updatedAt: 123,
}
const copy = { ...local, version: 'v1', author: 'Alice' }

async function editor(shared: typeof copy | null) {
  get.mockResolvedValueOnce({ draft: shared })
  const wrapper = mount(VdfSharedDraft, { props: { scopeId: 'pool', draft: local }, global: createGlobalTestConfig() })
  await flushPromises()
  async function click(key: string) {
    await wrapper
      .findAll('button')
      .find(button => button.text() === t(key))!
      .trigger('click')
    await flushPromises()
  }
  return { wrapper, click }
}

it('keeps the working copy on a concurrent first save and reloads on request', async () => {
  const { wrapper, click } = await editor(null)
  post.mockRejectedValueOnce(new ApiError('conflict', { status: 409 }))
  await click('firewall:shared:save')
  expect(post).toHaveBeenCalledWith('plugins/vdf/pools/pool/actions/save_draft', {
    expectedVersion: '',
    snapshot: JSON.stringify(local),
  })
  expect(wrapper.text()).toContain(t('firewall:shared:conflict'))
  get.mockResolvedValueOnce({ draft: copy })
  await click('firewall:shared:refresh')
  expect(wrapper.text()).toContain('Alice')
  expect(wrapper.emitted('adopt')).toBeUndefined()
})

it('checks the version again before replacing local changes with a confirmed copy', async () => {
  const { wrapper, click } = await editor(copy)
  await click('firewall:shared:load')
  expect(wrapper.emitted('adopt')).toBeUndefined()
  get.mockResolvedValueOnce({ draft: { ...copy, version: 'v2' } })
  await click('firewall:shared:confirm')
  expect(wrapper.text()).toContain(t('firewall:shared:conflict'))
  expect(wrapper.emitted('adopt')).toBeUndefined()
  await click('firewall:shared:load')
  get.mockResolvedValueOnce({ draft: { ...copy, version: 'v2' } })
  await click('firewall:shared:confirm')
  expect(wrapper.emitted('adopt')).toEqual([[{ ...local, sharedVersion: 'v2' }]])
})

it('deletes only the confirmed shared version and never clears local edits', async () => {
  const { wrapper, click } = await editor(copy)
  await click('firewall:shared:remove')
  await click('action:go-back')
  expect(post).not.toHaveBeenCalled()
  await click('firewall:shared:remove')
  post.mockResolvedValueOnce({ draft: null })
  await click('firewall:shared:confirm')
  expect(post).toHaveBeenCalledWith('plugins/vdf/pools/pool/actions/delete_draft', { expectedVersion: 'v1' })
  expect(wrapper.text()).toContain(t('firewall:shared:save'))
  expect(wrapper.emitted('adopt')).toBeUndefined()
})
