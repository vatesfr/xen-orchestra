import { createV2vConnection } from '@/test/create-v2v-connection.ts'
import type { XoV2vConnection } from '@vates/types'

type V2vConnectionFormFields = {
  formData: { host: string; port: string; username: string; password: string }
}

// The connection form fields a user types in for `connection`
export function toV2vConnectionFormData(connection: XoV2vConnection = createV2vConnection()) {
  return {
    host: connection.host,
    port: String(connection.port),
    username: connection.username,
    password: connection.password,
  }
}

export function fillV2vConnectionForm(form: V2vConnectionFormFields, connection?: XoV2vConnection) {
  Object.assign(form.formData, toV2vConnectionFormData(connection))
}
