import VtsFileInput from '@core/components/file-input/VtsFileInput.vue'
import VtsInputWrapper from '@core/components/input-wrapper/VtsInputWrapper.vue'
import UiFileItem from '@core/components/ui/file-item/UiFileItem.vue'
import UiFileList from '@core/components/ui/file-list/UiFileList.vue'
import UiFileUploader from '@core/components/ui/file-uploader/UiFileUploader.vue'
import { createFile } from '@core-test/create-file.ts'
import { createGlobalTestConfig } from '@core-test/create-global-test-config.ts'
import { mount } from '@vue/test-utils'

type FileInputProps = InstanceType<typeof VtsFileInput>['$props']

const FILE = createFile('disk.raw')

function mountFileInput(props: Partial<FileInputProps> = {}) {
  return mount(VtsFileInput, {
    global: createGlobalTestConfig(),
    props: { label: 'Disk image', accept: '.raw', ...props },
  })
}

describe('VtsFileInput', () => {
  it('labels the uploader and shows its error', () => {
    const error = { content: 'File required', accent: 'danger' as const }

    expect(mountFileInput({ error }).getComponent(VtsInputWrapper).props()).toMatchObject({
      label: 'Disk image',
      message: [error],
    })
  })

  it('shows its info before its error', () => {
    const error = { content: 'File required', accent: 'danger' as const }

    expect(
      mountFileInput({ info: 'Keep this tab open', error }).getComponent(VtsInputWrapper).props('message')
    ).toEqual(['Keep this tab open', error])
  })

  it.each([
    ['optional', {}, false],
    ['required', { required: true }, true],
  ])('accepts the given types, %s', (_, props, required) => {
    expect(mountFileInput(props).getComponent(UiFileUploader).props()).toMatchObject({ accept: '.raw', required })
  })

  it('selects the first file the uploader accepts', () => {
    const wrapper = mountFileInput()

    wrapper.getComponent(UiFileUploader).vm.$emit('select', [FILE, createFile('other.raw')])

    expect(wrapper.emitted('select')).toEqual([[FILE]])
  })

  it('tells when the uploader rejects every file', () => {
    const wrapper = mountFileInput()

    wrapper.getComponent(UiFileUploader).vm.$emit('reject', [{ file: FILE, reason: 'type' }])

    expect(wrapper.emitted('reject')).toEqual([[]])
  })

  it('lists no file while none is picked', () => {
    expect(mountFileInput().findComponent(UiFileList).exists()).toBe(false)
  })

  it('lists the picked file as uploaded', () => {
    expect(mountFileInput({ file: FILE }).getComponent(UiFileItem).props()).toMatchObject({
      file: FILE,
      status: 'uploaded',
    })
  })

  it('removes the picked file on delete', () => {
    const wrapper = mountFileInput({ file: FILE })

    wrapper.getComponent(UiFileItem).vm.$emit('delete')

    expect(wrapper.emitted('remove')).toEqual([[]])
  })
})
