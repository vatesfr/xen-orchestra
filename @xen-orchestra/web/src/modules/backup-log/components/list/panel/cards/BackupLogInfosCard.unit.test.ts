import type { useXoBackupJobCollection } from '@/modules/backup-job/remote-resources/use-xo-backup-job-collection.ts'
import BackupLogInfosCard from '@/modules/backup-log/components/list/panel/cards/BackupLogInfosCard.vue'
import type { FrontXoBackupLog } from '@/modules/backup-log/remote-resources/use-xo-backup-log-collection.ts'
import type { FrontXoSr } from '@/modules/storage-repository/remote-resources/use-xo-sr-collection.ts'
import type { FrontXoTask } from '@/modules/task/remote-resources/use-xo-task-collection.ts'
import { createBackupLog, createBackupLogSrTask, createBackupLogVmTask } from '@/test/create-backup-log.ts'
import { createSr } from '@/test/create-sr.ts'
import { createTask } from '@/test/create-task.ts'
import { findPanelCardTitle } from '@/test/find-card-title.ts'
import {
  findCardCopiedValues,
  findCardLabelledValues,
  findCardRowLabels,
  findCardRows,
  getCardRow,
  getCardRowLink,
  hasCardRowCopy,
} from '@/test/find-rendered-values.ts'
import { createGlobalTestConfig } from '@/test/global-test-config.ts'
import { t } from '@/test/i18n.ts'
import { xoCollectionsMock, mockXoCollections } from '@/test/mock-xo-collections.ts'
import { taskCollectionMock, mockXoTaskCollection } from '@/test/mock-xo-task-collection.ts'
import { mockModule } from '@/test/spy-on-module.ts'
import UiLink from '@core/components/ui/link/UiLink.vue'
import UiPanelCardTitle from '@core/components/ui/panel-card-title/UiPanelCardTitle.vue'
import { formatDateTime } from '@core/utils/time.util.ts'
import { mount } from '@vue/test-utils'
import { computed } from 'vue'

const useGetBackupJobById = vi.fn()

mockModule(import('@/modules/backup-job/remote-resources/use-xo-backup-job-collection.ts'), () => ({
  useXoBackupJobCollection: (() => ({ useGetBackupJobById })) as unknown as typeof useXoBackupJobCollection,
}))

mockXoTaskCollection()

mockXoCollections('host', 'pbd', 'sr')

beforeEach(() => {
  useGetBackupJobById.mockReset()
  taskCollectionMock.reset()
  xoCollectionsMock.reset()

  mockBackupJob({ id: 'backup-job-42', name: 'QA delta' })
})

function mockBackupJob(backupJob: { id?: string; name?: string; type?: string } | undefined) {
  useGetBackupJobById.mockReturnValue(computed(() => backupJob))
}

function mountCard(backupLog: FrontXoBackupLog = createBackupLog()) {
  return mount(BackupLogInfosCard, {
    props: { backupLog },
    global: createGlobalTestConfig(),
  })
}

describe('title', () => {
  it('names the log after its start date and shows its id', () => {
    const backupLog = createBackupLog({ id: 'backup-log-42' as FrontXoBackupLog['id'] })

    const title = findPanelCardTitle(mountCard(backupLog))

    expect(title).toContain(t('log-name', { date: formatDateTime(backupLog.start) }))
    expect(title).toContain('backup-log-42')
  })

  it('links to the detail page of the log', () => {
    const wrapper = mountCard(createBackupLog({ id: 'backup-log-42' as FrontXoBackupLog['id'] }))

    expect(wrapper.findComponent(UiPanelCardTitle).findComponent(UiLink).attributes('href')).toBe(
      '/admin/backup-log/backup-log-42/general'
    )
  })

  it('shows the backup log icon', () => {
    const wrapper = mountCard()

    expect(wrapper.findComponent(UiPanelCardTitle).props('icon')).toBe('object:backup-run')
  })
})

it('lists every row of the card, in order', () => {
  const wrapper = mountCard()

  expect(findCardRowLabels(wrapper)).toEqual([
    t('start-date'),
    t('end-date'),
    t('duration'),
    t('status'),
    t('job'),
    t('sr'),
    t('task'),
  ])
})

it('shows the information of the log and offers to copy them', () => {
  xoCollectionsMock.srs.value = [createSr({ id: 'sr-1' as FrontXoSr['id'], name_label: 'Alpha-Backup-SR' })]
  const backupLog = createBackupLog({
    id: 'backup-log-1' as FrontXoBackupLog['id'],
    start: 1_700_000_000_000,
    end: 1_700_000_014_000,
    status: 'success',
    tasks: [createBackupLogVmTask('vm-1', [createBackupLogSrTask('sr-1')])],
  })
  taskCollectionMock.tasks.value = [
    createTask({ id: 'task-1' as FrontXoTask['id'], properties: { name: 'Backup run', runJobId: 'backup-log-1' } }),
  ]

  const wrapper = mountCard(backupLog)
  const startDate = formatDateTime(backupLog.start)
  const endDate = formatDateTime(backupLog.end!)

  expect(findCardLabelledValues(wrapper)).toEqual({
    [t('start-date')]: startDate,
    [t('end-date')]: endDate,
    [t('duration')]: '00:00:14',
    [t('status')]: t('success'),
    [t('job')]: 'QA delta',
    [t('sr')]: 'Alpha-Backup-SR',
    [t('task')]: 'Backup run',
  })
  expect(findCardCopiedValues(wrapper)).toEqual([
    startDate,
    endDate,
    '00:00:14',
    'QA delta',
    'Alpha-Backup-SR',
    'Backup run',
  ])
})

describe('SR', () => {
  it('shows one row per SR, labelled on the first one only, and the id of an SR not found', () => {
    xoCollectionsMock.srs.value = [createSr({ id: 'sr-1' as FrontXoSr['id'], name_label: 'Alpha-Backup-SR' })]

    const wrapper = mountCard(
      createBackupLog({
        tasks: [createBackupLogVmTask('vm-1', [createBackupLogSrTask('sr-1'), createBackupLogSrTask('sr-2')])],
      })
    )

    const srRows = findCardRows(wrapper).slice(5, 7)

    expect(srRows).toEqual([
      [t('sr'), 'Alpha-Backup-SR'],
      ['', 'sr-2'],
    ])
    expect(findCardCopiedValues(wrapper)).toEqual(expect.arrayContaining(['Alpha-Backup-SR', 'sr-2']))
  })

  it('links an SR to its page', () => {
    xoCollectionsMock.srs.value = [createSr({ id: 'sr-1' as FrontXoSr['id'] })]

    const wrapper = mountCard(
      createBackupLog({ tasks: [createBackupLogVmTask('vm-1', [createBackupLogSrTask('sr-1')])] })
    )

    expect(getCardRowLink(wrapper, t('sr')).attributes('href')).toBe('/sr/sr-1/general')
  })

  it('leaves the SR empty and not copyable for a log without SR', () => {
    const wrapper = mountCard(createBackupLog({ tasks: [] }))

    expect(findCardLabelledValues(wrapper)).toMatchObject({ [t('sr')]: '' })
    expect(hasCardRowCopy(wrapper, t('sr'))).toBe(false)
  })
})

describe('job', () => {
  it('links the job to its detail page', () => {
    const jobLink = getCardRowLink(mountCard(), t('job'))

    expect(jobLink.attributes('href')).toBe('/admin/backup-job/backup-job-42/logs')
    expect(jobLink.props('icon')).toBe('object:backup-job')
  })

  it('shows no link and no copy for a job that does not exist', () => {
    mockBackupJob(undefined)

    const wrapper = mountCard()

    expect(findCardLabelledValues(wrapper)).toMatchObject({ [t('job')]: '' })
    expect(getCardRow(wrapper, t('job')).findComponent(UiLink).exists()).toBe(false)
    expect(hasCardRowCopy(wrapper, t('job'))).toBe(false)
  })

  it('shows a job without name as untitled', () => {
    mockBackupJob({ id: 'backup-job-42', name: undefined })

    expect(findCardLabelledValues(mountCard())).toMatchObject({ [t('job')]: t('untitled') })
  })
})

describe('task', () => {
  it('links the task started by the run of the log', () => {
    taskCollectionMock.tasks.value = [
      createTask({ id: 'task-other' as FrontXoTask['id'], properties: { name: 'Other', runJobId: 'other-log' } }),
      createTask({ id: 'task-1' as FrontXoTask['id'], properties: { name: 'Backup run', runJobId: 'backup-log-1' } }),
    ]

    const taskLink = getCardRowLink(
      mountCard(createBackupLog({ id: 'backup-log-1' as FrontXoBackupLog['id'] })),
      t('task')
    )

    expect(taskLink.text()).toBe('Backup run')
    expect(taskLink.attributes('href')).toBe('/tasks?id=task-1')
  })

  it('names a task without name by its id', () => {
    taskCollectionMock.tasks.value = [
      createTask({ id: 'task-1' as FrontXoTask['id'], properties: { runJobId: 'backup-log-1' } }),
    ]

    const wrapper = mountCard(createBackupLog({ id: 'backup-log-1' as FrontXoBackupLog['id'] }))

    expect(findCardLabelledValues(wrapper)).toMatchObject({ [t('task')]: 'task-1' })
  })

  it('leaves the task empty and not copyable without task for the run', () => {
    const wrapper = mountCard()

    expect(findCardLabelledValues(wrapper)).toMatchObject({ [t('task')]: '' })
    expect(hasCardRowCopy(wrapper, t('task'))).toBe(false)
  })
})

it('leaves the end date and the duration empty and not copyable for a log that has not ended', () => {
  const wrapper = mountCard(createBackupLog({ end: undefined }))

  expect(findCardLabelledValues(wrapper)).toMatchObject({ [t('end-date')]: '', [t('duration')]: '' })
  expect(hasCardRowCopy(wrapper, t('end-date'))).toBe(false)
  expect(hasCardRowCopy(wrapper, t('duration'))).toBe(false)
})
