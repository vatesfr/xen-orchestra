import type { V2vResolvedTarget, V2vTargetOption, V2vVmMapping } from '@/modules/v2v/types/v2v-mapping.type.ts'
import type { V2vDestinationDefaults, V2vMigrationListVm } from '@/modules/v2v/types/v2v-migration-list.type.ts'
import { findOfferedId, type V2vPoolDestinationChoices } from '@/modules/v2v/utils/v2v-destination.util.ts'
import type { V2V_PLATFORM, XoV2vVm } from '@vates/types'
import { isEmpty, isEqual, omit, pick } from 'lodash-es'

// Defaults of the per-VM options: the migration list has no list-level option for them
export const V2V_DEFAULT_KEEP_MAC = true

// Without a connected source, there is no platform to name
export function getV2vDefaultTags(platform: V2V_PLATFORM | undefined): string[] {
  return platform === undefined ? [] : [`migrated-from:${platform}`]
}

export function resolveV2vTarget<TId>(
  override: TId | undefined,
  defaultValue: TId,
  offered: { id: TId }[]
): V2vResolvedTarget<TId> {
  const value = override ?? defaultValue

  return {
    value,
    origin: override === undefined ? 'default' : 'overridden',
    isOffered: findOfferedId(offered, value) !== undefined,
  }
}

export function getV2vVmMapping(
  vm: Pick<XoV2vVm, 'disks' | 'nics'>,
  listVm: Pick<V2vMigrationListVm, 'disks' | 'nics' | 'template'>,
  defaults: V2vDestinationDefaults,
  offers: V2vPoolDestinationChoices
): V2vVmMapping {
  const disks = vm.disks.map(disk => ({
    disk,
    sr: resolveV2vTarget(listVm.disks?.[disk.key], defaults.sr, offers.srs),
  }))

  const nics = vm.nics.map(nic => ({
    nic,
    network: resolveV2vTarget(listVm.nics?.[nic.key], defaults.network, offers.networks),
  }))

  const template = resolveV2vTarget(listVm.template, defaults.template, offers.templates)

  const targets = [...disks.map(({ sr }) => sr), ...nics.map(({ network }) => network), template]

  return { disks, nics, template, state: targets.every(target => target.isOffered) ? 'complete' : 'incomplete' }
}

// The default value is stored as no override, so that it reads as the default. `undefined` resets it
export function getV2vOverride<TValue>(value: TValue | undefined, defaultValue: TValue): TValue | undefined {
  return isEqual(value, defaultValue) ? undefined : value
}

export function setV2vOverride<TKey extends string, TValue>(
  overrides: Partial<Record<TKey, TValue>> | undefined,
  key: TKey,
  value: TValue | undefined,
  defaultValue: TValue
): Record<TKey, TValue> | undefined {
  const otherOverrides = omit(overrides, key) as Record<TKey, TValue>

  const override = getV2vOverride(value, defaultValue)

  return getStoredOverrides(override === undefined ? otherOverrides : { ...otherOverrides, [key]: override })
}

// Empty overrides are not stored, so that the VM reads as on its defaults
function getStoredOverrides<TOverrides extends object>(overrides: TOverrides): TOverrides | undefined {
  return isEmpty(overrides) ? undefined : overrides
}

function pickV2vOverrides<TKey extends string, TValue>(
  overrides: Record<TKey, TValue> | undefined,
  keys: TKey[]
): Record<TKey, TValue> | undefined {
  return getStoredOverrides(pick(overrides, keys) as Record<TKey, TValue>)
}

// The list keeps the override of a disk or a NIC the source VM lost since it was set: no mapping reads it, and the
// import refuses it
export function withoutV2vUnknownDeviceOverrides(
  listVm: V2vMigrationListVm,
  vm: Pick<XoV2vVm, 'disks' | 'nics'>
): V2vMigrationListVm {
  return {
    ...listVm,
    disks: pickV2vOverrides(
      listVm.disks,
      vm.disks.map(disk => disk.key)
    ),
    nics: pickV2vOverrides(
      listVm.nics,
      vm.nics.map(nic => nic.key)
    ),
  }
}

type V2vTargetNameGetter<TId extends string> = (id: TId) => string | undefined

// A target gone from its collection or from the pool offers, or still loading, is named by its id rather than not at all
export function getV2vTargetName<TId extends string>(id: TId, getName: V2vTargetNameGetter<TId>): string
export function getV2vTargetName<TId extends string>(
  id: TId | undefined,
  getName: V2vTargetNameGetter<TId>
): string | undefined
export function getV2vTargetName<TId extends string>(
  id: TId | undefined,
  getName: V2vTargetNameGetter<TId>
): string | undefined {
  return id === undefined ? undefined : (getName(id) ?? id)
}

export function getV2vTargetOptionLabel<TId extends string>(options: V2vTargetOption<TId>[], id: TId): string {
  return getV2vTargetName(id, () => options.find(option => option.id === id)?.label)
}
