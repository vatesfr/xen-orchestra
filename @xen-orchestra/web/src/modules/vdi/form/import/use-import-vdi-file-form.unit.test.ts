import { useImportVdiFileForm } from '@/modules/vdi/form/import/use-import-vdi-file-form.ts'
import { IMPORT_VDI_ACCEPTED_FILE_TYPES } from '@/modules/vdi/utils/import-vdi-file.util.ts'
import { createQcow2File } from '@/test/create-qcow2-file.ts'
import { createVhdFile, VHD_DISK_TYPE } from '@/test/create-vhd-file.ts'
import { mountComposableWithI18n } from '@/test/mount-composable.ts'
import {
  IMPORT_VDI_PAYLOAD,
  VDI_FORM_FILE,
  VDI_FORM_REPLACED_FILE,
  VDI_SHARED_PAYLOAD,
} from '@/test/vdi-form-fixtures.ts'
import { toDangerMessage } from '@core/utils/input-wrapper-message.util.ts'
import { ref } from 'vue'

const REJECTED_VHD_FILE = createVhdFile(VHD_DISK_TYPE.FIXED)
const REJECTED_QCOW2_FILE = createQcow2File({ withMagic: false })

function mountFileForm(name = '') {
  const nameLabel = ref(name)

  return { form: mountComposableWithI18n(() => useImportVdiFileForm(nameLabel)), nameLabel }
}

describe('fileBindings', () => {
  it('asks for a RAW, VHD or QCOW2 file, none picked yet, and tells the import may take a while', () => {
    const { form } = mountFileForm()

    expect(form.fileBindings).toMatchObject({
      label: form.t('file'),
      accept: ['.raw', '.vhd', '.qcow2'],
      required: true,
      file: undefined,
      error: undefined,
      info: form.t('import-may-take-a-while'),
    })
  })

  it('reports a rejected file type, over a missing file', async () => {
    const { form } = mountFileForm()
    await form.validate()

    form.fileBindings.onReject()

    expect(form.fileBindings.error).toEqual(
      toDangerMessage(form.t('only-file-types-accepted', { types: IMPORT_VDI_ACCEPTED_FILE_TYPES.join(', ') }))
    )
  })

  it('stops reporting the rejected file type once a file is picked', () => {
    const { form } = mountFileForm()
    form.fileBindings.onReject()

    form.fileBindings.onSelect(VDI_FORM_FILE)

    expect(form.fileBindings.error).toBeUndefined()
  })

  it.each([
    ['a fixed VHD', REJECTED_VHD_FILE, 'only-dynamic-or-differencing-vhd-accepted'],
    ['a QCOW2 without its magic number', REJECTED_QCOW2_FILE, 'only-valid-qcow2-accepted'],
  ] as const)('rejects %s, and keeps the picked file and the VDI name', async (_, rejectedFile, messageKey) => {
    const { form, nameLabel } = mountFileForm()
    await form.fileBindings.onSelect(VDI_FORM_FILE)
    nameLabel.value = ''

    await form.fileBindings.onSelect(rejectedFile)

    expect(form.fileBindings.error).toEqual(toDangerMessage(form.t(messageKey)))
    expect(form.fileBindings.file).toBe(VDI_FORM_FILE)
    expect(nameLabel.value).toBe('')
  })

  it.each([
    ['VHD once a dynamic VHD', REJECTED_VHD_FILE, createVhdFile()],
    ['QCOW2 once a valid QCOW2', REJECTED_QCOW2_FILE, createQcow2File()],
  ])('stops reporting the rejected %s is picked', async (_, rejectedFile, importableFile) => {
    const { form } = mountFileForm()
    await form.fileBindings.onSelect(rejectedFile)

    await form.fileBindings.onSelect(importableFile)

    expect(form.fileBindings.error).toBeUndefined()
  })
})

describe('validate', () => {
  it('rejects a missing file and reports it on the field', async () => {
    const { form } = mountFileForm()

    expect(await form.validate()).toBe(false)
    expect(form.fileBindings.error).toEqual(toDangerMessage(form.t('file-required')))
  })

  it('accepts a picked file', async () => {
    const { form } = mountFileForm()
    form.fileBindings.onSelect(VDI_FORM_FILE)

    expect(await form.validate()).toBe(true)
    expect(form.fileBindings.error).toBeUndefined()
  })
})

describe('fileBindings.file', () => {
  it('is the last picked file', () => {
    const { form } = mountFileForm()
    form.fileBindings.onSelect(VDI_FORM_REPLACED_FILE)

    form.fileBindings.onSelect(VDI_FORM_FILE)

    expect(form.fileBindings.file).toBe(VDI_FORM_FILE)
  })

  it('is removed on demand', () => {
    const { form } = mountFileForm()
    form.fileBindings.onSelect(VDI_FORM_FILE)

    form.fileBindings.onRemove()

    expect(form.fileBindings.file).toBeUndefined()
  })
})

describe('fileBindings.onSelect', () => {
  it.each([
    ['names an unnamed VDI after the file, without its extension', '', 'my-disk'],
    ['keeps the name already given to the VDI', 'My VDI', 'My VDI'],
  ])('%s', (_, name, expectedName) => {
    const { form, nameLabel } = mountFileForm(name)

    form.fileBindings.onSelect(VDI_FORM_FILE)

    expect(nameLabel.value).toBe(expectedName)
  })
})

describe('buildPayload', () => {
  it('imports the picked RAW file', () => {
    const { form } = mountFileForm()
    form.fileBindings.onSelect(VDI_FORM_FILE)

    expect(form.buildPayload(VDI_SHARED_PAYLOAD)).toEqual(IMPORT_VDI_PAYLOAD)
  })

  it.each([
    ['dynamic VHD file as a VHD', createVhdFile(), 'vhd'],
    ['valid QCOW2 file as a QCOW2', createQcow2File(), 'qcow2'],
  ])('imports the picked %s', async (_, file, format) => {
    const { form } = mountFileForm()
    await form.fileBindings.onSelect(file)

    expect(form.buildPayload(VDI_SHARED_PAYLOAD)).toEqual({ ...VDI_SHARED_PAYLOAD, file, format })
  })
})
