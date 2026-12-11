import { type BaseNetworkFormData, useNetworkFormBase } from '@/modules/network/form/use-network-form-base.ts'
import type { NewInternalNetworkPayload } from '@/modules/network/jobs/xo-internal-network-create.job.ts'
import { type FrontXoPool } from '@/modules/pool/remote-resources/use-xo-pool-collection.ts'
import { type MaybeRefOrGetter, reactive } from 'vue'

export type NewInternalNetworkFormData = BaseNetworkFormData

export function useNewInternalNetworkForm(_poolId: MaybeRefOrGetter<FrontXoPool['id'] | undefined>) {
  const formData = reactive<NewInternalNetworkFormData>({
    pool: undefined,
    name: '',
    description: '',
    mtu: undefined,
    nbd: 'none',
  })

  const {
    validate,
    buildBasePayload,
    poolSelectBindings,
    nameInputBindings,
    descriptionInputBindings,
    mtuInputBindings,
    nbdRadioBindings,
  } = useNetworkFormBase(_poolId, formData, undefined, { mtuWarning: false })

  async function validateAndBuildPayload(): Promise<NewInternalNetworkPayload | undefined> {
    if (!(await validate())) {
      return undefined
    }

    return buildBasePayload()
  }

  return {
    poolSelectBindings,
    nameInputBindings,
    descriptionInputBindings,
    mtuInputBindings,
    nbdRadioBindings,
    validateAndBuildPayload,
  }
}
