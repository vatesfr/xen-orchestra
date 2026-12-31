import type { BackupJobScopeType } from '@/modules/backup-job/types/backup-job-form.type.ts'
import {
  ALL_EXPRESSION,
  formatContextExpressionQuery,
} from '@/modules/backup-job/utils/backup-job-expression-context.util.ts'
import { extractIdsFromSimplePattern } from '@xen-orchestra/backups/extractIdsFromSimplePattern.mjs'

export type BackupJobScope<TId extends string> = {
  scopeType: BackupJobScopeType
  ids: TId[]
  filter: string
}

export function toBackupJobScope<TId extends string>(pattern: unknown, expressionKey: string): BackupJobScope<TId> {
  if (typeof pattern === 'string') {
    return pattern === ALL_EXPRESSION
      ? { scopeType: 'all', ids: [], filter: '' }
      : { scopeType: 'smart', ids: [], filter: formatContextExpressionQuery(expressionKey, pattern) }
  }

  if (typeof pattern === 'object' && pattern !== null && 'id' in pattern) {
    return { scopeType: 'manual', ids: extractIdsFromSimplePattern<TId>(pattern as { id: TId }), filter: '' }
  }

  return { scopeType: 'all', ids: [], filter: '' }
}

export function hasBackupJobTarget(pattern: unknown): boolean {
  if (pattern === undefined) {
    return false
  }

  const { scopeType, ids } = toBackupJobScope(pattern, '')

  return scopeType !== 'manual' || ids.length > 0
}
