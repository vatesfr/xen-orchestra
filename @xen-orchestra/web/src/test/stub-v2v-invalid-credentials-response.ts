import { stubFetchResponse } from '@/test/stub-fetch-response.ts'
import { V2V_ERROR_CODE } from '@vates/types'

// What the V2V routes answer when the source rejects the username or the password: `error` is how the server explains
// it, which only matters for Hyper-V
export function stubV2vInvalidCredentialsResponse(error = 'invalid credentials') {
  return stubFetchResponse(422, { error, data: { code: V2V_ERROR_CODE.INVALID_CREDENTIALS } })
}
