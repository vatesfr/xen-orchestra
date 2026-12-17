import { VM_EXPRESSION_KEY } from '@/modules/backup-job/utils/backup-job-expression-context.util.ts'
import { hasBackupJobTarget, toBackupJobScope } from '@/modules/backup-job/utils/backup-job-scope.util.ts'

describe('toBackupJobScope', () => {
  it('targets every object', () => {
    expect(toBackupJobScope('*', VM_EXPRESSION_KEY)).toEqual({ scopeType: 'all', ids: [], filter: '' })
  })

  it('targets the objects matching the query, without its context', () => {
    expect(toBackupJobScope('vm:(name_label:prod)', VM_EXPRESSION_KEY)).toEqual({
      scopeType: 'smart',
      ids: [],
      filter: 'name_label:prod',
    })
  })

  it('keeps a query without context as is', () => {
    expect(toBackupJobScope('name_label:prod', VM_EXPRESSION_KEY)).toEqual({
      scopeType: 'smart',
      ids: [],
      filter: 'name_label:prod',
    })
  })

  it('targets the selected objects', () => {
    expect(toBackupJobScope({ id: { __or: ['vm-1', 'vm-2'] } }, VM_EXPRESSION_KEY)).toEqual({
      scopeType: 'manual',
      ids: ['vm-1', 'vm-2'],
      filter: '',
    })
  })

  it('targets the object of a single id', () => {
    expect(toBackupJobScope({ id: 'vm-1' }, VM_EXPRESSION_KEY)).toEqual({
      scopeType: 'manual',
      ids: ['vm-1'],
      filter: '',
    })
  })

  it('targets every object without pattern', () => {
    expect(toBackupJobScope(undefined, VM_EXPRESSION_KEY)).toEqual({ scopeType: 'all', ids: [], filter: '' })
  })
})

describe('hasBackupJobTarget', () => {
  it('has no target without pattern', () => {
    expect(hasBackupJobTarget(undefined)).toBe(false)
  })

  it('has no target with an empty selection', () => {
    expect(hasBackupJobTarget({ id: { __or: [] } })).toBe(false)
  })

  it('has a target with selected objects', () => {
    expect(hasBackupJobTarget({ id: { __or: ['sr-1'] } })).toBe(true)
  })

  it('has a target with every object', () => {
    expect(hasBackupJobTarget('*')).toBe(true)
  })

  it('has a target with a query', () => {
    expect(hasBackupJobTarget('sr:(name_label:nfs)')).toBe(true)
  })
})
