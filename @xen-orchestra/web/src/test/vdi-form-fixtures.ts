import type { FrontXoSr } from '@/modules/storage-repository/remote-resources/use-xo-sr-collection.ts'
import type { NewVbdPayload } from '@/modules/vbd/jobs/xo-vbd-create.job.ts'
import type { VdiCreateOrImportPayload } from '@/modules/vdi/form/use-vdi-create-or-import-form.ts'
import type { NewVdiPayload, VdiBasePayload } from '@/modules/vdi/jobs/xo-vdi-create.job.ts'
import type { ImportVdiFromUrlPayload } from '@/modules/vdi/jobs/xo-vdi-import-from-url.job.ts'
import type { ImportVdiPayload } from '@/modules/vdi/jobs/xo-vdi-import.job.ts'
import type { VdiTarget } from '@/modules/vdi/utils/vdi-target.util.ts'
import { ONE_GB, VDI_SOURCE } from '@/shared/constants.ts'
import { createPrivilege } from '@/test/create-privilege.ts'
import { createSr, ISO_SR_FIELDS } from '@/test/create-sr.ts'
import { createVdi } from '@/test/create-vdi.ts'
import { createVm } from '@/test/create-vm.ts'
import { t } from '@/test/i18n.ts'
import {
  SERVER_ERROR_RESPONSE,
  type StubbedResponse,
  stubFetchResponses,
  stubFetchServerError,
} from '@/test/stub-fetch-response.ts'
import { createFile } from '@core-test/create-file.ts'
import { DOMAIN_TYPE, VBD_MODE } from '@vates/types'

export const VDI_FORM_VM = createVm()

// A copy of that VM (same id and pool), booting in PV mode: only its VDIs can be bootable
export const VDI_FORM_PV_VM = createVm({ virtualizationMode: DOMAIN_TYPE.PV })

// The only SR of the pool of the VM
export const VDI_FORM_SR = createSr({ $pool: VDI_FORM_VM.$pool })

// That SR as what the new VDI is for: the VDI is then attached to no VM
export const VDI_FORM_SR_TARGET: VdiTarget = { sr: VDI_FORM_SR }

// An SR a test adds to that pool, to pick instead of the SR target
export const VDI_FORM_OTHER_SR = createSr({
  id: 'sr-other' as FrontXoSr['id'],
  name_label: 'Other SR',
  $pool: VDI_FORM_VM.$pool,
})

// What allows a non-admin to create an empty VDI on that SR
export function createEmptyVdiPrivilege(sr: FrontXoSr = VDI_FORM_SR) {
  return createPrivilege({ resource: 'vdi', action: 'create', selector: `srId:${sr.id}` })
}

// What allows a non-admin to import a file as a VDI of that SR
export function createVdiUploadPrivilege(sr: FrontXoSr = VDI_FORM_SR) {
  return createPrivilege({ resource: 'sr', action: 'import:vdi:upload', selector: `id:${sr.id}` })
}

// What allows a non-admin to attach a VDI to the VM
export const VDI_ATTACH_PRIVILEGE = createPrivilege({
  resource: 'vbd',
  action: 'create',
  selector: `VM:${VDI_FORM_VM.id}`,
})

// An ISO SR of that pool as what the new VDI is for: only an ISO can be imported there
export const VDI_FORM_ISO_SR = createSr({
  id: 'sr-iso' as FrontXoSr['id'],
  name_label: 'ISO SR',
  $pool: VDI_FORM_VM.$pool,
  ...ISO_SR_FIELDS,
})

export const VDI_FORM_ISO_SR_TARGET: VdiTarget = { sr: VDI_FORM_ISO_SR }

// What allows a non-admin to import a URL as a VDI of that ISO SR
export function createVdiUrlImportPrivilege(sr: FrontXoSr = VDI_FORM_ISO_SR) {
  return createPrivilege({ resource: 'sr', action: 'import:vdi:url', selector: `id:${sr.id}` })
}

// An ISO SR a test adds to that pool, to pick instead of the ISO SR target
export const VDI_FORM_OTHER_ISO_SR = createSr({
  ...VDI_FORM_ISO_SR,
  id: 'sr-other-iso' as FrontXoSr['id'],
  name_label: 'Other ISO SR',
})

export const VDI_FORM_FILE = createFile('my-disk.raw')

// A file picked before the one above, which replaces it
export const VDI_FORM_REPLACED_FILE = createFile('first.raw')

// What every source of a new VDI puts in its payload, for a VDI named "VDI" on that SR
export const VDI_SHARED_PAYLOAD: VdiBasePayload = {
  srId: VDI_FORM_SR.id,
  name_label: 'VDI',
  vm: VDI_FORM_VM.id,
}

// The cases where a job creating or importing a VDI cannot run, for what every source puts in its payload
export function getVdiBaseCannotRunCases<TJob>({
  mountWithoutPayload,
  mountWith,
}: {
  mountWithoutPayload: () => TJob
  // Mounts the job on its complete payload, changed by `overrides`
  mountWith: (overrides: Partial<Pick<VdiBasePayload, 'srId' | 'name_label'>>) => TJob
}) {
  return [
    { name: 'reports a missing payload', mountJob: mountWithoutPayload, errorMessage: t('job:arg:missing-payload') },
    {
      name: 'reports a missing SR',
      mountJob: () => mountWith({ srId: '' as FrontXoSr['id'] }),
      errorMessage: t('job:arg:sr-id-required'),
    },
    {
      name: 'reports a missing name',
      mountJob: () => mountWith({ name_label: '' }),
      errorMessage: t('job:arg:name-required'),
    },
  ]
}

// An empty read-write VDI of 10 GiB
export const EMPTY_VDI_PAYLOAD: NewVdiPayload = {
  ...VDI_SHARED_PAYLOAD,
  virtual_size: 10 * ONE_GB,
}

// The same VDI, attached to no VM
export const DETACHED_EMPTY_VDI_PAYLOAD: NewVdiPayload = { ...EMPTY_VDI_PAYLOAD, vm: undefined }

export const EMPTY_VDI_RESULT: VdiCreateOrImportPayload = { source: VDI_SOURCE.EMPTY, payload: EMPTY_VDI_PAYLOAD }

export const IMPORT_VDI_PAYLOAD: ImportVdiPayload = { ...VDI_SHARED_PAYLOAD, file: VDI_FORM_FILE, format: 'raw' }

// The same import, attached to no VM
export const DETACHED_IMPORT_VDI_PAYLOAD: ImportVdiPayload = { ...IMPORT_VDI_PAYLOAD, vm: undefined }

// The import of an ISO from a URL into the ISO SR, as a VDI named "VDI"
export const IMPORT_VDI_FROM_URL_PAYLOAD: ImportVdiFromUrlPayload = {
  srId: VDI_FORM_ISO_SR.id,
  name_label: VDI_SHARED_PAYLOAD.name_label,
  url: 'https://example.com/isos/debian-13.iso',
}

export const IMPORT_VDI_FROM_URL_RESULT: VdiCreateOrImportPayload = {
  source: VDI_SOURCE.URL,
  payload: IMPORT_VDI_FROM_URL_PAYLOAD,
}

// The id of the VDI to attach: the one the server gives a created or imported VDI, or an existing one
export const VDI_FORM_VDI_ID = createVdi().id

// The server answer to the creation or the import of that VDI
const VDI_CREATED_RESPONSE: StubbedResponse = [201, { id: VDI_FORM_VDI_ID }]

// Makes the stubbed `fetch` answer every request with that answer
export function stubVdiCreated() {
  return stubFetchResponses(VDI_CREATED_RESPONSE)
}

// Makes the stubbed `fetch` fail the creation of the VDI, or else its attachment to the VM once created
export function stubVdiJobFailure(failingRequest: 'creation' | 'attachment') {
  return failingRequest === 'creation'
    ? stubFetchServerError()
    : stubFetchResponses(VDI_CREATED_RESPONSE, SERVER_ERROR_RESPONSE)
}

// The VBD attaching that VDI to the VM, as posted to `vbds`
export function getVdiAttachBody(mode: VBD_MODE, bootable?: boolean): NewVbdPayload {
  return { VM: VDI_FORM_VM.id, VDI: VDI_FORM_VDI_ID, mode, bootable }
}

export const IMPORT_VDI_RESULT: VdiCreateOrImportPayload = { source: VDI_SOURCE.FILE, payload: IMPORT_VDI_PAYLOAD }
