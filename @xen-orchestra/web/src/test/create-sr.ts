import type { FrontXoSr } from '@/modules/storage-repository/remote-resources/use-xo-sr-collection.ts'

// What makes an SR an ISO library, which the server downloads ISOs into
export const ISO_SR_FIELDS: Partial<FrontXoSr> = { SR_type: 'iso', content_type: 'iso' }

/**
 * Builds a fully-populated `FrontXoSr` for use in tests. Pass `overrides` to
 * tweak only the fields relevant to the case under test.
 */
export function createSr(overrides: Partial<FrontXoSr> = {}): FrontXoSr {
  return {
    id: 'sr-123' as FrontXoSr['id'],
    name_label: 'Test SR',
    name_description: 'A test storage repository',
    $pool: 'pool-789' as FrontXoSr['$pool'],
    $container: 'host-456' as FrontXoSr['$container'],
    content_type: 'user',
    is_tools_sr: false,
    physical_usage: 1073741824,
    usage: 1073741824,
    size: 10737418240,
    SR_type: 'lvm',
    VDIs: [],
    type: 'SR',
    shared: false,
    sm_config: {},
    other_config: {},
    tags: [],
    allocationStrategy: 'thin',
    $PBDs: [],
    ...overrides,
  }
}
