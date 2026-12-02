import BackupRepositoryForgetButton from '@/modules/backup-repository/components/actions/forget/BackupRepositoryForgetButton.vue'
import { createBr } from '@/test/create-br.ts'
import { t } from '@/test/i18n.ts'
import { itRunsJobFromButton } from '@/test/job-button.ts'
import { backupRepositoryForgetMock } from '@/test/mock-backup-repository-forget.ts'

itRunsJobFromButton(BackupRepositoryForgetButton, {
  targetProp: 'br',
  createTarget: createBr,
  // The composable calls the REST API and opens SSE subscriptions
  job: backupRepositoryForgetMock,
  offer: { label: t('action:forget'), icon: 'action:forget', accent: 'danger' },
})
