import NewVmInstallSettingsSection from '@/modules/vm/components/new/NewVmInstallSettingsSection.vue'
import { createPrivilege } from '@/test/create-privilege.ts'
import { findRestrictedOptionLabels } from '@/test/find-restricted-option-labels.ts'
import { findTooltipContent } from '@/test/find-tooltip-content.ts'
import { t } from '@/test/i18n.ts'
import { currentUserMock } from '@/test/mock-xo-current-user.ts'
import {
  chooseNewVmTemplate,
  mockNewVmCollections,
  mountUnderNewVmForm,
  NEW_VM_DISK_TEMPLATE,
  NEW_VM_DISKLESS_TEMPLATE,
  NEW_VM_ISO,
  NEW_VM_ISO_SR_NAME,
  resetNewVmCollections,
  seedNewVmCollections,
} from '@/test/new-vm-fixtures.ts'
import UiChip from '@core/components/ui/chip/UiChip.vue'
import UiRadioButton from '@core/components/ui/radio-button/UiRadioButton.vue'
import { toDangerMessage } from '@core/utils/input-wrapper-message.util.ts'
import { getInputMessage, getInputWrapper } from '@core-test/find-input-labels.ts'
import { openSelect } from '@core-test/select.ts'
import { nextTick } from 'vue'

mockNewVmCollections()

beforeEach(() => {
  resetNewVmCollections()
})

const LONG_SSH_KEY = `ssh-rsa ${'A'.repeat(300)} user@host`

async function mountSection(template = NEW_VM_DISK_TEMPLATE) {
  seedNewVmCollections()

  const mounted = mountUnderNewVmForm(NewVmInstallSettingsSection)

  await chooseNewVmTemplate(mounted.form, template)

  return mounted
}

function findInstallSources(wrapper: Awaited<ReturnType<typeof mountSection>>['wrapper']) {
  return wrapper.findAllComponents(UiRadioButton).map(radio => radio.text())
}

it('offers the configurations of a template with a disk, then the ISO', async () => {
  const { wrapper } = await mountSection()

  expect(findInstallSources(wrapper)).toEqual([t('no-config'), t('ssh-key'), t('cloud-init-config'), t('iso-dvd')])
})

it('offers the network and the ISO for a template without disk', async () => {
  const { wrapper } = await mountSection(NEW_VM_DISKLESS_TEMPLATE)

  expect(findInstallSources(wrapper)).toEqual([t('pxe'), t('iso-dvd')])
})

async function mountSectionWithSshKeys(sshKeys: string[]) {
  const mounted = await mountSection()

  Object.assign(mounted.form.vmState, { installMode: 'ssh-key', sshKeys })
  await nextTick()

  return mounted
}

it('lists the SSH keys added to the VM', async () => {
  const { wrapper } = await mountSectionWithSshKeys(['ssh-rsa AAA', 'ssh-ed25519 BBB'])

  expect(wrapper.findAllComponents(UiChip).map(chip => chip.text())).toEqual(['ssh-rsa AAA', 'ssh-ed25519 BBB'])
})

it('shows an SSH key in full on hover, however long it is', async () => {
  const { wrapper } = await mountSectionWithSshKeys([LONG_SSH_KEY])

  expect(await findTooltipContent(wrapper.getComponent(UiChip).element)).toBe(LONG_SSH_KEY)
})

it('removes the SSH key whose chip is dismissed', async () => {
  const { wrapper, form } = await mountSectionWithSshKeys(['ssh-rsa AAA', 'ssh-ed25519 BBB'])

  wrapper.findAllComponents(UiChip)[0].vm.$emit('remove')

  expect(form.vmState.sshKeys).toEqual(['ssh-ed25519 BBB'])
})

async function openIsoSelect() {
  const { wrapper, form } = await mountSection()

  form.vmState.installMode = 'cdrom'
  await nextTick()
  await openSelect(wrapper)

  return wrapper
}

describe('ISO', () => {
  it('is required once left without choosing one', async () => {
    const { wrapper, form } = await mountSection()
    form.vmState.installMode = 'cdrom'
    await nextTick()

    await getInputWrapper(wrapper, t('new-vm:iso-file')).get('input').trigger('focusout')
    await nextTick()

    expect(getInputMessage(wrapper, t('new-vm:iso-file'))).toEqual(toDangerMessage(t('form:error:required')))
  })

  it('restricts the ISOs the user cannot boot a VM on', async () => {
    currentUserMock.logInUser()

    const wrapper = await openIsoSelect()

    expect(findRestrictedOptionLabels(wrapper)).toEqual([`[${NEW_VM_ISO_SR_NAME}] ${NEW_VM_ISO.name_label}`])
  })

  it('restricts no ISO the user can boot a VM on', async () => {
    currentUserMock.logInUser([createPrivilege({ resource: 'vdi', action: 'boot' })])

    const wrapper = await openIsoSelect()

    expect(findRestrictedOptionLabels(wrapper)).toEqual([])
  })
})
