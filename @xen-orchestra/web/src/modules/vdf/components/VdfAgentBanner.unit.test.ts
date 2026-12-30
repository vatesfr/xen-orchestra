import VdfAgentBanner from '@/modules/vdf/components/VdfAgentBanner.vue'
import type { useVdfInfo, VdfAgentAlert } from '@/modules/vdf/remote-resources/use-vdf-info.ts'
import { createGlobalTestConfig } from '@/test/global-test-config.ts'
import { mockModule } from '@/test/spy-on-module.ts'
import { mount } from '@vue/test-utils'
import { nextTick, ref } from 'vue'

const info = ref<{ agentAlerts?: VdfAgentAlert[] }>({})
const hasVdfInfoError = ref(false)
mockModule(import('@/modules/vdf/remote-resources/use-vdf-info.ts'), () => ({
  useVdfInfo: (() => ({ info, hasVdfInfoError })) as unknown as typeof useVdfInfo,
}))

it('hides only current incidents, shows new ones and clears the banner on recovery or loss of access', async () => {
  const wrapper = mount(VdfAgentBanner, { global: createGlobalTestConfig() })
  expect(wrapper.text()).toBe('')
  const first: VdfAgentAlert = { id: 'a', host: 'host-alpha', poolId: 'p1', state: 'missing' }
  info.value = { agentAlerts: [first] }
  await nextTick()
  expect(wrapper.text()).toContain(first.host)
  await wrapper.get('button').trigger('click')
  info.value = { agentAlerts: [{ ...first, state: 'stale' }] }
  await nextTick()
  expect(wrapper.text()).toBe('')
  info.value = { agentAlerts: [first, { ...first, id: 'b', host: 'host-beta', state: 'stopped' }] }
  await nextTick()
  expect(wrapper.text()).toContain('host-beta')
  expect(wrapper.text()).not.toContain(first.host)
  info.value = {}
  await nextTick()
  expect(wrapper.text()).toBe('')
  info.value = { agentAlerts: [{ ...first, id: 'new' }] }
  await nextTick()
  expect(wrapper.text()).toContain(first.host)
  hasVdfInfoError.value = true
  await nextTick()
  expect(wrapper.text()).toBe('')
})
