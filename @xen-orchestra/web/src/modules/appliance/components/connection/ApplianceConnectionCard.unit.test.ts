import ApplianceProxyActions from '@/modules/appliance/components/actions/ApplianceProxyActions.vue'
import ApplianceSetProxyButton from '@/modules/appliance/components/actions/set-proxy/ApplianceSetProxyButton.vue'
import ApplianceConnectionCard from '@/modules/appliance/components/connection/ApplianceConnectionCard.vue'
import type { XoaProxy } from '@/modules/appliance/types/xoa-proxy.type.ts'
import { findCardTitleLabel } from '@/test/find-card-title.ts'
import { findLabelledValues } from '@/test/find-rendered-values.ts'
import { createGlobalTestConfig } from '@/test/global-test-config.ts'
import { t } from '@/test/i18n.ts'
import VtsStateHero from '@core/components/state-hero/VtsStateHero.vue'
import { mount } from '@vue/test-utils'

const PROXY: XoaProxy = { protocol: 'http:', host: 'proxy.example.org', port: 3128 }

type ConnectionCardProps = {
  proxy?: XoaProxy
  ready?: boolean
  hasError?: boolean
}

// The proxy actions run their own jobs, covered by their own test
function mountCard({ proxy, ready = true, hasError = false }: ConnectionCardProps = {}) {
  return mount(ApplianceConnectionCard, {
    props: { proxy, ready, hasError },
    global: createGlobalTestConfig({ stubs: { ApplianceSetProxyButton: true, ApplianceProxyActions: true } }),
  })
}

it('shows its title', () => {
  expect(findCardTitleLabel(mountCard())).toBe(t('appliance:connection-to-vates'))
})

describe('loading', () => {
  it('shows a busy state without proxy row nor action while the proxy is loading', () => {
    const wrapper = mountCard({ ready: false })

    expect(wrapper.getComponent(VtsStateHero).props('type')).toBe('busy')
    expect(findLabelledValues(wrapper)).toEqual({})
    expect(wrapper.findComponent(ApplianceSetProxyButton).exists()).toBe(false)
    expect(wrapper.findComponent(ApplianceProxyActions).exists()).toBe(false)
  })
})

describe('error', () => {
  it('shows an error state without proxy row nor action when the proxy cannot be fetched', () => {
    const wrapper = mountCard({ ready: false, hasError: true })

    expect(wrapper.getComponent(VtsStateHero).props('type')).toBe('error')
    expect(wrapper.getComponent(VtsStateHero).text()).toBe(t('error-no-data'))
    expect(findLabelledValues(wrapper)).toEqual({})
    expect(wrapper.findComponent(ApplianceSetProxyButton).exists()).toBe(false)
    expect(wrapper.findComponent(ApplianceProxyActions).exists()).toBe(false)
  })
})

describe('proxy', () => {
  it('tells there is no proxy, and offers to set one', () => {
    const wrapper = mountCard()

    expect(findLabelledValues(wrapper)[t('proxy')]).toBe(t('appliance:no-proxy'))
    expect(wrapper.findComponent(ApplianceSetProxyButton).exists()).toBe(true)
    expect(wrapper.findComponent(ApplianceProxyActions).exists()).toBe(false)
  })

  it('shows the address of the proxy, and offers its actions', () => {
    const wrapper = mountCard({ proxy: PROXY })

    expect(findLabelledValues(wrapper)[t('proxy')]).toBe('proxy.example.org:3128')
    expect(wrapper.getComponent(ApplianceProxyActions).props('proxy')).toEqual(PROXY)
    expect(wrapper.findComponent(ApplianceSetProxyButton).exists()).toBe(false)
  })

  it('shows only the host of a proxy without port', () => {
    const wrapper = mountCard({ proxy: { protocol: 'http:', host: 'proxy.example.org' } })

    expect(findLabelledValues(wrapper)[t('proxy')]).toBe('proxy.example.org')
  })
})
