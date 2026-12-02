import { mockedExport } from '@/test/spy-on-module.ts'

type ModalEvent = 'onConfirm' | 'onCancel'

/**
 * A mocked modal composable of `@core/composables/modals/` (an export of a module of `global-module-mocks.ts`), whose
 * overlay a unit test cannot open: from `reset()` on, the composable returns the `open` spy; `answer(event)` sets how
 * the next opening is answered. Call `reset()` in `beforeEach`.
 */
export function createModalMock(useModal: unknown) {
  const use = mockedExport(useModal)
  const open = vi.fn()

  return {
    open,
    answer(event: ModalEvent) {
      open.mockResolvedValue({ event })
    },
    reset() {
      open.mockReset()
      use.mockReturnValue({ open })
    },
  }
}
