import UiFileUploader, { type FileRejection } from '@core/components/ui/file-uploader/UiFileUploader.vue'
import { createFile } from '@core-test/create-file.ts'
import { createGlobalTestConfig } from '@core-test/create-global-test-config.ts'
import { getDropZone } from '@core-test/get-drop-zone.ts'
import { t } from '@core-test/i18n.ts'
import { mount, type VueWrapper } from '@vue/test-utils'
import { nextTick } from 'vue'

type FileUploaderProps = InstanceType<typeof UiFileUploader>['$props']

function mountFileUploader(props: Partial<FileUploaderProps> = {}) {
  return mount(UiFileUploader, {
    global: createGlobalTestConfig(),
    props: { accent: 'neutral', ...props },
  })
}

// happy-dom's `DragEvent` drops the `dataTransfer` it is given, so it is set on the event
async function dragFiles(wrapper: VueWrapper, type: 'dragenter' | 'drop', files: File[]) {
  const dataTransfer = new DataTransfer()

  for (const file of files) {
    dataTransfer.items.add(file)
  }

  const event = new Event(type, { cancelable: true })
  Object.defineProperty(event, 'dataTransfer', { value: dataTransfer })
  // The drop zone listens once its template ref is set, after the mount flush
  await nextTick()
  getDropZone(wrapper).element.dispatchEvent(event)
  await nextTick()
}

function dropFiles(wrapper: VueWrapper, files: File[]) {
  return dragFiles(wrapper, 'drop', files)
}

// The file dialog is an `<input type="file">` the uploader clicks without attaching it to the document
async function pickFiles(wrapper: VueWrapper, files: File[] | null) {
  const click = vi.spyOn(HTMLInputElement.prototype, 'click').mockImplementation(() => {})

  await getDropZone(wrapper).trigger('click')

  const fileInput = click.mock.contexts[0] as HTMLInputElement
  click.mockRestore()

  Object.defineProperty(fileInput, 'files', { value: files })
  fileInput.dispatchEvent(new Event('change'))

  return fileInput
}

type Emits = { select: unknown[][]; reject: unknown[][] }

const NO_EMITS: Emits = { select: [], reject: [] }

function selects(files: File[]): Emits {
  return { select: [[files]], reject: [] }
}

function rejects(rejections: FileRejection[]): Emits {
  return { select: [], reject: [[rejections]] }
}

function findEmits(wrapper: VueWrapper): Emits {
  return {
    select: wrapper.emitted('select') ?? [],
    reject: wrapper.emitted('reject') ?? [],
  }
}

describe('UiFileUploader', () => {
  it.each(['neutral', 'warning', 'danger'] as const)('renders the %s accent', accent => {
    expect(mountFileUploader({ accent }).classes()).toContain(`accent--${accent}`)
  })

  it('disables the drop zone and ignores a drop while disabled', async () => {
    const wrapper = mountFileUploader({ disabled: true })

    await dropFiles(wrapper, [createFile()])

    expect(wrapper.classes()).toContain('disabled')
    expect(getDropZone(wrapper).attributes('disabled')).toBe('')
    expect(findEmits(wrapper)).toEqual(NO_EMITS)
  })

  it('shows the drop zone as hovered while files are dragged over it', async () => {
    const wrapper = mountFileUploader()

    await dragFiles(wrapper, 'dragenter', [createFile()])

    expect(getDropZone(wrapper).classes()).toContain('is-over-dropzone')

    await dropFiles(wrapper, [createFile()])

    expect(getDropZone(wrapper).classes()).not.toContain('is-over-dropzone')
  })

  describe('hint', () => {
    it.each([
      ['no accept', {}],
      ['accept *', { accept: '*' }],
      ['an empty accept', { accept: [] }],
    ])('names any file type with %s', (_, props) => {
      expect(mountFileUploader(props).get('.hint').text()).toBe(t('any-file-type'))
    })

    it('lists the accepted types', () => {
      expect(
        mountFileUploader({ accept: ['.raw', '.vhd'] })
          .get('.hint')
          .text()
      ).toBe('.raw, .vhd')
    })

    it('shows the accept label over the accepted types', () => {
      expect(mountFileUploader({ accept: '.raw', acceptLabel: 'RAW disks' }).get('.hint').text()).toBe('RAW disks')
    })

    it('adds the max size to the accepted types', () => {
      expect(mountFileUploader({ accept: '.raw', maxSize: 1024 }).get('.hint').text()).toBe(
        t('file-types-and-max-size', { types: '.raw', size: '1 KiB' })
      )
    })
  })

  describe('file dialog', () => {
    it.each([true, false])('opens with the accepted types, multiple %s', async multiple => {
      const fileInput = await pickFiles(mountFileUploader({ accept: ['.raw', '.vhd'], multiple }), [])

      expect(fileInput).toMatchObject({ type: 'file', accept: '.raw,.vhd', multiple })
    })

    it('selects the picked file', async () => {
      const file = createFile()
      const wrapper = mountFileUploader()

      await pickFiles(wrapper, [file])

      expect(findEmits(wrapper)).toEqual(selects([file]))
    })

    it('emits nothing when the dialog hands no file list', async () => {
      const wrapper = mountFileUploader()

      await pickFiles(wrapper, null)

      expect(findEmits(wrapper)).toEqual(NO_EMITS)
    })
  })

  describe('dropped files', () => {
    const rawFile = createFile()
    const secondRawFile = createFile('second.raw')
    const upperCaseRawFile = createFile('DISK.RAW')
    const vhdFile = createFile('disk.vhd')
    const pngFile = createFile('photo.png', 'image/png')
    const mp3File = createFile('song.mp3', 'audio/mpeg')
    const pdfFile = createFile('doc.pdf', 'application/pdf')
    const textFile = createFile('notes.txt', 'text/plain')

    it.each([
      { case: 'accepts any file', props: { accept: '*' }, files: [textFile], emits: selects([textFile]) },
      {
        case: 'accepts an extension in any case',
        props: { accept: '.raw' },
        files: [upperCaseRawFile],
        emits: selects([upperCaseRawFile]),
      },
      { case: 'accepts a MIME type family', props: { accept: 'image/*' }, files: [pngFile], emits: selects([pngFile]) },
      {
        case: 'accepts an exact MIME type',
        props: { accept: 'application/pdf' },
        files: [pdfFile],
        emits: selects([pdfFile]),
      },
      {
        case: 'rejects another extension',
        props: { accept: '.raw' },
        files: [vhdFile],
        emits: rejects([{ file: vhdFile, reason: 'type' }]),
      },
      {
        case: 'rejects another MIME type family',
        props: { accept: 'image/*' },
        files: [mp3File],
        emits: rejects([{ file: mp3File, reason: 'type' }]),
      },
      {
        case: 'rejects another exact MIME type',
        props: { accept: 'application/pdf' },
        files: [textFile],
        emits: rejects([{ file: textFile, reason: 'type' }]),
      },
      {
        case: 'accepts a file of the max size',
        props: { maxSize: rawFile.size },
        files: [rawFile],
        emits: selects([rawFile]),
      },
      {
        case: 'rejects a file over the max size',
        props: { maxSize: rawFile.size - 1 },
        files: [rawFile],
        emits: rejects([{ file: rawFile, reason: 'size' }]),
      },
      {
        case: 'rejects a file of another type and over the max size for its type',
        props: { accept: '.raw', maxSize: 1 },
        files: [vhdFile],
        emits: rejects([{ file: vhdFile, reason: 'type' }]),
      },
      {
        case: 'selects every accepted file and rejects the others, multiple',
        props: { accept: '.raw', multiple: true },
        files: [rawFile, vhdFile, secondRawFile],
        emits: { select: [[[rawFile, secondRawFile]]], reject: [[[{ file: vhdFile, reason: 'type' }]]] },
      },
      {
        case: 'selects only the first of two accepted files, single',
        props: { accept: '.raw' },
        files: [rawFile, secondRawFile],
        emits: selects([rawFile]),
      },
      {
        case: 'selects only the accepted file and drops the rejected one, single',
        props: { accept: '.raw' },
        files: [vhdFile, rawFile],
        emits: selects([rawFile]),
      },
      {
        case: 'rejects every file when none is accepted, single',
        props: { accept: '.raw' },
        files: [vhdFile, textFile],
        emits: rejects([
          { file: vhdFile, reason: 'type' },
          { file: textFile, reason: 'type' },
        ]),
      },
    ] satisfies { case: string; props: Partial<FileUploaderProps>; files: File[]; emits: Emits }[])(
      '$case',
      async ({ props, files, emits }) => {
        const wrapper = mountFileUploader(props)

        await dropFiles(wrapper, files)

        expect(findEmits(wrapper)).toEqual(emits)
      }
    )
  })
})
