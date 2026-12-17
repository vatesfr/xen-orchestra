import type { FrontXoHost } from '@/modules/host/remote-resources/use-xo-host-collection.ts'
import type { FrontXoSr } from '@/modules/storage-repository/remote-resources/use-xo-sr-collection.ts'
import { useVdiCreateOrImportForm } from '@/modules/vdi/form/use-vdi-create-or-import-form.ts'
import type { VdiTarget } from '@/modules/vdi/utils/vdi-target.util.ts'
import { VDI_SOURCE } from '@/shared/constants.ts'
import { OTHER_HOST_ID } from '@/test/create-host.ts'
import { createSr } from '@/test/create-sr.ts'
import { t } from '@/test/i18n.ts'
import { mockXoCollections, xoCollectionsMock } from '@/test/mock-xo-collections.ts'
import { currentUserMock } from '@/test/mock-xo-current-user.ts'
import { mockXoVmDeviceCollections, vmDeviceCollectionsMock } from '@/test/mock-xo-vm-device-collections.ts'
import { mountWithSetupResult } from '@/test/mount-with-setup.ts'
import {
  DETACHED_EMPTY_VDI_PAYLOAD,
  DETACHED_IMPORT_VDI_PAYLOAD,
  EMPTY_VDI_PAYLOAD,
  createEmptyVdiPrivilege,
  createVdiUploadPrivilege,
  createVdiUrlImportPrivilege,
  EMPTY_VDI_RESULT,
  IMPORT_VDI_FROM_URL_PAYLOAD,
  IMPORT_VDI_RESULT,
  VDI_FORM_FILE,
  VDI_FORM_ISO_SR,
  VDI_FORM_ISO_SR_TARGET,
  VDI_FORM_OTHER_ISO_SR,
  VDI_FORM_OTHER_SR,
  VDI_FORM_SR,
  VDI_FORM_SR_TARGET,
  VDI_FORM_VM,
  VDI_SHARED_PAYLOAD,
} from '@/test/vdi-form-fixtures.ts'
import { toDangerMessage } from '@core/utils/input-wrapper-message.util.ts'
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

async function mountForm(target: VdiTarget = { vm: VDI_FORM_VM }) {
  const { wrapper, result: form } = mountWithSetupResult(() => {
    const form = useVdiCreateOrImportForm(target)

    return { result: form, render: () => renderSelect(form.srSelectBindings.value.id) }
  })
  await flushPromises()

  async function findSrLabels() {
    await openSelect(wrapper)

    return findSelectOptionLabels(wrapper)
  }

  // The SR at that position in the collection
  async function pickSr(index: number) {
    await pickSelectOption(wrapper, (await findSrLabels())[index])
  }

  function fillName() {
    form.nameInputBindings.value['onUpdate:modelValue'](VDI_SHARED_PAYLOAD.name_label)
  }

  // The SR and the name
  async function fillShared() {
    await pickSr(0)
    fillName()
  }

  function fillAllocatedSpace() {
    form.sourceForms.empty.allocatedSpaceBindings.value['onUpdate:modelValue'](10)
  }

  // The shared fields and the allocated space of the Empty source
  async function fill() {
    await fillShared()
    fillAllocatedSpace()
  }

  return { form, fill, fillShared, fillAllocatedSpace, fillName, findSrLabels, pickSr }
}

type MountedForm = Awaited<ReturnType<typeof mountForm>>

describe('validateAndBuildPayload', () => {
  it('reports what is missing in the shared fields and in the fields of the source together', async () => {
    const { form } = await mountForm()

    expect(await form.validateAndBuildPayload()).toBeUndefined()
    expect(form.srSelectBindings.value.error).toEqual(toDangerMessage(t('sr-required')))
    expect(form.nameInputBindings.value.error).toEqual(toDangerMessage(t('name-required')))
    expect(form.sourceForms.empty.allocatedSpaceBindings.value.error).toEqual(
      toDangerMessage(t('allocated-space-required'))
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
    const { form, fillShared } = await mountForm()
    await fillShared()
    form.source.value = VDI_SOURCE.FILE
    form.sourceForms.file.fileBindings.value.onSelect(VDI_FORM_FILE)

    expect(await form.validateAndBuildPayload()).toEqual(IMPORT_VDI_RESULT)
  })

  describe('with an ISO SR target', () => {
    beforeEach(() => {
      xoCollectionsMock.srs.value = [VDI_FORM_SR, VDI_FORM_ISO_SR]
    })

    it('reports a missing URL with the missing shared fields', async () => {
      const { form } = await mountForm(VDI_FORM_ISO_SR_TARGET)

      expect(await form.validateAndBuildPayload()).toBeUndefined()
      expect(form.nameInputBindings.value.error).toEqual(toDangerMessage(t('name-required')))
      expect(form.sourceForms.url.urlInputBindings.value.error).toEqual(toDangerMessage(t('url-required')))
    })

    it('imports the URL on the preselected ISO SR, named after its file', async () => {
      const { form } = await mountForm(VDI_FORM_ISO_SR_TARGET)
      form.sourceForms.url.urlInputBindings.value['onUpdate:modelValue'](IMPORT_VDI_FROM_URL_PAYLOAD.url)

      expect(await form.validateAndBuildPayload()).toEqual({
        source: VDI_SOURCE.URL,
        payload: { ...IMPORT_VDI_FROM_URL_PAYLOAD, name_label: 'debian-13.iso' },
      })
    })
  })

  describe('with an SR target', () => {
    beforeEach(() => {
      xoCollectionsMock.srs.value = [VDI_FORM_SR, VDI_FORM_OTHER_SR]
    })

    // Every field but the SR, for both sources
    function fillAllButSr({ form, fillName, fillAllocatedSpace }: MountedForm) {
      fillName()
      fillAllocatedSpace()
      form.sourceForms.file.fileBindings.value.onSelect(VDI_FORM_FILE)
    }

    it.each([
      ['creates an empty VDI', VDI_SOURCE.EMPTY, DETACHED_EMPTY_VDI_PAYLOAD],
      ['imports the file', VDI_SOURCE.FILE, DETACHED_IMPORT_VDI_PAYLOAD],
    ])('%s on the preselected SR, attached to no VM', async (_, source, payload) => {
      const mounted = await mountForm(VDI_FORM_SR_TARGET)
      fillAllButSr(mounted)
      mounted.form.source.value = source

      expect(await mounted.form.validateAndBuildPayload()).toEqual({ source, payload })
    })

    it('creates the VDI on another SR once the user picked it', async () => {
      const mounted = await mountForm(VDI_FORM_SR_TARGET)
      fillAllButSr(mounted)

      await mounted.pickSr(1)

      expect((await mounted.form.validateAndBuildPayload())?.payload).toMatchObject({ srId: VDI_FORM_OTHER_SR.id })
    })
  })
})

describe('source', () => {
  it.each([
    ['Empty for a VM target', { vm: VDI_FORM_VM }, VDI_SOURCE.EMPTY],
    ['Empty for a regular SR target', VDI_FORM_SR_TARGET, VDI_SOURCE.EMPTY],
    ['URL for an ISO SR target', VDI_FORM_ISO_SR_TARGET, VDI_SOURCE.URL],
  ])('is %s by default', async (_, target, source) => {
    expect((await mountForm(target)).form.source.value).toBe(source)
  })

  it('keeps the values of each source while the user switches between them', async () => {
    const { form, fill } = await mountForm()
    await fill()
    form.source.value = VDI_SOURCE.FILE
    form.sourceForms.file.fileBindings.value.onSelect(VDI_FORM_FILE)

    form.source.value = VDI_SOURCE.EMPTY
    form.source.value = VDI_SOURCE.FILE

    expect(form.sourceForms.empty.allocatedSpaceBindings.value.modelValue).toBe(10)
    expect(form.sourceForms.file.fileBindings.value.file).toBe(VDI_FORM_FILE)
  })
})

describe('for a user allowed to create on an SR and to import on another one', () => {
  beforeEach(() => {
    xoCollectionsMock.srs.value = [VDI_FORM_SR, VDI_FORM_OTHER_SR]
    currentUserMock.logInUser([createEmptyVdiPrivilege(VDI_FORM_SR), createVdiUploadPrivilege(VDI_FORM_OTHER_SR)])
  })

  it('restricts no source', async () => {
    expect((await mountForm()).form.sourceDisabledReasons.value).toEqual({ url: t('only-available-for-iso-srs') })
  })

  it.each([
    [VDI_SOURCE.EMPTY, VDI_FORM_SR],
    [VDI_SOURCE.FILE, VDI_FORM_OTHER_SR],
  ])('offers only the SR the %s source is allowed on', async (source, sr) => {
    const { form, findSrLabels } = await mountForm()
    form.source.value = source

    expect(await findSrLabels()).toEqual([expect.stringContaining(sr.name_label)])
  })

  it('drops the picked SR once the chosen source is not allowed on it', async () => {
    const { form, fillShared } = await mountForm()
    await fillShared()
    form.sourceForms.file.fileBindings.value.onSelect(VDI_FORM_FILE)

    form.source.value = VDI_SOURCE.FILE
    await flushPromises()

    expect(await form.validateAndBuildPayload()).toBeUndefined()
    expect(form.srSelectBindings.value.error).toEqual(toDangerMessage(t('sr-required')))
  })

  it('does not preselect an SR target the default source is not allowed on', async () => {
    const { form, fillName, fillAllocatedSpace } = await mountForm({ sr: VDI_FORM_OTHER_SR })
    fillName()
    fillAllocatedSpace()

    expect(await form.validateAndBuildPayload()).toBeUndefined()
    expect(form.srSelectBindings.value.error).toEqual(toDangerMessage(t('sr-required')))
  })
})

describe('for a user allowed to import only', () => {
  beforeEach(() => {
    currentUserMock.logInUser([createVdiUploadPrivilege()])
  })

  it('restricts the Empty source and starts on the File one', async () => {
    const { form } = await mountForm()

    expect(form.sourceDisabledReasons.value).toMatchObject({ empty: t('permission-required'), file: undefined })
    expect(form.source.value).toBe(VDI_SOURCE.FILE)
  })

  it('preselects the SR target the File source is allowed on', async () => {
    const { form, fillName } = await mountForm(VDI_FORM_SR_TARGET)
    fillName()
    form.sourceForms.file.fileBindings.value.onSelect(VDI_FORM_FILE)

    expect((await form.validateAndBuildPayload())?.payload).toMatchObject({ srId: VDI_FORM_SR.id })
  })
})

describe('for a user allowed to import a URL into another ISO SR than the ISO SR target', () => {
  beforeEach(() => {
    xoCollectionsMock.srs.value = [VDI_FORM_SR, VDI_FORM_ISO_SR, VDI_FORM_OTHER_ISO_SR]
    currentUserMock.logInUser([
      createVdiUrlImportPrivilege(VDI_FORM_OTHER_ISO_SR),
      createEmptyVdiPrivilege(VDI_FORM_ISO_SR),
    ])
  })

  it('starts on the URL source, not restricted', async () => {
    const { form } = await mountForm(VDI_FORM_ISO_SR_TARGET)

    expect(form.source.value).toBe(VDI_SOURCE.URL)
    expect(form.sourceDisabledReasons.value.url).toBeUndefined()
  })

  it('offers only the ISO SR the URL source is allowed on', async () => {
    const { findSrLabels } = await mountForm(VDI_FORM_ISO_SR_TARGET)

    expect(await findSrLabels()).toEqual([expect.stringContaining(VDI_FORM_OTHER_ISO_SR.name_label)])
  })

  it('does not preselect the ISO SR target', async () => {
    const { form, fillName } = await mountForm(VDI_FORM_ISO_SR_TARGET)
    fillName()
    form.sourceForms.url.urlInputBindings.value['onUpdate:modelValue'](IMPORT_VDI_FROM_URL_PAYLOAD.url)

    expect(await form.validateAndBuildPayload()).toBeUndefined()
    expect(form.srSelectBindings.value.error).toEqual(toDangerMessage(t('sr-required')))
  })
})

describe('for a user not allowed to import a URL', () => {
  it('still starts on the URL source of an ISO SR target, restricted', async () => {
    xoCollectionsMock.srs.value = [VDI_FORM_ISO_SR]
    currentUserMock.logInUser([createEmptyVdiPrivilege(VDI_FORM_ISO_SR)])

    const { form } = await mountForm(VDI_FORM_ISO_SR_TARGET)

    expect(form.source.value).toBe(VDI_SOURCE.URL)
    expect(form.sourceDisabledReasons.value).toEqual({
      empty: t('not-available-for-iso-srs'),
      file: t('not-available-for-iso-srs'),
      url: t('permission-required'),
    })
  })
})

describe('sourceDisabledReasons', () => {
  it.each([
    ['only the URL source for a VM target', { vm: VDI_FORM_VM }, { url: t('only-available-for-iso-srs') }],
    ['only the URL source for a regular SR target', VDI_FORM_SR_TARGET, { url: t('only-available-for-iso-srs') }],
    [
      'the Empty and File sources for an ISO SR target',
      VDI_FORM_ISO_SR_TARGET,
      { empty: t('not-available-for-iso-srs'), file: t('not-available-for-iso-srs') },
    ],
  ])('refuses %s, and tells why', async (_, target, reasons) => {
    expect((await mountForm(target)).form.sourceDisabledReasons.value).toEqual(reasons)
  })
})

describe('srSelectBindings', () => {
  beforeEach(() => {
    xoCollectionsMock.srs.value = [VDI_FORM_SR, VDI_FORM_ISO_SR, VDI_FORM_OTHER_ISO_SR]
  })

  it.each([
    ['the writable SRs of the pool for a VM target', { vm: VDI_FORM_VM }, [VDI_FORM_SR]],
    ['the writable SRs of the pool for a regular SR target', VDI_FORM_SR_TARGET, [VDI_FORM_SR]],
    ['the ISO SRs of the pool for an ISO SR target', VDI_FORM_ISO_SR_TARGET, [VDI_FORM_ISO_SR, VDI_FORM_OTHER_ISO_SR]],
  ])('lists %s', async (_, target, srs) => {
    const { findSrLabels } = await mountForm(target)

    expect(await findSrLabels()).toEqual(srs.map(sr => expect.stringContaining(sr.name_label)))
  })

  it('lists only the shared SRs and the local SRs of the host an SR target was reached from', async () => {
    const hostId = VDI_FORM_SR.$container as FrontXoHost['id']
    const sharedSr = createSr({ ...VDI_FORM_OTHER_SR, id: 'sr-shared' as FrontXoSr['id'], shared: true })
    const otherHostSr = createSr({ ...VDI_FORM_OTHER_SR, $container: OTHER_HOST_ID })
    xoCollectionsMock.srs.value = [VDI_FORM_SR, sharedSr, otherHostSr]

    const { findSrLabels } = await mountForm({ sr: VDI_FORM_SR, hostId })

    expect(await findSrLabels()).toHaveLength(2)
  })
})

describe('nameInputBindings', () => {
  it('takes the name of the file picked for an unnamed VDI', async () => {
    const { form } = await mountForm()

    form.sourceForms.file.fileBindings.value.onSelect(VDI_FORM_FILE)

    expect(form.nameInputBindings.value.modelValue).toBe('my-disk')
  })
})
