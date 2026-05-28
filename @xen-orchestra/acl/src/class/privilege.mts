import * as CM from 'complex-matcher'
import type { XoAclPrivilege, XoAclSupportedActions, XoAclSupportedResource } from '@vates/types/lib/xen-orchestra/acl'

import { SUPPORTED_ACTIONS_BY_RESOURCE } from '../actions/index.mjs'

export type SupportedActionsByResource = typeof SUPPORTED_ACTIONS_BY_RESOURCE
export type SupportedResource = XoAclSupportedResource<SupportedActionsByResource>
export type SupportedActions<T extends SupportedResource> = XoAclSupportedActions<SupportedActionsByResource, T>
export type TPrivilege<T extends SupportedResource> = XoAclPrivilege<SupportedActionsByResource, T>

export const UNKNOWN = Symbol('UNKNOWN')

/**
 * Lists the top-level fields read by a selector.
 */
function getSelectorFields(node: CM.Node): string[] {
  if (node instanceof CM.Property || node instanceof CM.TruthyProperty) {
    return [node.name]
  }
  if (node instanceof CM.Not) {
    return getSelectorFields(node.child)
  }
  if (node instanceof CM.And || node instanceof CM.Or) {
    return node.children.flatMap(getSelectorFields)
  }
  return node instanceof CM.Null ? [] : ['*']
}

export class Privilege<T extends SupportedResource> {
  #action: TPrivilege<T>['action']
  #selector?: CM.Node
  #selectorFields: string[] = []
  #resource: TPrivilege<T>['resource']
  #effect: TPrivilege<T>['effect']

  constructor({
    action,
    selector,
    resource,
    effect,
  }: {
    action: TPrivilege<T>['action']
    selector?: TPrivilege<T>['selector']
    resource: TPrivilege<T>['resource']
    effect: TPrivilege<T>['effect']
  }) {
    Privilege.checkActionIsValid(resource, action)

    this.#action = action
    this.#resource = resource
    this.#effect = effect

    if (selector !== undefined) {
      const node = CM.parse(selector)
      this.#selector = node
      this.#selectorFields = getSelectorFields(node)
    }
  }

  get effect() {
    return this.#effect
  }

  #matchAction<Resource extends SupportedResource = T>(action: SupportedActions<Resource>) {
    // A privilege allows its own action and every action below it in the tree:
    // e.g. `*`, `import`, `import:vdi` and `import:vdi:url` all allow `import:vdi:url`,
    // but `import:vdi:upload` does not (it is a sibling, not a parent)
    return this.#action === '*' || this.#action === action || action.startsWith(`${this.#action}:`)
  }

  #matchSelector(object: object, knownFields?: string[], resolver?: (id: string) => object | undefined) {
    if (this.#selector === undefined) {
      return true
    }

    // `*` is a term not bound to a property (e.g. `foo`), it may match any field, including missing ones
    // The `*` check is there to handle the case where a `*` field would exist
    if (
      knownFields !== undefined &&
      this.#selectorFields.some(field => field === '*' || !(field in object || knownFields.includes(field)))
    ) {
      return UNKNOWN
    }

    return this.#selector.createPredicate(resolver)(object)
  }

  #matchResource(resource: string): resource is SupportedResource {
    return resource === this.#resource
  }

  match<Resource extends SupportedResource = T>(
    constraint: {
      action: SupportedActions<Resource>
      resource: Resource
      object: object
      knownFields?: string[]
    },
    resolver?: (id: string) => object | undefined
  ): boolean | typeof UNKNOWN {
    return (
      this.#matchResource(constraint.resource) &&
      this.#matchAction(constraint.action) &&
      this.#matchSelector(constraint.object, constraint.knownFields, resolver)
    )
  }

  /**
   * Throw if action not supported
   */
  static checkActionIsValid<T extends SupportedResource>(resource: T, action: SupportedActions<T>) {
    const supportedActions = SUPPORTED_ACTIONS_BY_RESOURCE[resource]
    if (supportedActions === undefined) {
      throw new Error(`${resource} resource not supported`)
    }

    if (action === '*') {
      return
    }

    const segments = action.split(':')
    let _action: object | undefined = undefined
    segments.forEach(segment => {
      _action = (_action ?? supportedActions)[segment]

      if (_action === undefined) {
        throw new Error(
          `${action} action not supported for the resource: ${resource}. See ${JSON.stringify(supportedActions)}`
        )
      }
    })
  }
}
