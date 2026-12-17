import { defineJobArg } from '@core/packages/job'

export type XoProxyEditPayload = {
  name?: string
  address?: string | null
  vmUuid?: string | null
}

export const xoProxyEditPayloadArg = defineJobArg<XoProxyEditPayload | undefined>({
  identify: false,
  toArray: false,
})
