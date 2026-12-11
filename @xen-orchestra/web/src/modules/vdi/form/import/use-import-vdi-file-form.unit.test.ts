import {
  IMPORT_VDI_ACCEPTED_FILE_TYPE,
  useImportVdiFileForm,
} from '@/modules/vdi/form/import/use-import-vdi-file-form.ts'
import { mountComposableWithI18n } from '@/test/mount-composable.ts'
import {
  IMPORT_VDI_PAYLOAD,
  VDI_FORM_FILE,
  VDI_FORM_REPLACED_FILE,
  VDI_SHARED_PAYLOAD,
} from '@/test/vdi-form-fixtures.ts'
import { toDangerMessage } from '@core/utils/input-wrapper-message.util.ts'
import { ref } from 'vue'

function mountFileForm(name = '') {
  const nameLabel = ref(name)

  return { form: mountComposableWithI18n(() => useImportVdiFileForm(nameLabel)), nameLabel }
}

describe('fileBindings', () => {
  it('asks for a RAW file, none picked yet, and tells the import may take a while', () => {
    const { form } = mountFileForm()

    expect(form.fileBindings).toMatchObject({
      label: form.t('file'),
      accept: IMPORT_VDI_ACCEPTED_FILE_TYPE,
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
      toDangerMessage(form.t('only-file-types-accepted', { types: IMPORT_VDI_ACCEPTED_FILE_TYPE }))
    )
  })

  it('stops reporting the rejected file type once a file is picked', () => {
    const { form } = mountFileForm()
    form.fileBindings.onReject()

    form.fileBindings.onSelect(VDI_FORM_FILE)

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
  it('imports the picked file', () => {
    const { form } = mountFileForm()
    form.fileBindings.onSelect(VDI_FORM_FILE)

    expect(form.buildPayload(VDI_SHARED_PAYLOAD)).toEqual(IMPORT_VDI_PAYLOAD)
  })
})
