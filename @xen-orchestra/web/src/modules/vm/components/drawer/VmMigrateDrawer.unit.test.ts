import type { FrontXoHost } from '@/modules/host/remote-resources/use-xo-host-collection.ts'
import type { FrontXoNetwork } from '@/modules/network/remote-resources/use-xo-network-collection.ts'
import type { FrontXoPbd } from '@/modules/pbd/remote-resources/use-xo-pbd-collection.ts'
import type { FrontXoPif } from '@/modules/pif/remote-resources/use-xo-pif-collection.ts'
import type { FrontXoPool } from '@/modules/pool/remote-resources/use-xo-pool-collection.ts'
import type { FrontXoSr } from '@/modules/storage-repository/remote-resources/use-xo-sr-collection.ts'
import type { FrontXoVbd } from '@/modules/vbd/remote-resources/use-xo-vbd-collection.ts'
import type { FrontXoVdi } from '@/modules/vdi/remote-resources/use-xo-vdi-collection.ts'
import VmMigrateDrawer from '@/modules/vm/components/drawer/VmMigrateDrawer.vue'
import VmMigrateVdisTable from '@/modules/vm/components/form/migrate/VmMigrateVdisTable.vue'
import type { FrontXoVm } from '@/modules/vm/remote-resources/use-xo-vm-collection.ts'
import { createHost } from '@/test/create-host.ts'
import { createNetwork } from '@/test/create-network.ts'
import { createPbd } from '@/test/create-pbd.ts'
import { createPif } from '@/test/create-pif.ts'
import { createPool } from '@/test/create-pool.ts'
import { createSr } from '@/test/create-sr.ts'
import { createVbd } from '@/test/create-vbd.ts'
import { createVdi } from '@/test/create-vdi.ts'
import { createVm } from '@/test/create-vm.ts'
import { t } from '@/test/i18n.ts'
import { xoCollectionsMock, mockXoCollections } from '@/test/mock-xo-collections.ts'
import { vmDeviceCollectionsMock, mockXoVmDeviceCollections } from '@/test/mock-xo-vm-device-collections.ts'
import { mountSettled } from '@/test/mount-with-props.ts'
import { itCancelsFromCancelButton, itConfirmsOnceSubmitted, itGoesBackToStep, itShowsStep } from '@core-test/drawer.ts'
import { getInputWrapper } from '@core-test/find-input-labels.ts'
import { clickButton } from '@core-test/get-button.ts'
import { chooseSelectOption } from '@core-test/select.ts'
import { submitForm } from '@core-test/submit-form.ts'
import type { VueWrapper } from '@vue/test-utils'

mockXoCollections('host', 'network', 'pbd', 'pif', 'pool', 'sr')

mockXoVmDeviceCollections('vbd', 'vdi', 'vif')

const POOL_ID = 'pool-1' as FrontXoPool['id']
const SOURCE_HOST_ID = 'host-src' as FrontXoHost['id']
const TARGET_HOST_ID = 'host-dst' as FrontXoHost['id']
const NETWORK_ID = 'net-mgmt' as FrontXoNetwork['id']
const PIF_ID = 'pif-1' as FrontXoPif['id']
const SR_ID = 'sr-1' as FrontXoSr['id']
const VDI_ID = 'vdi-1' as FrontXoVdi['id']
const VBD_ID = 'vbd-1' as FrontXoVbd['id']

const pools = [createPool({ id: POOL_ID, name_label: 'Pool', otherConfig: {} })]

const hosts = [
  createHost({ id: SOURCE_HOST_ID, name_label: 'Source host', $pool: POOL_ID }),
  createHost({ id: TARGET_HOST_ID, name_label: 'Target host', $pool: POOL_ID }),
]

const networks = [createNetwork({ id: NETWORK_ID, name_label: 'Management', $pool: POOL_ID, PIFs: [PIF_ID] })]

const pifs = [
  createPif({
    id: PIF_ID,
    $host: TARGET_HOST_ID,
    $pool: POOL_ID,
    $network: NETWORK_ID,
    ip: '10.0.0.2',
    management: true,
  }),
]

const srs = [createSr({ id: SR_ID, name_label: 'Shared SR', $pool: POOL_ID, shared: true })]

const sourceHostPbd = createPbd({ id: 'pbd-src' as FrontXoPbd['id'], SR: SR_ID, host: SOURCE_HOST_ID, $pool: POOL_ID })
const targetHostPbd = createPbd({ id: 'pbd-dst' as FrontXoPbd['id'], SR: SR_ID, host: TARGET_HOST_ID, $pool: POOL_ID })

const vdis = [createVdi({ id: VDI_ID, name_label: 'Disk', $SR: SR_ID, $pool: POOL_ID })]

const vbds = [createVbd({ id: VBD_ID, VDI: VDI_ID })]

beforeEach(() => {
  xoCollectionsMock.reset()
  vmDeviceCollectionsMock.reset()

  xoCollectionsMock.pools.value = pools
  xoCollectionsMock.hosts.value = hosts
  xoCollectionsMock.networks.value = networks
  xoCollectionsMock.pifs.value = pifs
  xoCollectionsMock.srs.value = srs
  // The SR is reachable from the target host unless a test disconnects it
  xoCollectionsMock.pbds.value = [sourceHostPbd, targetHostPbd]
  vmDeviceCollectionsMock.vbds.value = vbds
  vmDeviceCollectionsMock.vdis.value = vdis
})

function mountDrawer(vm: FrontXoVm = createVm({ $pool: POOL_ID, $container: SOURCE_HOST_ID, $VBDs: [VBD_ID] })) {
  return mountSettled(VmMigrateDrawer, { vm }, { attachTo: document.body })
}

function isOnMappingStep(wrapper: VueWrapper) {
  return wrapper.findComponent(VmMigrateVdisTable).exists()
}

async function mountDrawerAtMappingStep() {
  const wrapper = await mountDrawer()
  await chooseSelectOption(wrapper, 'Target host', { container: getInputWrapper(wrapper, t('destination-host')) })
  await submitForm(wrapper)

  return wrapper
}

// The SR of the disk is not connected to the target host: the disk has no destination SR
function mountDrawerWithoutDestinationSr() {
  xoCollectionsMock.pbds.value = [sourceHostPbd]

  return mountDrawerAtMappingStep()
}

function hasErrorList(wrapper: VueWrapper) {
  return wrapper.find('.vts-error-list').exists()
}

describe('general step', () => {
  itShowsStep('is the first step, offering to cancel or to continue', mountDrawer, isOnMappingStep, {
    step: false,
    buttons: [t('cancel'), t('action:continue')],
  })

  itCancelsFromCancelButton(mountDrawer)

  it('stays on the general step when it is submitted without a destination host', async () => {
    const wrapper = await mountDrawer()

    await submitForm(wrapper)

    expect(isOnMappingStep(wrapper)).toBe(false)
    expect(wrapper.emitted('confirm')).toBeUndefined()
  })
})

describe('mapping step', () => {
  itShowsStep(
    'follows a valid general step, offering to go back or to migrate',
    mountDrawerAtMappingStep,
    isOnMappingStep,
    { step: true, buttons: [t('action:back'), t('action:migrate')] }
  )

  itGoesBackToStep(
    'goes back to the general step, without cancelling',
    mountDrawerAtMappingStep,
    isOnMappingStep,
    false
  )

  itConfirmsOnceSubmitted(
    'confirms with the general and mapping payloads merged when it is submitted',
    mountDrawerAtMappingStep,
    {
      hostId: TARGET_HOST_ID,
    }
  )

  it('stays on the mapping step and lists the errors when a disk has no destination SR', async () => {
    const wrapper = await mountDrawerWithoutDestinationSr()

    expect(hasErrorList(wrapper)).toBe(false)

    await submitForm(wrapper)

    expect(isOnMappingStep(wrapper)).toBe(true)
    expect(hasErrorList(wrapper)).toBe(true)
    expect(wrapper.emitted('confirm')).toBeUndefined()
  })

  it('hides the errors again when going back to the general step', async () => {
    const wrapper = await mountDrawerWithoutDestinationSr()
    await submitForm(wrapper)
    await clickButton(wrapper, t('action:back'))
    await submitForm(wrapper)

    expect(hasErrorList(wrapper)).toBe(false)
  })
})
