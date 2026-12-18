import { invalidParameters } from 'xo-common/api-errors.js'

import type { CreateBondedNetworkBody, CreateInternalNetworkBody, CreateNetworkBody } from '../pools/pool.type.mjs'
import type { AuthenticatedRequest, ReplaceKey } from '../helpers/helper.type.mjs'
import type { Unbrand } from '../open-api/common/response.common.mjs'
import type { NextFunction, Response as ExResponse } from 'express'
import type { RestApi } from '../rest-api/rest-api.mjs'
import type { Xapi, XenApiNetworkWrapped, XoNetwork, XoPool } from '@vates/types'

type NetworkCreateNames = Pick<
  Unbrand<CreateNetworkBody>,
  'name' | 'name_label' | 'description' | 'name_description' | 'mtu' | 'MTU' | 'pif' | 'pifId'
>

// maps the names the create routes accept to the ones xapi.createNetwork reads (name, description, mtu), and pifId
// to pif, the key the ACL selectors were written on, and refuses a body giving both spellings of one field or no
// name. The create routes call it before their task starts, so the refusal is a 422 and not a failed task
export function normalizeNetworkCreateBody<T extends NetworkCreateNames>(body: T) {
  const { name, name_label, description, name_description, mtu, MTU, pif, pifId, ...rest } = body

  if (name !== undefined && name_label !== undefined) {
    throw invalidParameters('give either name or name_label, not both')
  }
  if (description !== undefined && name_description !== undefined) {
    throw invalidParameters('give either description or name_description, not both')
  }
  if (mtu !== undefined && MTU !== undefined) {
    throw invalidParameters('give either mtu or MTU, not both')
  }
  if (pif !== undefined && pifId !== undefined) {
    throw invalidParameters('give either pif or pifId, not both')
  }

  const networkName = name_label ?? name
  if (networkName === undefined) {
    throw invalidParameters('name_label is required')
  }

  return {
    ...rest,
    ...((pifId ?? pif) !== undefined && { pif: pifId ?? pif }),
    name: networkName,
    description: name_description ?? description,
    mtu: MTU ?? mtu ?? 1500,
  }
}

// runs before acl(): acl() awaits its object callback outside any try, and Express 4 does not catch that rejection,
// so a refusal thrown there would hang the request. Checked here, the callback below can't throw
export function refuseInvalidNetworkCreateBody(req: AuthenticatedRequest, _res: ExResponse, next: NextFunction) {
  normalizeNetworkCreateBody(req.body)
  next()
}

// the ACL checks the privileges against the names xapi reads, so the selectors written on name, description and
// mtu match whatever spelling the client used
export function networkCreateAclObject({ req }: { req: AuthenticatedRequest }) {
  return normalizeNetworkCreateBody(req.body)
}

export class NetworkService {
  #restApi: RestApi

  constructor(restApi: RestApi) {
    this.#restApi = restApi
  }

  // body must come from normalizeNetworkCreateBody
  async create(
    poolId: XoPool['id'],
    body: (ReplaceKey<CreateNetworkBody, 'pif', 'pifId'> | CreateBondedNetworkBody | CreateInternalNetworkBody) & {
      name: string
    }
  ): Promise<XoNetwork['id']> {
    const { nbd, insecureNbd, ...rest } = body
    if (nbd && insecureNbd) {
      throw invalidParameters('nbd and insecureNbd are mutually exclusive')
    }

    const xapiPool = this.#restApi.getXapiObject<XoPool>(poolId, 'pool')
    const xapi = xapiPool.$xapi

    let xapiNetwork: XenApiNetworkWrapped

    const createParams: Parameters<Xapi['createBondedNetwork']>[0] | Parameters<Xapi['createNetwork']>[0] = rest

    if ('pifIds' in createParams) {
      xapiNetwork = await xapi.createBondedNetwork(createParams)
    } else {
      xapiNetwork = await xapi.createNetwork(createParams)
    }

    if (nbd) {
      await xapiNetwork.$call('add_purpose', 'nbd')
    } else if (insecureNbd) {
      await xapiNetwork.$call('add_purpose', 'insecure_nbd')
    }

    return xapiNetwork.uuid as XoNetwork['id']
  }
}
