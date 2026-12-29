import V2vRememberedConnectionList from '@/modules/v2v/components/source/V2vRememberedConnectionList.vue'
import V2vRememberedConnectionsCard from '@/modules/v2v/components/source/V2vRememberedConnectionsCard.vue'
import V2vSourceConnectionForm from '@/modules/v2v/components/source/V2vSourceConnectionForm.vue'
import V2vSourceStep from '@/modules/v2v/components/source/V2vSourceStep.vue'
import type { useV2vSourceStep } from '@/modules/v2v/composables/use-v2v-source-step.composable.ts'
import { createV2vRememberedConnection } from '@/test/create-v2v-connection.ts'
import { createGlobalTestConfig } from '@/test/global-test-config.ts'
import { vmCollectionMock, mockXoVmCollection } from '@/test/mock-xo-vm-collection.ts'
import { resetStubs } from '@/test/reset-stubs.ts'
import { mockModule } from '@/test/spy-on-module.ts'
import { V2V_PLATFORM } from '@vates/types'
import { flushPromises, mount } from '@vue/test-utils'
import { type Component, defineComponent, ref } from 'vue'

const sourceStepMock = {
  form: {},
  rememberedConnections: ref<ReturnType<typeof createV2vRememberedConnection>[]>([]),
  canConnect: ref(true),
  connectablePlatforms: ref<V2V_PLATFORM[]>([]),
  isConnecting: ref(false),
  submit: vi.fn(),
  connectRemembered: vi.fn(async () => ({ isPasswordRequired: false })),
  editRemembered: vi.fn(),
  forgetRemembered: vi.fn(),
  forgetRememberedPassword: vi.fn(),
  cancel: vi.fn(),
}

mockModule(import('@/modules/v2v/composables/use-v2v-source-step.composable.ts'), () => ({
  useV2vSourceStep: (() => ({
    ...sourceStepMock,
    prerequisite: { state: 'ok' },
    connectionError: undefined,
  })) as unknown as typeof useV2vSourceStep,
}))

mockXoVmCollection()

const REMEMBERED = createV2vRememberedConnection({ host: 'remembered.lab' })

beforeEach(() => {
  resetStubs(...Object.values(sourceStepMock))
  vmCollectionMock.reset()
  sourceStepMock.rememberedConnections.value = [REMEMBERED]
  sourceStepMock.canConnect.value = true
  sourceStepMock.connectablePlatforms.value = [V2V_PLATFORM.VMWARE]
  sourceStepMock.isConnecting.value = false
})

// The connection form renders its own fields from a real form, covered by its own test: here only its wiring matters
function mountStep(connectionFormStub: Component | true = true) {
  return mount(V2vSourceStep, {
    global: createGlobalTestConfig({ stubs: { V2vSourceConnectionForm: connectionFormStub } }),
  })
}

it('shows the remembered connections next to the connection form', () => {
  const wrapper = mountStep()

  expect(wrapper.getComponent(V2vRememberedConnectionsCard).getComponent(V2vRememberedConnectionList).props()).toEqual({
    connections: [REMEMBERED],
    connectablePlatforms: [V2V_PLATFORM.VMWARE],
    disabled: false,
  })
  expect(wrapper.getComponent(V2vSourceConnectionForm).props()).toEqual({
    form: sourceStepMock.form,
    prerequisite: { state: 'ok' },
    canConnect: true,
    isConnecting: false,
    connectionError: undefined,
  })
})

it('disables the remembered connections while a connection is in progress', () => {
  sourceStepMock.isConnecting.value = true

  expect(mountStep().getComponent(V2vRememberedConnectionList).props('disabled')).toBe(true)
})

// A remembered connection is on its own platform: the list tells which ones can connect, whatever the form is on
it('leaves the remembered connections to the prerequisite of their own platform', () => {
  sourceStepMock.canConnect.value = false

  expect(mountStep().getComponent(V2vRememberedConnectionList).props('disabled')).toBe(false)
})

it.each([
  ['connect', 'connectRemembered'],
  ['edit', 'editRemembered'],
  ['forget', 'forgetRemembered'],
  ['forgetPassword', 'forgetRememberedPassword'],
] as const)('handles %s on a remembered connection with %s', (event, handler) => {
  mountStep().getComponent(V2vRememberedConnectionList).vm.$emit(event, REMEMBERED)

  expect(sourceStepMock[handler]).toHaveBeenCalledWith(REMEMBERED)
})

it.each([true, false])(
  'focuses the password only when a remembered connection needs it (%s)',
  async isPasswordRequired => {
    sourceStepMock.connectRemembered.mockResolvedValue({ isPasswordRequired })
    const focusPassword = vi.fn()
    const wrapper = mountStep(
      defineComponent({
        setup: (_, { expose }) => expose({ focusPassword }),
        render: () => null,
      })
    )

    wrapper.getComponent(V2vRememberedConnectionList).vm.$emit('connect', REMEMBERED)
    await flushPromises()

    expect(focusPassword).toHaveBeenCalledTimes(isPasswordRequired ? 1 : 0)
  }
)

it.each(['submit', 'cancel'] as const)('handles %s of the connection form', event => {
  mountStep().getComponent(V2vSourceConnectionForm).vm.$emit(event)

  expect(sourceStepMock[event]).toHaveBeenCalledOnce()
})
