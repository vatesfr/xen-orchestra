import VdiCreateOrImportDrawer from '@/modules/vdi/components/drawer/VdiCreateOrImportDrawer.vue'
import ImportVdiFileInput from '@/modules/vdi/components/form/import/ImportVdiFileInput.vue'
import ImportVdiOptions from '@/modules/vdi/components/form/import/ImportVdiOptions.vue'
import NewVdiAllocatedSpaceInput from '@/modules/vdi/components/form/new/NewVdiAllocatedSpaceInput.vue'
import NewVdiOptions from '@/modules/vdi/components/form/new/NewVdiOptions.vue'
import { IMPORT_VDI_ACCEPTED_FILE_TYPE } from '@/modules/vdi/form/import/use-import-vdi-file-form.ts'
import { cancelDrawer, findDrawerButtonLabels, submitDrawer } from '@/test/drawer.ts'
import { getInputWrapper } from '@/test/find-input-labels.ts'
import { findShownComponents } from '@/test/find-shown-components.ts'
import { dangerMessage } from '@/test/form-messages.ts'
import { getCheckbox } from '@/test/get-checkbox.ts'
import { t } from '@/test/i18n.ts'
import { xoCollectionsMock, mockXoCollections } from '@/test/mock-xo-collections.ts'
import { mockXoVmDeviceCollections, vmDeviceCollectionsMock } from '@/test/mock-xo-vm-device-collections.ts'
import { mountWithProps } from '@/test/mount-with-props.ts'
import {
  EMPTY_VDI_RESULT,
  IMPORT_VDI_RESULT,
  VDI_FORM_FILE,
  VDI_FORM_REPLACED_FILE,
  VDI_FORM_SR,
  VDI_FORM_VM,
  VDI_SHARED_PAYLOAD,
} from '@/test/vdi-form-fixtures.ts'
import VtsRequiredHint from '@core/components/required-hint/VtsRequiredHint.vue'
import UiCheckbox from '@core/components/ui/checkbox/UiCheckbox.vue'
import UiFileItem from '@core/components/ui/file-item/UiFileItem.vue'
import UiFileUploader from '@core/components/ui/file-uploader/UiFileUploader.vue'
import UiRadioButtonGroup from '@core/components/ui/radio-button-group/UiRadioButtonGroup.vue'
import { createFile } from '@core-test/create-file.ts'
import { getComponentByLabel } from '@core-test/get-component-by-label.ts'
import { checkRadioButton, getRadioButton } from '@core-test/radio-button.ts'
import { findSelectOptionLabels, openSelect, pickSelectOption } from '@core-test/select.ts'
import { flushPromises, type VueWrapper } from '@vue/test-utils'
import { nextTick } from 'vue'

mockXoCollections('pool', 'host', 'sr', 'pbd')
mockXoVmDeviceCollections('vbd', 'vdi')

beforeEach(() => {
  xoCollectionsMock.reset()
  vmDeviceCollectionsMock.reset()
  xoCollectionsMock.srs.value = [VDI_FORM_SR]
})

async function mountDrawer({ isImportRunning = false }: { isImportRunning?: boolean } = {}) {
  const wrapper = mountWithProps(VdiCreateOrImportDrawer, { vm: VDI_FORM_VM, isImportRunning })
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

function getMessage(wrapper: VueWrapper, label: string) {
  return getInputWrapper(wrapper, label).props('message')
}

async function chooseSources(wrapper: VueWrapper, labels: string[]) {
  for (const label of labels) {
    await checkRadioButton(wrapper, label)
  }
}

async function pickFile(wrapper: VueWrapper, file: File) {
  wrapper.getComponent(UiFileUploader).vm.$emit('select', [file])
  await nextTick()
}

const SOURCE_FIELDS = [ImportVdiFileInput, NewVdiAllocatedSpaceInput, NewVdiOptions, ImportVdiOptions]

it('is titled to create or import a VDI', async () => {
  expect((await mountDrawer()).text()).toContain(t('action:create-or-import-new-vdi'))
})

it('tells which fields are required', async () => {
  expect((await mountDrawer()).findComponent(VtsRequiredHint).exists()).toBe(true)
})

describe('source', () => {
  it('offers the File source, the URL one coming later', async () => {
    const wrapper = await mountDrawer()

    expect(getRadioButton(wrapper, t('file')).props('disabled')).toBe(false)
    expect(getRadioButton(wrapper, t('url')).props('disabled')).toBe(true)
    expect(wrapper.getComponent(UiRadioButtonGroup).props('info')).toBeUndefined()
  })

  it('disables the File source and tells why while an import runs', async () => {
    const wrapper = await mountDrawer({ isImportRunning: true })

    expect(getRadioButton(wrapper, t('file')).props('disabled')).toBe(true)
    expect(wrapper.getComponent(UiRadioButtonGroup).props('info')).toBe(t('import-already-in-progress'))
  })

  it('shows the allocated space and the options of an empty VDI by default', async () => {
    expect(findShownComponents(await mountDrawer(), SOURCE_FIELDS)).toEqual([NewVdiAllocatedSpaceInput, NewVdiOptions])
  })

  it('shows the file and the options of an import for the File source', async () => {
    const wrapper = await mountDrawer()

    await chooseSources(wrapper, [t('file')])

    expect(findShownComponents(wrapper, SOURCE_FIELDS)).toEqual([ImportVdiFileInput, ImportVdiOptions])
  })
})

describe('File source', () => {
  it('asks for a RAW file', async () => {
    const wrapper = await mountDrawer()

    await chooseSources(wrapper, [t('file')])

    expect(wrapper.getComponent(UiFileUploader).props()).toMatchObject({
      accept: IMPORT_VDI_ACCEPTED_FILE_TYPE,
      required: true,
    })
  })

  it('keeps the VDI read-write, whatever the Empty source chose', async () => {
    const wrapper = await mountDrawer()
    await getCheckbox(wrapper, t('read-only')).setValue(true)

    await chooseSources(wrapper, [t('file')])

    expect(getComponentByLabel(wrapper.findAllComponents(UiCheckbox), t('read-only')).props()).toMatchObject({
      modelValue: false,
      disabled: true,
    })
  })

  it('shows the picked file, replaced by the next one', async () => {
    const wrapper = await mountDrawer()
    await chooseSources(wrapper, [t('file')])
    await pickFile(wrapper, VDI_FORM_REPLACED_FILE)

    await pickFile(wrapper, VDI_FORM_FILE)

    expect(wrapper.findAllComponents(UiFileItem).map(item => item.props())).toEqual([
      expect.objectContaining({ file: VDI_FORM_FILE, status: 'uploaded' }),
    ])
  })

  it('removes the picked file on delete', async () => {
    const wrapper = await mountDrawer()
    await chooseSources(wrapper, [t('file')])
    await pickFile(wrapper, VDI_FORM_FILE)

    wrapper.getComponent(UiFileItem).vm.$emit('delete')
    await nextTick()

    expect(wrapper.findComponent(UiFileItem).exists()).toBe(false)
  })

  it('tells under the uploader that a file of another type is rejected', async () => {
    const wrapper = await mountDrawer()
    await chooseSources(wrapper, [t('file')])

    wrapper.getComponent(UiFileUploader).vm.$emit('reject', [{ file: createFile('disk.vhd'), reason: 'type' }])
    await nextTick()

    expect(getMessage(wrapper, t('file'))).toEqual(
      dangerMessage(t('only-file-types-accepted', { types: IMPORT_VDI_ACCEPTED_FILE_TYPE }))
    )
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
    expect(getMessage(wrapper, t('storage-repository'))).toEqual([dangerMessage(t('sr-required'))])
    expect(getMessage(wrapper, t('vdi-name'))).toEqual(dangerMessage(t('name-required')))
    expect(getMessage(wrapper, t('allocated-space'))).toEqual(dangerMessage(t('allocated-space-required')))
  })

  it('does not confirm an import without file, and tells it', async () => {
    const wrapper = await mountDrawer()
    await chooseSources(wrapper, [t('file')])
    await fillShared(wrapper)

    await submitDrawer(wrapper)

    expect(wrapper.emitted('confirm')).toBeUndefined()
    expect(getMessage(wrapper, t('file'))).toEqual(dangerMessage(t('file-required')))
  })

  it('confirms with the VDI to create on the VM', async () => {
    const wrapper = await mountDrawer()
    await fillShared(wrapper)
    await getInputWrapper(wrapper, t('allocated-space')).get('input').setValue('10')

    await submitDrawer(wrapper)

    expect(wrapper.emitted('confirm')).toEqual([[EMPTY_VDI_RESULT]])
  })

  it('confirms with the file to import on the VM', async () => {
    const wrapper = await mountDrawer()
    await chooseSources(wrapper, [t('file')])
    await fillShared(wrapper)
    await pickFile(wrapper, VDI_FORM_FILE)

    await submitDrawer(wrapper)

    expect(wrapper.emitted('confirm')).toEqual([[IMPORT_VDI_RESULT]])
  })
})

it('cancels from the cancel button', async () => {
  const wrapper = await mountDrawer()

  await cancelDrawer(wrapper)

  expect(wrapper.emitted('cancel')).toHaveLength(1)
})
