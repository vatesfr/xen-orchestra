import type { FrontXoVm } from '@/modules/vm/remote-resources/use-xo-vm-collection.ts'
import { createVm } from '@/test/create-vm.ts'

// A VM a backup job backs up, with a tag a smart mode selection can match
export const BACKUP_JOB_WEB_VM = createVm({ id: 'vm-web' as FrontXoVm['id'], name_label: 'Web server', tags: ['prod'] })
