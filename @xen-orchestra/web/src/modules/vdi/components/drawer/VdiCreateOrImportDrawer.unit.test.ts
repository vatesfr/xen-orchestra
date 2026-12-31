import VdiCreateOrImportDrawer from '@/modules/vdi/components/drawer/VdiCreateOrImportDrawer.vue'
import NewVdiAllocatedSpaceInput from '@/modules/vdi/components/form/new/NewVdiAllocatedSpaceInput.vue'
import NewVdiOptions from '@/modules/vdi/components/form/new/NewVdiOptions.vue'
import { IMPORT_VDI_ACCEPTED_FILE_TYPES } from '@/modules/vdi/utils/import-vdi-file.util.ts'
import type { VdiFormTarget } from '@/modules/vdi/utils/vdi-form-target.util.ts'
import { createVhdFile, VHD_DISK_TYPE } from '@/test/create-vhd-file.ts'
import { cancelDrawer, findDrawerButtonLabels, submitDrawer } from '@/test/drawer.ts'
import { findShownComponents } from '@/test/find-shown-components.ts'
import { findTitles } from '@/test/find-titles.ts'
import { t } from '@/test/i18n.ts'
import { xoCollectionsMock, mockXoCollections } from '@/test/mock-xo-collections.ts'
import { currentUserMock } from '@/test/mock-xo-current-user.ts'
import { mockXoVmDeviceCollections, vmDeviceCollectionsMock } from '@/test/mock-xo-vm-device-collections.ts'
import { mountWithProps } from '@/test/mount-with-props.ts'
import {
  createVdiUploadPrivilege,
  DETACHED_EMPTY_VDI_PAYLOAD,
  EMPTY_VDI_RESULT,
  IMPORT_VDI_PAYLOAD,
  IMPORT_VDI_RESULT,
  EMPTY_VDI_PAYLOAD,
  VDI_FORM_FILE,
  VDI_FORM_OTHER_SR,
  VDI_FORM_PV_VM,
  VDI_FORM_REPLACED_FILE,
  VDI_FORM_SR,
  VDI_FORM_SR_TARGET,
  VDI_FORM_VM,
  VDI_SHARED_PAYLOAD,
} from '@/test/vdi-form-fixtures.ts'
import VtsFileInput from '@core/components/file-input/VtsFileInput.vue'
import VtsRequiredHint from '@core/components/required-hint/VtsRequiredHint.vue'
import UiInfo from '@core/components/ui/info/UiInfo.vue'
import { toDangerMessage } from '@core/utils/input-wrapper-message.util.ts'
import { getCheckbox, getUiCheckbox } from '@core-test/checkbox.ts'
import { getInputMessage, getInputWrapper } from '@core-test/find-input-labels.ts'
import { checkRadioButton, getRadioButton } from '@core-test/radio-button.ts'
import { findSelectOptionLabels, findShownSelections, openSelect, pickSelectOption } from '@core-test/select.ts'
import { flushPromises, type VueWrapper } from '@vue/test-utils'
import { nextTick } from 'vue'

mockXoCollections('pool', 'host', 'sr', 'pbd')
mockXoVmDeviceCollections('vbd', 'vdi')

beforeEach(() => {
  xoCollectionsMock.reset()
  vmDeviceCollectionsMock.reset()
  xoCollectionsMock.srs.value = [VDI_FORM_SR]
})

async function mountDrawer({
  target = { vm: VDI_FORM_VM },
  isImportRunning = false,
}: { target?: VdiFormTarget; isImportRunning?: boolean } = {}) {
  const wrapper = mountWithProps(VdiCreateOrImportDrawer, { target, isImportRunning })
  await flushPromises()

  return wrapper
}

// The SR and the name
async function fillShared(wrapper: VueWrapper) {
  await openSelect(getInputWrapper(wrapper, t('storage-repository')))
  // The only SR of the pool of the VM
  await pickSelectOption(wrapper, findSelectOptionLabels(wrapper)[0])
  await getInputWrapper(wrapper, t('vdi-name')).get('input').setValue(VDI_SHARED_PAYLOAD.name_label)
}

// The fields of an empty VDI of 10 GiB
async function fillEmptyVdi(wrapper: VueWrapper) {
  await fillShared(wrapper)
  await getInputWrapper(wrapper, t('allocated-space')).get('input').setValue('10')
}

async function checkOptions(wrapper: VueWrapper) {
  await getCheckbox(wrapper, t('read-only')).setValue(true)
  await getCheckbox(wrapper, t('bootable')).setValue(true)
}

async function chooseSources(wrapper: VueWrapper, labels: string[]) {
  for (const label of labels) {
    await checkRadioButton(wrapper, label)
  }
}

function getFileInput(wrapper: VueWrapper) {
  return wrapper.getComponent(VtsFileInput)
}

function findInfoTexts(wrapper: VueWrapper) {
  return wrapper.findAllComponents(UiInfo).map(info => info.text())
}

async function pickFile(wrapper: VueWrapper, file: File) {
  getFileInput(wrapper).vm.$emit('select', file)
  // A VHD is read before it is picked
  await flushPromises()
}

const SOURCE_FIELDS = [VtsFileInput, NewVdiAllocatedSpaceInput, NewVdiOptions]

it('is titled to create or import a VDI', async () => {
  expect((await mountDrawer()).text()).toContain(t('action:create-or-import-new-vdi'))
})

it('tells which fields are required', async () => {
  expect((await mountDrawer()).findComponent(VtsRequiredHint).exists()).toBe(true)
})

it('preselects the SR the VDI is for', async () => {
  xoCollectionsMock.srs.value = [VDI_FORM_OTHER_SR, VDI_FORM_SR]
  const wrapper = await mountDrawer({ target: VDI_FORM_SR_TARGET })
  const srField = getInputWrapper(wrapper, t('storage-repository'))

  const selections = findShownSelections(srField)
  await openSelect(srField)

  expect(selections).toEqual([findSelectOptionLabels(wrapper)[1]])
})

describe('source', () => {
  it('offers the File source, the URL one coming later', async () => {
    const wrapper = await mountDrawer()

    expect(getRadioButton(wrapper, t('file')).props('disabled')).toBe(false)
    expect(getRadioButton(wrapper, t('url')).props('disabled')).toBe(true)
    expect(findInfoTexts(wrapper)).not.toContain(t('import-already-in-progress'))
  })

  it('disables the File source and tells why while an import runs', async () => {
    const wrapper = await mountDrawer({ isImportRunning: true })

    expect(getRadioButton(wrapper, t('file')).props('disabled')).toBe(true)
    expect(findInfoTexts(wrapper)).toContain(t('import-already-in-progress'))
  })

  it('disables the source the user is not allowed to use, tells why, and starts on the allowed one', async () => {
    currentUserMock.logInUser([createVdiUploadPrivilege()])

    const wrapper = await mountDrawer()

    expect(getRadioButton(wrapper, t('empty')).props()).toMatchObject({
      disabled: true,
      disabledReason: t('permission-required'),
    })
    expect(getRadioButton(wrapper, t('file')).props()).toMatchObject({ disabled: false, disabledReason: undefined })
    expect(findShownComponents(wrapper, SOURCE_FIELDS)).toEqual([VtsFileInput])
  })

  it('gives no reason to a source every user may use', async () => {
    expect(getRadioButton(await mountDrawer(), t('empty')).props('disabledReason')).toBeUndefined()
  })

  it.each([
    ['a VM', { vm: VDI_FORM_VM }],
    ['no VM', VDI_FORM_SR_TARGET],
  ])('shows the allocated space and the options of an empty VDI by default, for %s', async (_, target) => {
    const wrapper = await mountDrawer({ target })

    expect(findShownComponents(wrapper, SOURCE_FIELDS)).toEqual([NewVdiAllocatedSpaceInput, NewVdiOptions])
    expect(findTitles(wrapper)).toContain(t('options'))
  })

  it('shows the file and no options for the File source', async () => {
    const wrapper = await mountDrawer()

    await chooseSources(wrapper, [t('file')])

    expect(findShownComponents(wrapper, SOURCE_FIELDS)).toEqual([VtsFileInput])
    expect(findTitles(wrapper)).not.toContain(t('options'))
  })
})

describe('Empty source', () => {
  it.each([
    [true, 'an HVM VM', { vm: VDI_FORM_VM }],
    [false, 'a PV VM', { vm: VDI_FORM_PV_VM }],
    [true, 'no VM', VDI_FORM_SR_TARGET],
  ])('disables Bootable: %s for %s', async (disabled, _, target) => {
    expect(getUiCheckbox(await mountDrawer({ target }), t('bootable')).props('disabled')).toBe(disabled)
  })

  it('keeps Read-only enabled without a VM', async () => {
    const wrapper = await mountDrawer({ target: VDI_FORM_SR_TARGET })

    expect(getUiCheckbox(wrapper, t('read-only')).props('disabled')).toBe(false)
  })

  it('keeps the checked options after an import source was chosen', async () => {
    const wrapper = await mountDrawer({ target: { vm: VDI_FORM_PV_VM } })
    await checkOptions(wrapper)

    await chooseSources(wrapper, [t('file'), t('empty')])

    expect(getUiCheckbox(wrapper, t('read-only')).props('modelValue')).toBe(true)
    expect(getUiCheckbox(wrapper, t('bootable')).props('modelValue')).toBe(true)
  })
})

describe('File source', () => {
  it('tells under the file, only for the File source, that the import may take a while', async () => {
    const wrapper = await mountDrawer()

    expect(findInfoTexts(wrapper)).not.toContain(t('import-may-take-a-while'))

    await chooseSources(wrapper, [t('file')])

    expect(getInputWrapper(wrapper, t('file')).text()).toContain(t('import-may-take-a-while'))
  })

  it('asks for a file of an importable type', async () => {
    const wrapper = await mountDrawer()

    await chooseSources(wrapper, [t('file')])

    expect(getFileInput(wrapper).props()).toMatchObject({
      accept: IMPORT_VDI_ACCEPTED_FILE_TYPES,
      required: true,
    })
  })

  it('shows the picked file, replaced by the next one', async () => {
    const wrapper = await mountDrawer()
    await chooseSources(wrapper, [t('file')])
    await pickFile(wrapper, VDI_FORM_REPLACED_FILE)

    await pickFile(wrapper, VDI_FORM_FILE)

    expect(getFileInput(wrapper).props('file')).toBe(VDI_FORM_FILE)
  })

  it('removes the picked file on delete', async () => {
    const wrapper = await mountDrawer()
    await chooseSources(wrapper, [t('file')])
    await pickFile(wrapper, VDI_FORM_FILE)

    getFileInput(wrapper).vm.$emit('remove')
    await nextTick()

    expect(getFileInput(wrapper).props('file')).toBeUndefined()
  })

  it('tells under the uploader that a file of another type is rejected', async () => {
    const wrapper = await mountDrawer()
    await chooseSources(wrapper, [t('file')])

    getFileInput(wrapper).vm.$emit('reject')
    await nextTick()

    expect(getFileInput(wrapper).props('error')).toEqual(
      toDangerMessage(t('only-file-types-accepted', { types: IMPORT_VDI_ACCEPTED_FILE_TYPES.join(', ') }))
    )
  })

  it('tells under the uploader why a picked file is rejected', async () => {
    const wrapper = await mountDrawer()
    await chooseSources(wrapper, [t('file')])

    await pickFile(wrapper, createVhdFile(VHD_DISK_TYPE.FIXED))

    expect(getFileInput(wrapper).props()).toMatchObject({
      file: undefined,
      error: toDangerMessage(t('only-dynamic-or-differencing-vhd-accepted')),
    })
  })
})

describe('confirm', () => {
  it.each([
    { sources: [], label: t('action:create') },
    { sources: [t('file')], label: t('action:import') },
    { sources: [t('file'), t('empty')], label: t('action:create') },
  ])('is labeled $label after choosing the sources $sources', async ({ sources, label }) => {
    const wrapper = await mountDrawer()

    await chooseSources(wrapper, sources)

    expect(findDrawerButtonLabels(wrapper)).toEqual([t('cancel'), label])
  })

  it('does not confirm an incomplete VDI, and tells what is missing', async () => {
    const wrapper = await mountDrawer()

    await submitDrawer(wrapper)

    expect(wrapper.emitted('confirm')).toBeUndefined()
    expect(getInputMessage(wrapper, t('storage-repository'))).toEqual([toDangerMessage(t('sr-required'))])
    expect(getInputMessage(wrapper, t('vdi-name'))).toEqual(toDangerMessage(t('name-required')))
    expect(getInputMessage(wrapper, t('allocated-space'))).toEqual(toDangerMessage(t('allocated-space-required')))
  })

  it('does not confirm an import without file, and tells it', async () => {
    const wrapper = await mountDrawer()
    await chooseSources(wrapper, [t('file')])
    await fillShared(wrapper)

    await submitDrawer(wrapper)

    expect(wrapper.emitted('confirm')).toBeUndefined()
    expect(getFileInput(wrapper).props('error')).toEqual(toDangerMessage(t('file-required')))
  })

  it('confirms with the VDI to create on the VM', async () => {
    const wrapper = await mountDrawer()
    await fillEmptyVdi(wrapper)

    await submitDrawer(wrapper)

    expect(wrapper.emitted('confirm')).toEqual([[EMPTY_VDI_RESULT]])
  })

  it('confirms with the checked options of the VDI to create', async () => {
    const wrapper = await mountDrawer({ target: { vm: VDI_FORM_PV_VM } })
    await fillEmptyVdi(wrapper)
    await checkOptions(wrapper)

    await submitDrawer(wrapper)

    expect(wrapper.emitted('confirm')).toEqual([
      [{ ...EMPTY_VDI_RESULT, payload: { ...EMPTY_VDI_PAYLOAD, read_only: true, bootable: true } }],
    ])
  })

  it('confirms with the read-only VDI to create on no VM', async () => {
    const wrapper = await mountDrawer({ target: VDI_FORM_SR_TARGET })
    await fillEmptyVdi(wrapper)
    await getCheckbox(wrapper, t('read-only')).setValue(true)

    await submitDrawer(wrapper)

    expect(wrapper.emitted('confirm')).toEqual([
      [{ ...EMPTY_VDI_RESULT, payload: { ...DETACHED_EMPTY_VDI_PAYLOAD, read_only: true } }],
    ])
  })

  it('confirms with the file to import on the VM, and its format', async () => {
    const file = createVhdFile()
    const wrapper = await mountDrawer()
    await chooseSources(wrapper, [t('file')])
    await fillShared(wrapper)
    await pickFile(wrapper, file)

    await submitDrawer(wrapper)

    expect(wrapper.emitted('confirm')).toEqual([
      [{ ...IMPORT_VDI_RESULT, payload: { ...IMPORT_VDI_PAYLOAD, file, format: 'vhd' } }],
    ])
  })
})

it('cancels from the cancel button', async () => {
  const wrapper = await mountDrawer()

  await cancelDrawer(wrapper)

  expect(wrapper.emitted('cancel')).toHaveLength(1)
})
