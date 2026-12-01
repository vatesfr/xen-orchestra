import { useVdiCreateOrImportForm } from '@/modules/vdi/form/use-vdi-create-or-import-form.ts'
import { VDI_SOURCE } from '@/shared/constants.ts'
import { dangerMessage } from '@/test/form-messages.ts'
import { t } from '@/test/i18n.ts'
import { mockXoCollections, xoCollectionsMock } from '@/test/mock-xo-collections.ts'
import { mockXoVmDeviceCollections, vmDeviceCollectionsMock } from '@/test/mock-xo-vm-device-collections.ts'
import { mountWithSetupResult } from '@/test/mount-with-setup.ts'
import {
  EMPTY_VDI_PAYLOAD,
  EMPTY_VDI_RESULT,
  IMPORT_VDI_PAYLOAD,
  VDI_FORM_FILE,
  VDI_FORM_SR,
  VDI_FORM_VM,
  VDI_SHARED_PAYLOAD,
} from '@/test/vdi-form-fixtures.ts'
import { renderSelect } from '@core-test/mount-with-select.ts'
import { findSelectOptionLabels, openSelect, pickSelectOption } from '@core-test/select.ts'
import { flushPromises } from '@vue/test-utils'

mockXoCollections('pool', 'host', 'sr', 'pbd')
mockXoVmDeviceCollections('vbd', 'vdi')

beforeEach(() => {
  xoCollectionsMock.reset()
  vmDeviceCollectionsMock.reset()
  xoCollectionsMock.srs.value = [VDI_FORM_SR]
})

async function mountForm() {
  const { wrapper, result: form } = mountWithSetupResult(() => {
    const form = useVdiCreateOrImportForm(VDI_FORM_VM)

    return { result: form, render: () => renderSelect(form.srSelectBindings.value.id) }
  })
  await flushPromises()

  // The SR and the name
  async function fillShared() {
    await openSelect(wrapper)
    await pickSelectOption(wrapper, findSelectOptionLabels(wrapper)[0])
    form.nameInputBindings.value['onUpdate:modelValue'](VDI_SHARED_PAYLOAD.name_label)
  }

  function fillAllocatedSpace() {
    form.sourceForms.empty.allocatedSpaceBindings.value['onUpdate:modelValue'](10)
  }

  // The shared fields and the allocated space of the Empty source
  async function fill() {
    await fillShared()
    fillAllocatedSpace()
  }

  return { form, fill, fillShared, fillAllocatedSpace }
}

type MountedForm = Awaited<ReturnType<typeof mountForm>>

describe('validateAndBuildPayload', () => {
  it('reports what is missing in the shared fields and in the fields of the source together', async () => {
    const { form } = await mountForm()

    expect(await form.validateAndBuildPayload()).toBeUndefined()
    expect(form.srSelectBindings.value.error).toEqual(dangerMessage(t('sr-required')))
    expect(form.nameInputBindings.value.error).toEqual(dangerMessage(t('name-required')))
    expect(form.sourceForms.empty.allocatedSpaceBindings.value.error).toEqual(
      dangerMessage(t('allocated-space-required'))
    )
  })

  it.each([
    ['a shared field', (mounted: MountedForm) => mounted.fillAllocatedSpace()],
    ['a field of the source', (mounted: MountedForm) => mounted.fillShared()],
  ])('builds no payload while %s is missing', async (_, fillTheOthers) => {
    const mounted = await mountForm()
    await fillTheOthers(mounted)

    expect(await mounted.form.validateAndBuildPayload()).toBeUndefined()
  })

  it('creates an empty VDI on the VM from the Empty source', async () => {
    const { form, fill } = await mountForm()
    await fill()

    expect(await form.validateAndBuildPayload()).toEqual(EMPTY_VDI_RESULT)
  })

  it.each([
    ['without an empty description', '', {}],
    ['with its description', 'Data disk', { name_description: 'Data disk' }],
  ])('describes the VDI %s', async (_, description, expectedDescription) => {
    const { form, fill } = await mountForm()
    await fill()
    form.descriptionInputBindings.value['onUpdate:modelValue'](description)

    expect((await form.validateAndBuildPayload())?.payload).toEqual({ ...EMPTY_VDI_PAYLOAD, ...expectedDescription })
  })

  it('imports the file on the VM from the File source, without its allocated space', async () => {
    const { form, fill } = await mountForm()
    await fill()
    form.sourceForms.empty.allocatedSpaceBindings.value['onUpdate:modelValue'](undefined)
    form.source.value = VDI_SOURCE.FILE
    form.sourceForms.file.selectFile(VDI_FORM_FILE)

    expect(await form.validateAndBuildPayload()).toEqual({
      source: VDI_SOURCE.FILE,
      payload: IMPORT_VDI_PAYLOAD,
    })
  })
})

describe('source', () => {
  it('is Empty by default', async () => {
    expect((await mountForm()).form.source.value).toBe(VDI_SOURCE.EMPTY)
  })

  it('keeps the values of each source while the user switches between them', async () => {
    const { form, fill } = await mountForm()
    await fill()
    form.source.value = VDI_SOURCE.FILE
    form.sourceForms.file.selectFile(VDI_FORM_FILE)

    form.source.value = VDI_SOURCE.EMPTY
    form.source.value = VDI_SOURCE.FILE

    expect(form.sourceForms.empty.allocatedSpaceBindings.value.modelValue).toBe(10)
    expect(form.sourceForms.file.file.value).toBe(VDI_FORM_FILE)
  })
})

describe('nameInputBindings', () => {
  it('takes the name of the file picked for an unnamed VDI', async () => {
    const { form } = await mountForm()

    form.sourceForms.file.selectFile(VDI_FORM_FILE)

    expect(form.nameInputBindings.value.modelValue).toBe('my-disk')
  })
})
