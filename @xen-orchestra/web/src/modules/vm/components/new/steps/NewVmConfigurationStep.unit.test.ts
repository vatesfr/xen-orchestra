import type { FrontXoPif } from '@/modules/pif/remote-resources/use-xo-pif-collection.ts'
import NewVmNetworkTable from '@/modules/vm/components/new/NewVmNetworkTable.vue'
import NewVmSrTable from '@/modules/vm/components/new/NewVmSrTable.vue'
import NewVmConfigurationStep from '@/modules/vm/components/new/steps/NewVmConfigurationStep.vue'
import type { Vif } from '@/modules/vm/types/new-xo-vm.type.ts'
import { createNetwork } from '@/test/create-network.ts'
import { createPbd } from '@/test/create-pbd.ts'
import { createPif } from '@/test/create-pif.ts'
import { findLabelledValues } from '@/test/find-rendered-values.ts'
import { findTableColumn } from '@/test/find-table-cells.ts'
import { findTitles } from '@/test/find-titles.ts'
import { t } from '@/test/i18n.ts'
import { xoCollectionsMock } from '@/test/mock-xo-collections.ts'
import {
  chooseNewVmTemplate,
  mockNewVmCollections,
  mountUnderNewVmForm,
  NEW_VM_DISKLESS_TEMPLATE,
  NEW_VM_HOST,
  NEW_VM_NETWORK,
  NEW_VM_OTHER_SR,
  NEW_VM_POOL,
  NEW_VM_SR,
  seedNewVmCollections,
} from '@/test/new-vm-fixtures.ts'
import VtsRow from '@core/components/table/VtsRow.vue'
import UiInput from '@core/components/ui/input/UiInput.vue'
import { objectIcon } from '@core/icons'
import { CONNECTION_STATUS } from '@core/types/connection.ts'
import { findAccentedInfos } from '@core-test/find-accented-labels.ts'
import { findElementById } from '@core-test/find-element-by-id.ts'
import { readRowMark } from '@core-test/find-row-marks.ts'
import { toNamedRows } from '@core-test/named-rows.ts'
import { findDetailedOptions, findSelectOptionLabels, findShownSelections, openSelect } from '@core-test/select.ts'
import { nextTick } from 'vue'

mockNewVmCollections()

const SIZE_BELOW_TEMPLATE = t('new-vm:size-below-template', { size: 10 })

const SIZE_MINIMUM = t('new-vm:size-minimum', { min: 1 })

const SR_MANDATORY = t('new-vm:sr-mandatory')

const MAC_ADDRESS_INVALID = t('new-vm:mac-address-invalid')

const TOO_MANY_DISKS = { label: t('new-vm:too-many-vdis', { n: 8 }), accent: 'warning' }

const TOO_MANY_INTERFACES = { label: t('new-vm:too-many-vifs', { n: 8 }), accent: 'warning' }

function diskIssue(n: number, issue: string) {
  return { label: t('new-vm:vdi-issue', { n, issue }), accent: 'danger' }
}

function interfaceIssue(n: number, issue: string) {
  return { label: t('new-vm:vif-issue', { n, issue }), accent: 'danger' }
}

function addEightRows(addRow: () => void) {
  Array.from({ length: 8 }).forEach(() => addRow())
}

async function mountStep() {
  seedNewVmCollections()

  const mounted = mountUnderNewVmForm(NewVmConfigurationStep)

  await chooseNewVmTemplate(mounted.form)

  return {
    ...mounted,
    networkTable: mounted.wrapper.getComponent(NewVmNetworkTable),
    srTable: mounted.wrapper.getComponent(NewVmSrTable),
  }
}

type Table = Awaited<ReturnType<typeof mountStep>>['wrapper']

type Form = Awaited<ReturnType<typeof mountStep>>['form']

function clickFirstTrash(table: Pick<Table, 'get'>) {
  return table.get('tbody tr td:last-child button').trigger('click')
}

function isSizeInput(input: { props(name: 'type'): unknown }) {
  return input.props('type') === 'number'
}

// The row adding a disk is a `VtsRow` too, but no disk
function findItemRowMarks(table: Pick<Table, 'findAllComponents'>) {
  return table
    .findAllComponents(VtsRow)
    .filter(row => row.text() !== t('new'))
    .map(readRowMark)
}

// The marks of the rows of a table and the messages it shows under them
function findTableIssues(table: Pick<Table, 'findAllComponents'>) {
  return { marks: findItemRowMarks(table), messages: findAccentedInfos(table) }
}

async function validateConfiguration(form: Form) {
  await form.validateStep('configuration')
  await nextTick()
}

// The first field of a row names it: the MAC address of a network interface, the name of a disk
function findRowLabels(table: Pick<Table, 'findAll'>) {
  return table
    .findAll('tbody tr')
    .map(row => row.find<HTMLInputElement>('input:not([readonly])'))
    .filter(input => input.exists())
    .map(input => input.element.value)
}

// The network interfaces and the disks share the behaviors of their table
const ROW_KINDS = toNamedRows([
  {
    name: 'network interfaces',
    tableKey: 'networkTable' as const,
    addRow: (form: Form) => form.addVif(),
    // The template brings one network interface: the rows added after it are labeled
    labelAddedRows: (form: Form, labels: string[]) =>
      form.vmState.vifs.slice(1).forEach((vif, index) => (vif.mac = labels[index])),
    findStateLabels: (form: Form) => form.vmState.vifs.map(vif => vif.mac),
    addedRowLabels: ['aa:aa:aa:aa:aa:aa', 'bb:bb:bb:bb:bb:bb'],
    breakFirstRow: async (form: Form) => {
      form.vmState.vifs[0].mac = 'not-a-mac'
      await validateConfiguration(form)
    },
    firstRowIssue: interfaceIssue(1, MAC_ADDRESS_INVALID),
    tooManyRows: TOO_MANY_INTERFACES,
  },
  {
    name: 'disks',
    tableKey: 'srTable' as const,
    addRow: (form: Form) => form.addVdi(),
    // The disk of the template is kept apart from the added ones
    labelAddedRows: (form: Form, labels: string[]) =>
      form.vmState.vdis.forEach((vdi, index) => (vdi.name_label = labels[index])),
    findStateLabels: (form: Form) => [...form.vmState.existingVdis, ...form.vmState.vdis].map(vdi => vdi.name_label),
    addedRowLabels: ['First new disk', 'Second new disk'],
    breakFirstRow: async (form: Form) => {
      form.vmState.existingVdis[0].size = 5
      await nextTick()
    },
    firstRowIssue: diskIssue(1, SIZE_BELOW_TEMPLATE),
    tooManyRows: TOO_MANY_DISKS,
  },
])

it('lays out the sections of the configuration, the environment first', async () => {
  const { wrapper } = await mountStep()

  expect(findTitles(wrapper)).toEqual([
    t('new-vm:environment-setup'),
    t('install-settings'),
    t('general-information'),
    t('resource-management'),
    t('vifs'),
    t('vdis'),
    t('settings'),
  ])
})

it('recalls the pool and the template chosen on the first step', async () => {
  const { wrapper } = await mountStep()

  expect(findLabelledValues(wrapper)).toEqual({ [t('pool')]: NEW_VM_POOL.name_label, [t('template')]: 'Debian 12' })
})

it('numbers the network interfaces and the disks, above the button adding one', async () => {
  const { form, srTable, networkTable } = await mountStep()

  form.addVif()
  form.addVdi()
  await nextTick()

  expect(findTableColumn(networkTable, '')).toEqual(['#1', '#2', t('new')])
  expect(findTableColumn(srTable, '')).toEqual(['#1', '#2', t('new')])
})

it('offers a network interface the networks that joined the pool since it was listed', async () => {
  const { networkTable } = await mountStep()
  const newNetwork = createNetwork({ id: 'network-new' as typeof NEW_VM_NETWORK.id, name_label: 'New network' })

  xoCollectionsMock.networks.value = [...xoCollectionsMock.networks.value, newNetwork]
  await openSelect(networkTable)

  expect(findSelectOptionLabels(networkTable)).toContain('New network')
})

it('offers a network interface the networks of the pool with their status', async () => {
  const { networkTable } = await mountStep()
  const pif = createPif({ id: 'pif-connected' as FrontXoPif['id'] })
  xoCollectionsMock.pifs.value = [pif]
  xoCollectionsMock.networks.value = [
    createNetwork({ id: 'network-connected' as typeof NEW_VM_NETWORK.id, name_label: 'Connected', PIFs: [pif.id] }),
    createNetwork({ id: 'network-without-pif' as typeof NEW_VM_NETWORK.id, name_label: 'Without PIF' }),
  ]

  await openSelect(networkTable)

  expect(findSelectOptionLabels(networkTable)).toEqual(['Connected', 'Without PIF'])
  expect(findDetailedOptions(networkTable).map(({ icon }) => icon)).toEqual([
    objectIcon('network', CONNECTION_STATUS.CONNECTED),
    objectIcon('network', CONNECTION_STATUS.DISCONNECTED),
  ])
})

it('shows the free space of the SR chosen for a disk before where the SR is', async () => {
  const { srTable } = await mountStep()

  expect(findShownSelections(srTable)).toEqual([`Pool SR - ${t('n-gb-left', { n: 9 })} (Host of the pool)`])
})

it('offers a disk the SRs of the pool with where they are, their free space and their status', async () => {
  const { srTable } = await mountStep()
  xoCollectionsMock.pbds.value = [
    createPbd({ id: NEW_VM_SR.$PBDs[0], SR: NEW_VM_SR.id, host: NEW_VM_HOST.id }),
    createPbd({ id: NEW_VM_OTHER_SR.$PBDs[0], SR: NEW_VM_OTHER_SR.id, host: NEW_VM_HOST.id, attached: false }),
  ]

  await openSelect(srTable)

  expect(findSelectOptionLabels(srTable)).toEqual([
    `Pool SR - ${t('n-gb-left', { n: 9 })} (Host of the pool)`,
    `Other SR - ${t('n-gb-left', { n: 9 })} (Host of the pool)`,
  ])
  expect(findDetailedOptions(srTable).map(({ icon }) => icon)).toEqual([
    objectIcon('sr', CONNECTION_STATUS.CONNECTED),
    objectIcon('sr', CONNECTION_STATUS.DISCONNECTED),
  ])
})

it('renumbers the disks left once one is removed', async () => {
  const { form, srTable } = await mountStep()
  form.addVdi()
  await nextTick()

  form.removeVdi(form.vmState.existingVdis[0].key)
  await nextTick()

  expect(findTableColumn(srTable, '')).toEqual(['#1', t('new')])
})

it.each(ROW_KINDS)(
  'removes the row of the %s whose trash is clicked, whatever was removed before',
  async (_, { tableKey, addRow, labelAddedRows, findStateLabels, addedRowLabels }) => {
    const { form, [tableKey]: table } = await mountStep()
    addRow(form)
    addRow(form)
    labelAddedRows(form, addedRowLabels)
    await nextTick()

    await clickFirstTrash(table)
    await clickFirstTrash(table)

    expect(findStateLabels(form)).toEqual([addedRowLabels[1]])
    expect(findTableColumn(table, '')).toEqual(['#1', t('new')])
    expect(findRowLabels(table)).toEqual([addedRowLabels[1]])
  }
)

it('reads the size typed for a disk as a number', async () => {
  const { form, srTable } = await mountStep()
  form.addVdi()
  await nextTick()

  await srTable.findAll('tbody input[type="number"]').at(-1)?.setValue('20')

  expect(form.vmState.vdis[0].size).toBe(20)
})

it('marks a template disk made smaller than in the template as in error, at once', async () => {
  const { form, srTable } = await mountStep()

  form.vmState.existingVdis[0].size = 5
  await nextTick()

  expect(findTableIssues(srTable)).toEqual({ marks: ['error'], messages: [diskIssue(1, SIZE_BELOW_TEMPLATE)] })
})

it('leaves a new disk alone until the step is validated', async () => {
  const { form, srTable } = await mountStep()

  form.addVdi()
  await nextTick()

  expect(findTableIssues(srTable)).toEqual({ marks: [undefined, undefined], messages: [] })
})

it('marks a new disk below 1 GB as in error once the step is validated, its size focused first', async () => {
  const { wrapper, form, srTable } = await mountStep()
  form.addVdi()
  form.addVdi()
  form.vmState.vdis[0].size = 5
  await nextTick()
  const sizeInputs = srTable.findAllComponents(UiInput).filter(isSizeInput)

  await validateConfiguration(form)

  expect(findTableIssues(srTable)).toEqual({
    marks: [undefined, undefined, 'error'],
    messages: [diskIssue(3, SIZE_MINIMUM)],
  })
  expect(findElementById(wrapper, form.fieldIds.vdis).element).toBe(sizeInputs[2].get('input').element)
})

it('marks a new disk without SR as in error once the step is validated, its row focused first', async () => {
  const { wrapper, form, srTable } = await mountStep()
  form.addVdi()
  form.vmState.vdis[0].sr = undefined
  form.vmState.vdis[0].size = 5

  await validateConfiguration(form)

  expect(findTableIssues(srTable)).toEqual({ marks: [undefined, 'error'], messages: [diskIssue(2, SR_MANDATORY)] })
  expect(findElementById(wrapper, form.fieldIds.vdis).element).toBe(srTable.findAll('tbody tr')[1].element)
})

it('tells each error of a disk with several, under its number', async () => {
  const { form, srTable } = await mountStep()
  form.addVdi()
  form.vmState.vdis[0].sr = undefined

  await validateConfiguration(form)

  expect(findAccentedInfos(srTable)).toEqual([diskIssue(2, SR_MANDATORY), diskIssue(2, SIZE_MINIMUM)])
})

it('lists the errors of the disks in their row order, the size of a template disk too small focused first', async () => {
  const { wrapper, form, srTable } = await mountStep()
  form.vmState.installMode = 'ssh-key'
  form.addVdi()
  form.vmState.vdis[0].sr = undefined
  form.vmState.vdis[0].size = 5
  form.vmState.existingVdis[0].size = 5
  await nextTick()
  const sizeInputs = srTable.findAllComponents(UiInput).filter(isSizeInput)

  await validateConfiguration(form)

  expect(findTableIssues(srTable)).toEqual({
    marks: ['error', 'error'],
    messages: [diskIssue(1, SIZE_BELOW_TEMPLATE), diskIssue(2, SR_MANDATORY)],
  })
  expect(findElementById(wrapper, form.fieldIds.vdis).element).toBe(sizeInputs[0].get('input').element)
})

it('clears the error of a new disk as soon as a size of 1 GB or more is typed', async () => {
  const { form, srTable } = await mountStep()
  form.addVdi()
  await validateConfiguration(form)

  expect(findItemRowMarks(srTable)).toEqual([undefined, 'error'])

  await srTable.findAll('tbody input[type="number"]').at(-1)?.setValue('2')

  expect(findTableIssues(srTable)).toEqual({ marks: [undefined, undefined], messages: [] })
})

it('marks a network interface with an invalid MAC address as in error once the step is validated, its MAC address focused first', async () => {
  const { wrapper, form, networkTable } = await mountStep()
  form.vmState.vifs[0].mac = 'not-a-mac'
  await nextTick()

  expect(findItemRowMarks(networkTable)).toEqual([undefined])

  await validateConfiguration(form)

  expect(findTableIssues(networkTable)).toEqual({
    marks: ['error'],
    messages: [interfaceIssue(1, MAC_ADDRESS_INVALID)],
  })
  expect(findElementById(wrapper, form.fieldIds.vifs).element).toBe(
    networkTable.get('tbody input:not([readonly])').element
  )
})

it('tells each error of a network interface without network, under its number, its row focused first', async () => {
  const { wrapper, form, networkTable } = await mountStep()
  form.vmState.vifs[0].network = '' as Vif['network']
  form.vmState.vifs[0].mac = 'not-a-mac'

  await validateConfiguration(form)

  expect(findElementById(wrapper, form.fieldIds.vifs).element).toBe(networkTable.findAll('tbody tr')[0].element)
  expect(findAccentedInfos(networkTable)).toEqual([
    interfaceIssue(1, t('new-vm:network-mandatory')),
    interfaceIssue(1, MAC_ADDRESS_INVALID),
  ])
})

it('checks a network interface added after the step was validated', async () => {
  const { form, networkTable } = await mountStep()
  await form.validateStep('configuration')

  form.addVif()
  form.vmState.vifs[1].mac = 'not-a-mac'
  await nextTick()

  expect(findTableIssues(networkTable)).toEqual({
    marks: [undefined, 'error'],
    messages: [interfaceIssue(2, MAC_ADDRESS_INVALID)],
  })
})

it('clears the error of a network interface as soon as its MAC address is fixed', async () => {
  const { wrapper, form, networkTable } = await mountStep()
  form.vmState.vifs[0].mac = 'not-a-mac'
  await validateConfiguration(form)

  expect(findItemRowMarks(networkTable)).toEqual(['error'])

  await networkTable.get('tbody input:not([readonly])').setValue('00:16:3e:12:34:56')

  expect(findTableIssues(networkTable)).toEqual({ marks: [undefined], messages: [] })
  expect(findElementById(wrapper, form.fieldIds.vifs).exists()).toBe(false)
})

it('moves the focus to the next network interface in error once the first is fixed', async () => {
  const { wrapper, form, networkTable } = await mountStep()
  form.addVif()
  form.vmState.vifs[0].mac = 'not-a-mac'
  form.vmState.vifs[1].mac = 'not-a-mac'
  await form.validateStep('configuration')

  form.vmState.vifs[0].mac = ''
  await nextTick()

  expect(findItemRowMarks(networkTable)).toEqual([undefined, 'error'])
  expect(findElementById(wrapper, form.fieldIds.vifs).element).toBe(
    networkTable.findAll('tbody input:not([readonly])')[1].element
  )
})

it('numbers a network interface in error by its new row once one above is removed', async () => {
  const { form, networkTable } = await mountStep()
  form.addVif()
  form.addVif()
  form.vmState.vifs[2].mac = 'not-a-mac'
  await form.validateStep('configuration')

  form.removeVif(form.vmState.vifs[0].key)
  await nextTick()

  expect(findTableIssues(networkTable)).toEqual({
    marks: [undefined, 'error'],
    messages: [interfaceIssue(2, MAC_ADDRESS_INVALID)],
  })
})

it('checks the network interfaces no more once another template is chosen', async () => {
  const { form, networkTable } = await mountStep()
  await form.validateStep('configuration')

  await chooseNewVmTemplate(form, NEW_VM_DISKLESS_TEMPLATE)
  form.vmState.vifs[0].mac = 'not-a-mac'
  await nextTick()

  expect(findTableIssues(networkTable)).toEqual({ marks: [undefined], messages: [] })
})

it.each(ROW_KINDS)('warns about the %s past the 8th', async (_, { tableKey, addRow, tooManyRows }) => {
  const { form, [tableKey]: table } = await mountStep()

  addEightRows(() => addRow(form))
  await nextTick()

  expect(findTableIssues(table)).toEqual({
    marks: [...Array(8).fill(undefined), 'warning'],
    messages: [tooManyRows],
  })
})

it.each(ROW_KINDS)(
  'tells the warning about the %s past the 8th after their errors',
  async (_, { tableKey, addRow, breakFirstRow, firstRowIssue, tooManyRows }) => {
    const { form, [tableKey]: table } = await mountStep()
    addEightRows(() => addRow(form))

    await breakFirstRow(form)

    expect(findTableIssues(table)).toEqual({
      marks: ['error', ...Array(7).fill(undefined), 'warning'],
      messages: [firstRowIssue, tooManyRows],
    })
  }
)

it('marks a network interface past the 8th both in error and warned about', async () => {
  const { form, networkTable } = await mountStep()
  addEightRows(() => form.addVif())
  form.vmState.vifs[8].mac = 'not-a-mac'

  await validateConfiguration(form)

  expect(findTableIssues(networkTable)).toEqual({
    marks: [...Array(8).fill(undefined), 'error warning'],
    messages: [interfaceIssue(9, MAC_ADDRESS_INVALID), TOO_MANY_INTERFACES],
  })
})

it('stops warning about the disks once one is removed back to 8', async () => {
  const { form, srTable } = await mountStep()
  addEightRows(() => form.addVdi())
  await nextTick()

  form.removeVdi(form.vmState.vdis[0].key)
  await nextTick()

  expect(findTableIssues(srTable)).toEqual({ marks: Array(8).fill(undefined), messages: [] })
})

it('tells that the name is required once the step is validated', async () => {
  const { wrapper, form } = await mountStep()
  form.vmState.name = ''

  await validateConfiguration(form)

  expect(findAccentedInfos(wrapper)).toContainEqual({ label: t('form:error:required'), accent: 'danger' })
})
