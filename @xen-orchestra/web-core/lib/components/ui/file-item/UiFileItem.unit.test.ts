import VtsMiddleEllipsis from '@core/components/middle-ellipsis/VtsMiddleEllipsis.vue'
import UiFileItem from '@core/components/ui/file-item/UiFileItem.vue'
import { createFile } from '@core-test/create-file.ts'
import { createGlobalTestConfig } from '@core-test/create-global-test-config.ts'
import { mount } from '@vue/test-utils'

function mountFileItem(fileName: string) {
  return mount(UiFileItem, {
    global: createGlobalTestConfig(),
    props: { file: createFile(fileName), status: 'uploaded' },
  })
}

describe('file name', () => {
  it.each([
    ['its extension and 10 more characters', 'my-disk.raw', 14],
    ['its last extension only', 'my-disk.tar.gz', 13],
    ['10 characters without extension', 'my-disk', 10],
  ])('keeps %s visible when truncated', (_, fileName, tailLength) => {
    expect(mountFileItem(fileName).getComponent(VtsMiddleEllipsis).props('tailLength')).toBe(tailLength)
  })
})
