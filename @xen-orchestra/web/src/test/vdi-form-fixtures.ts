import type { VdiCreateOrImportPayload } from '@/modules/vdi/form/use-vdi-create-or-import-form.ts'
import type { VdiSharedPayload } from '@/modules/vdi/form/use-vdi-form-base.ts'
import type { NewVdiPayload } from '@/modules/vdi/jobs/xo-vdi-create.job.ts'
import type { ImportVdiPayload } from '@/modules/vdi/jobs/xo-vdi-import.job.ts'
import { ONE_GB, VDI_SOURCE } from '@/shared/constants.ts'
import { createSr } from '@/test/create-sr.ts'
import { createVm } from '@/test/create-vm.ts'
import { createFile } from '@core-test/create-file.ts'
import { DOMAIN_TYPE } from '@vates/types'

export const VDI_FORM_VM = createVm()

// The same VM, booting in PV mode: only its VDIs can be bootable
export const VDI_FORM_PV_VM = createVm({ virtualizationMode: DOMAIN_TYPE.PV })

// The only SR of the pool of the VM
export const VDI_FORM_SR = createSr({ $pool: VDI_FORM_VM.$pool })

export const VDI_FORM_FILE = createFile('my-disk.raw')

// A file picked before the one above, which replaces it
export const VDI_FORM_REPLACED_FILE = createFile('first.raw')

// What every source of a new VDI puts in its payload, for a VDI named "VDI" on that SR
export const VDI_SHARED_PAYLOAD: VdiSharedPayload = {
  srId: VDI_FORM_SR.id,
  name_label: 'VDI',
  vm: VDI_FORM_VM.id,
}

// An empty read-write VDI of 10 GiB
export const EMPTY_VDI_PAYLOAD: NewVdiPayload = {
  ...VDI_SHARED_PAYLOAD,
  virtual_size: 10 * ONE_GB,
}

export const EMPTY_VDI_RESULT: VdiCreateOrImportPayload = { source: VDI_SOURCE.EMPTY, payload: EMPTY_VDI_PAYLOAD }

export const IMPORT_VDI_PAYLOAD: ImportVdiPayload = { ...VDI_SHARED_PAYLOAD, file: VDI_FORM_FILE }

export const IMPORT_VDI_RESULT: VdiCreateOrImportPayload = { source: VDI_SOURCE.FILE, payload: IMPORT_VDI_PAYLOAD }
