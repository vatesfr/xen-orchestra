import { getTaskObjectId, getUnknownTaskObjectIcon } from '@/modules/task/utils/xo-task-object.util.ts'
import { objectIcon } from '@core/icons'

describe('getTaskObjectId', () => {
  it('returns the objectId of a REST API task', () => {
    expect(getTaskObjectId({ objectId: 'object-1' })).toBe('object-1')
  })

  it.each(['VM', 'SR'])('returns the id of a backup task targeting a %s', type => {
    expect(getTaskObjectId({ type, id: 'object-1' })).toBe('object-1')
  })

  it('ignores the id of a backup task targeting neither a VM nor an SR', () => {
    expect(getTaskObjectId({ type: 'remote', id: 'remote-1' })).toBeUndefined()
  })

  it('returns params.id for an API call', () => {
    expect(getTaskObjectId({ method: 'vm.start', params: { id: 'object-1' } })).toBe('object-1')
  })

  it('returns the param named after the namespace of the API method', () => {
    expect(getTaskObjectId({ method: 'pool.rollingUpdate', params: { pool: 'pool-1' } })).toBe('pool-1')
  })

  it('prefers objectId over params.id', () => {
    expect(getTaskObjectId({ objectId: 'object-1', params: { id: 'object-2' } })).toBe('object-1')
  })

  it('returns undefined for a task without an object', () => {
    expect(getTaskObjectId({ name: 'XO user authentication' })).toBeUndefined()
  })
})

describe('getUnknownTaskObjectIcon', () => {
  it.each([
    ['VM', objectIcon('vm', 'unknown')],
    ['host', objectIcon('host', 'unknown')],
    ['pool', objectIcon('pool', 'unknown')],
    ['SR', objectIcon('sr', 'unknown')],
    ['server', objectIcon('pool', 'unknown')],
  ] as const)('returns the unknown icon of a %s', (objectType, icon) => {
    expect(getUnknownTaskObjectIcon({ objectType })).toBe(icon)
  })

  it.each([
    ['VM', objectIcon('vm', 'unknown')],
    ['SR', objectIcon('sr', 'unknown')],
  ])('returns the unknown icon of the %s of a backup task', (type, icon) => {
    expect(getUnknownTaskObjectIcon({ type })).toBe(icon)
  })

  it('returns undefined for a type it does not resolve', () => {
    expect(getUnknownTaskObjectIcon({ objectType: 'network' })).toBeUndefined()
  })

  it('returns undefined for the type of a task that is not a backup task', () => {
    expect(getUnknownTaskObjectIcon({ type: 'xo:rest-api:action' })).toBeUndefined()
  })

  it('returns undefined for a task without an object type', () => {
    expect(getUnknownTaskObjectIcon({ name: 'XO user authentication' })).toBeUndefined()
  })
})
