import { useImportVdiUrlForm } from '@/modules/vdi/form/import/use-import-vdi-url-form.ts'
import { mountComposableWithI18n } from '@/test/mount-composable.ts'
import { IMPORT_VDI_FROM_URL_PAYLOAD, VDI_FORM_VM } from '@/test/vdi-form-fixtures.ts'
import { toDangerMessage } from '@core/utils/input-wrapper-message.util.ts'
import { ref } from 'vue'

const { url: URL_VALUE, ...SHARED_PAYLOAD } = IMPORT_VDI_FROM_URL_PAYLOAD

function mountUrlForm(name = '') {
  const nameLabel = ref(name)
  const form = mountComposableWithI18n(() => useImportVdiUrlForm(nameLabel))

  function typeUrl(value: string) {
    form.urlInputBindings['onUpdate:modelValue'](value)
  }

  return { form, nameLabel, typeUrl }
}

describe('urlInputBindings', () => {
  it('asks for a URL, none typed yet', () => {
    const { form } = mountUrlForm()

    expect(form.urlInputBindings).toMatchObject({
      label: form.t('url'),
      required: true,
      modelValue: '',
      error: undefined,
    })
  })
})

describe('urlInfo', () => {
  it('tells that the XO server downloads the file', () => {
    const { form } = mountUrlForm()

    expect(form.urlInfo).toBe(form.t('import-from-url-info'))
  })
})

describe('validate', () => {
  it('rejects a missing URL and reports it on the field', async () => {
    const { form } = mountUrlForm()

    expect(await form.validate()).toBe(false)
    expect(form.urlInputBindings.error).toEqual(toDangerMessage(form.t('url-required')))
  })

  it.each([
    ['a value that is not a URL', 'debian-13.iso'],
    ['another protocol than http or https', 'ftp://example.com/debian-13.iso'],
    ['credentials', 'https://user:secret@example.com/debian-13.iso'],
  ])('rejects %s and reports it on the field', async (_, value) => {
    const { form, typeUrl } = mountUrlForm()
    typeUrl(value)

    expect(await form.validate()).toBe(false)
    expect(form.urlInputBindings.error).toEqual(toDangerMessage(form.t('url-must-be-http-without-credentials')))
  })

  it.each([
    ['an https URL', URL_VALUE],
    ['a URL without file extension', 'http://10.1.2.3:8080/download?id=42'],
  ])('accepts %s', async (_, value) => {
    const { form, typeUrl } = mountUrlForm()
    typeUrl(value)

    expect(await form.validate()).toBe(true)
    expect(form.urlInputBindings.error).toBeUndefined()
  })
})

describe('the VDI name', () => {
  it('takes the file name of the URL for an unnamed VDI', () => {
    const { nameLabel, typeUrl } = mountUrlForm()

    typeUrl(URL_VALUE)

    expect(nameLabel.value).toBe('debian-13.iso')
  })

  it('follows the URL while it is typed', () => {
    const { nameLabel, typeUrl } = mountUrlForm()

    typeUrl('https://example.com/deb')
    typeUrl('https://example.com/debian-13.iso')

    expect(nameLabel.value).toBe('debian-13.iso')
  })

  it('is emptied when the URL has no file name anymore', () => {
    const { nameLabel, typeUrl } = mountUrlForm()
    typeUrl(URL_VALUE)

    typeUrl('https://')

    expect(nameLabel.value).toBe('')
  })

  it('keeps the name already given to the VDI', () => {
    const { nameLabel, typeUrl } = mountUrlForm('My ISO')

    typeUrl(URL_VALUE)

    expect(nameLabel.value).toBe('My ISO')
  })

  it('stops following the URL once the user changed the name', () => {
    const { nameLabel, typeUrl } = mountUrlForm()
    typeUrl(URL_VALUE)
    nameLabel.value = 'My ISO'

    typeUrl('https://example.com/other.iso')

    expect(nameLabel.value).toBe('My ISO')
  })
})

describe('buildPayload', () => {
  it('imports the URL with the shared fields', () => {
    const { form, typeUrl } = mountUrlForm()
    typeUrl(URL_VALUE)

    expect(form.buildPayload(SHARED_PAYLOAD)).toEqual(IMPORT_VDI_FROM_URL_PAYLOAD)
  })

  it('keeps the description and leaves the VM out', () => {
    const { form, typeUrl } = mountUrlForm()
    typeUrl(URL_VALUE)

    expect(form.buildPayload({ ...SHARED_PAYLOAD, name_description: 'Installer', vm: VDI_FORM_VM.id })).toEqual({
      ...IMPORT_VDI_FROM_URL_PAYLOAD,
      name_description: 'Installer',
    })
  })
})
