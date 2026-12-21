import { defineJobArg } from '@core/packages/job'

export type XoProxyEditPayload = {
  name?: string
  vmUuid?: string | null
}

export const xoProxyEditPayloadArg = defineJobArg<XoProxyEditPayload | undefined>({
  identify: false,
  toArray: false,
})
