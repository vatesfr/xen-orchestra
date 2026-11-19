import { verifyTotp } from '@vates/otp'
import { invalidParameters } from 'xo-common/api-errors.js'

export class UserService {
  async assertTotp(params: { otp: string; secret: string }) {
    let isTokenValid: boolean
    try {
      isTokenValid = await verifyTotp(params.otp, { secret: params.secret })
    } catch (error) {
      throw invalidParameters('invalid OTP secret', {
        cause: error instanceof Error ? error.message : JSON.stringify(error),
      })
    }

    if (!isTokenValid) {
      throw invalidParameters('invalid OTP token')
    }
  }
}
