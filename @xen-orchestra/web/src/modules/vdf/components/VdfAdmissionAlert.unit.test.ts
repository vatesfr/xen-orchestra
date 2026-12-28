import VdfAdmissionAlert from '@/modules/vdf/components/VdfAdmissionAlert.vue'
import type { VdfAlarmHost } from '@/modules/vdf/utils/vdf-status.util.ts'
import { createGlobalTestConfig } from '@/test/global-test-config.ts'
import { t } from '@/test/i18n.ts'
import { mount } from '@vue/test-utils'

const row: VdfAlarmHost = {
  host: { id: 'host-a', name_label: 'Host A' },
  state: 'up-to-date',
  status: {
    alarms: [
      { kind: 'admission', bridge: 'xapi0', text: 'review ports' },
      { kind: 'tamper', bridge: 'xapi0', text: 'unexpected flow' },
      { kind: 'bond', bridge: 'xapi0', text: 'bond unreadable' },
      { kind: 'admission', bridge: 'xapi1', text: 'admission pending' },
    ],
  },
}

it('reports each admission alarm with host, bridge and agent text without a policy or an action', async () => {
  const wrapper = mount(VdfAdmissionAlert, { props: { hosts: [row] }, global: createGlobalTestConfig() })
  expect(wrapper.text()).toContain(t('firewall:admission', { n: 2 }, 2))
  expect(wrapper.text()).toContain(t('firewall:overview:alarm-where', { host: 'Host A', bridge: 'xapi0' }))
  expect(wrapper.text()).toContain('review ports')
  expect(wrapper.text()).toContain('admission pending')
  expect(wrapper.text()).not.toContain('unexpected flow')
  expect(wrapper.text()).not.toContain('bond unreadable')
  expect(wrapper.find('button').exists()).toBe(false)
  await wrapper.setProps({
    hosts: [{ ...row, state: 'error', status: { ...row.status, errors: ['xapi0: review ports'] } }],
  })
  expect(wrapper.text().match(/review ports/g)).toHaveLength(1)
  await wrapper.setProps({ hosts: [{ ...row, state: 'stale' }] })
  expect(wrapper.text()).toBe('')
})

it('only shows a bridge-level notice for a matching attached bridge on a VM page', async () => {
  const wrapper = mount(VdfAdmissionAlert, {
    props: { hosts: [row], bridges: new Set(['xapi0']) },
    global: createGlobalTestConfig(),
  })
  expect(wrapper.text()).toContain(t('firewall:admission', { n: 1 }, 1))
  expect(wrapper.text()).toContain(t('firewall:admission:bridge-only'))
  expect(wrapper.text()).toContain('review ports')
  expect(wrapper.text()).not.toContain('admission pending')
  await wrapper.setProps({ bridges: new Set(['xapi2']) })
  expect(wrapper.text()).toBe('')
})

it('translates known isolation reasons and keeps plain text for older or unknown reports', () => {
  const alarms = ['missing-policy', 'no-enforcement', 'monitor-only', 'pending', 'unknown'].map(reason => ({
    bridge: 'xapi0',
    kind: 'admission',
    reason,
    count: 2,
    text: `fallback-${reason}`,
  }))
  alarms.push({ ...alarms[0], count: 0, text: 'invalid count' })
  const wrapper = mount(VdfAdmissionAlert, {
    props: { hosts: [{ ...row, status: { alarms } }] },
    global: createGlobalTestConfig(),
  })
  for (const reason of ['missing-policy', 'no-enforcement', 'monitor-only', 'pending'] as const) {
    expect(wrapper.text()).toContain(t(`firewall:admission:${reason}`, { n: 2 }, 2))
    expect(wrapper.text()).not.toContain(`fallback-${reason}`)
  }
  expect(wrapper.text()).toContain('fallback-unknown')
  expect(wrapper.text()).toContain('invalid count')
})
