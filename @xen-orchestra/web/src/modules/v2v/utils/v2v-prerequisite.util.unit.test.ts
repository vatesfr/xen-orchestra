import { getV2vPrerequisiteState, isV2vPrerequisiteOk } from '@/modules/v2v/utils/v2v-prerequisite.util.ts'
import { V2V_PLATFORM, type XoV2vStatus } from '@vates/types'

const VECTURA_OK: XoV2vStatus = { vectura: { status: 'success' }, smb: { status: 'error', error: 'no mount.cifs' } }

const VECTURA_ERROR: XoV2vStatus = {
  vectura: { status: 'error', error: 'vectura is not runnable' },
  smb: { status: 'success' },
}

function getState(status: XoV2vStatus | undefined, hasError = false, platform: V2V_PLATFORM = V2V_PLATFORM.VMWARE) {
  return getV2vPrerequisiteState({ status, hasError, platform })
}

describe('getV2vPrerequisiteState', () => {
  it('is checking until the status is received', () => {
    expect(getState(undefined)).toEqual({ state: 'checking' })
  })

  it('is an error without detail when the status cannot be fetched', () => {
    expect(getState(undefined, true)).toEqual({ state: 'error', error: undefined })
  })

  it('is an error with the reason when vectura reports one', () => {
    expect(getState(VECTURA_ERROR)).toEqual({ state: 'error', error: 'vectura is not runnable' })
  })

  it('is ok when vectura reports a success', () => {
    expect(getState(VECTURA_OK)).toEqual({ state: 'ok' })
  })

  it('keeps the received status when a later refresh fails', () => {
    expect(getState(VECTURA_OK, true)).toEqual({ state: 'ok' })
    expect(getState(VECTURA_ERROR, true)).toEqual({ state: 'error', error: 'vectura is not runnable' })
  })

  it('reads the SMB mount for Hyper-V, whatever vectura reports', () => {
    expect(getState(VECTURA_ERROR, false, V2V_PLATFORM.HYPERV)).toEqual({ state: 'ok' })
    expect(getState(VECTURA_OK, false, V2V_PLATFORM.HYPERV)).toEqual({ state: 'error', error: 'no mount.cifs' })
  })

  it.each([
    ['checking until the status is received', false, { state: 'checking' }],
    ['an error without detail when the status cannot be fetched', true, { state: 'error', error: undefined }],
  ])('is %s for Hyper-V too', (_, hasError, state) => {
    expect(getState(undefined, hasError, V2V_PLATFORM.HYPERV)).toEqual(state)
  })
})

describe('isV2vPrerequisiteOk', () => {
  it('is true only once the prerequisite check is ok', () => {
    expect(isV2vPrerequisiteOk({ state: 'ok' })).toBe(true)
  })

  it.each([{ state: 'checking' }, { state: 'error', error: undefined }] as const)(
    'is false while the prerequisite is $state',
    prerequisite => {
      expect(isV2vPrerequisiteOk(prerequisite)).toBe(false)
    }
  )
})
