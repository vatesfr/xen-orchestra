import type { useVdfPublishedPolicy } from '@/modules/vdf/remote-resources/use-vdf-published-policy.ts'
import type { VdfFirewallAction } from '@/modules/vdf/utils/vdf-rights.util.ts'
import VmTagsEditor from '@/modules/vm/components/tags/VmTagsEditor.vue'
import { useVmReservedTags } from '@/modules/vm/composables/use-vm-reserved-tags.composable.ts'
import type { FrontXoVm } from '@/modules/vm/remote-resources/use-xo-vm-collection.ts'
import { ApiError } from '@/shared/error/api.error.ts'
import { fetchDelete, fetchPut } from '@/shared/utils/fetch.util.ts'
import { createVm } from '@/test/create-vm.ts'
import { findTags } from '@/test/find-rendered-values.ts'
import { createGlobalTestConfig } from '@/test/global-test-config.ts'
import { t } from '@/test/i18n.ts'
import { mockOverlay, overlayMock } from '@/test/mock-overlay.ts'
import { currentUserMock } from '@/test/mock-xo-current-user.ts'
import { vmCollectionMock, mockXoVmCollection } from '@/test/mock-xo-vm-collection.ts'
import { mountComposable } from '@/test/mount-composable.ts'
import { silenceConsoleError } from '@/test/silence-console-error.ts'
import { mockedExport, mockModule } from '@/test/spy-on-module.ts'
import VtsTag from '@core/components/tag/VtsTag.vue'
import VtsTagSelect, { type TagSelectChanges } from '@core/components/tag-select/VtsTagSelect.vue'
import UiTagsList from '@core/components/ui/tag/UiTagsList.vue'
import { RemoteResourceFetchError } from '@core/packages/remote-resource/remote-resource-fetch.error.ts'
import { flushPromises, mount, type VueWrapper } from '@vue/test-utils'
import { computed } from 'vue'

const put = mockedExport(fetchPut)
const remove = mockedExport(fetchDelete)

mockXoVmCollection()
mockOverlay()

// The firewall (vdf plugin): `policy` is the pool's policy answer, whose `rights` say what the current user may do with
// the pool's firewall; `error`, why it failed (403: the user may not read it)
type FirewallRights = Partial<Record<VdfFirewallAction, boolean>>

const vdf = {
  enabled: false,
  policy: undefined as { rights?: FirewallRights; canEdit?: boolean } | undefined,
  error: undefined as Error | undefined,
}

mockModule(import('@/modules/vdf/composables/vdf-availability.composable.ts'), () => ({
  useVdfAvailability: () => ({
    isVdfEnabled: computed(() => vdf.enabled),
    isVdfAvailabilityReady: computed(() => true),
    hasVdfAgent: () => vdf.enabled,
  }),
}))

mockModule(import('@/modules/vdf/remote-resources/use-vdf-published-policy.ts'), () => ({
  useVdfPublishedPolicy: (() => ({
    publishedPolicy: computed(() => vdf.policy),
    publishedPolicyError: computed(() => vdf.error),
  })) as unknown as typeof useVdfPublishedPolicy,
}))

// what each kind of user may do with the pool's firewall, as the policy answer says
const ALL_RIGHTS: FirewallRights = {
  read: true,
  publish: true,
  membership: true,
  'quarantine:add': true,
  'quarantine:remove': true,
}

const OPERATOR_RIGHTS: FirewallRights = {
  read: true,
  publish: false,
  membership: false,
  'quarantine:add': true,
  'quarantine:remove': true,
}

function setRights(rights: FirewallRights | 'forbidden') {
  vdf.enabled = true

  if (rights === 'forbidden') {
    vdf.policy = undefined
    vdf.error = new RemoteResourceFetchError({ status: 403, statusText: 'Forbidden' })
  } else {
    vdf.policy = { rights, canEdit: rights.publish }
    vdf.error = undefined
  }
}

beforeEach(() => {
  vmCollectionMock.reset()
  overlayMock.reset()
  vdf.enabled = false
  vdf.policy = undefined
  vdf.error = undefined
  put.mockResolvedValue(undefined)
  remove.mockResolvedValue(undefined)
})

const vm = createVm({ id: 'vm-42' as FrontXoVm['id'], tags: ['web', 'production'] })

function mountTagsEditor({
  editedVm = vm,
  otherVmsTags = [['production', 'db']],
  iconOnly = false,
}: { editedVm?: FrontXoVm; otherVmsTags?: string[][]; iconOnly?: boolean } = {}) {
  vmCollectionMock.vms.value = [editedVm, ...otherVmsTags.map(tags => createVm({ tags }))]

  return mount(VmTagsEditor, {
    props: { vm: editedVm, iconOnly },
    global: createGlobalTestConfig(),
  })
}

function findVmTags(wrapper: VueWrapper) {
  return wrapper.getComponent(UiTagsList).findAllComponents(VtsTag)
}

function findTagSelect(wrapper: VueWrapper) {
  return wrapper.getComponent(VtsTagSelect)
}

async function saveTags(wrapper: VueWrapper, changes: TagSelectChanges) {
  findTagSelect(wrapper).vm.$emit('save', changes)
  await flushPromises()
}

describe('tags of the VM', () => {
  it('lists the tags of the VM in alphabetical order', () => {
    const wrapper = mountTagsEditor()

    expect(findTags(wrapper)).toEqual(['production', 'web'])
  })

  it('displays the tags of the VM with the brand accent', () => {
    const wrapper = mountTagsEditor()

    expect(findVmTags(wrapper).map(tag => tag.props('accent'))).toEqual(['brand', 'brand'])
  })

  it('does not offer to remove the tags outside of the tag select', () => {
    const wrapper = mountTagsEditor()

    expect(findVmTags(wrapper).map(tag => tag.props('removable'))).toEqual([false, false])
  })

  it('lists no tag when the VM has none', () => {
    const wrapper = mountTagsEditor({ editedVm: createVm({ tags: [] }) })

    expect(wrapper.findComponent(UiTagsList).exists()).toBe(false)
  })
})

describe('tag select', () => {
  it('edits the tags of the VM', () => {
    const wrapper = mountTagsEditor()

    expect(findTagSelect(wrapper).props('tags')).toEqual(['web', 'production'])
  })

  it('suggests the tags of all the VMs, with the number of VMs using each', () => {
    const wrapper = mountTagsEditor({ otherVmsTags: [['production', 'db'], ['analytics']] })

    expect(findTagSelect(wrapper).props('suggestions')).toEqual([
      { tag: 'web', info: t('n-vms', 1) },
      { tag: 'production', info: t('n-vms', 2) },
      { tag: 'db', info: t('n-vms', 1) },
      { tag: 'analytics', info: t('n-vms', 1) },
    ])
  })

  it.each([false, true])('passes the icon-only mode on to the tag select (%s)', iconOnly => {
    const wrapper = mountTagsEditor({ iconOnly })

    expect(findTagSelect(wrapper).props('iconOnly')).toBe(iconOnly)
  })
})

describe('saving the tags', () => {
  it('adds and removes the tags saved from the tag select', async () => {
    const wrapper = mountTagsEditor()

    await saveTags(wrapper, { added: ['db'], removed: ['web'] })

    expect(put.mock.calls).toEqual([['vms/vm-42/tags/db']])
    expect(remove.mock.calls).toEqual([['vms/vm-42/tags/web']])
  })

  it('marks the tag select as busy until the tags are saved', async () => {
    let resolvePut = () => {}

    put.mockReturnValue(
      new Promise<void>(resolve => {
        resolvePut = resolve
      })
    )

    const wrapper = mountTagsEditor()

    expect(findTagSelect(wrapper).props('busy')).toBe(false)

    await saveTags(wrapper, { added: ['db'], removed: [] })

    expect(findTagSelect(wrapper).props('busy')).toBe(true)

    resolvePut()
    await flushPromises()

    expect(findTagSelect(wrapper).props('busy')).toBe(false)
  })
})

it('restricts the tag select for a user without the privilege to edit the tags of the VM', () => {
  currentUserMock.setAdmin(false)

  const wrapper = mountTagsEditor()

  expect(findTagSelect(wrapper).props('restricted')).toBe(true)
})

// what locks a firewall tag, per tag and per direction: the right it takes on the VM's pool
const lockText = (change: 'add' | 'remove', right: VdfFirewallAction) =>
  t(`vm-tag:firewall-tag-locked:${change}`, { right: t(`firewall:right:${right}`) })

describe('firewall tags and the firewall rights', () => {
  const CHANGES = {
    'join a group': ['vdf:role=app', 'add'],
    'leave a group': ['vdf:role=app', 'remove'],
    quarantine: ['vdf:quarantine', 'add'],
    lift: ['vdf:quarantine', 'remove'],
    'add a network tag': ['vdf:net=dmz', 'add'],
  } as const

  type Change = keyof typeof CHANGES

  // who may do which change: the others are locked with the right they lack
  const EXPECTED: [string, FirewallRights | 'forbidden', Partial<Record<Change, VdfFirewallAction>>][] = [
    ['an XO administrator', ALL_RIGHTS, {}],
    ['the Firewall administrator role', ALL_RIGHTS, {}],
    [
      'the Firewall operator role',
      OPERATOR_RIGHTS,
      { 'join a group': 'membership', 'leave a group': 'membership', 'add a network tag': 'membership' },
    ],
    [
      'membership only',
      { membership: true },
      { quarantine: 'quarantine:add', lift: 'quarantine:remove', 'add a network tag': 'publish' },
    ],
    [
      'no right on the firewall',
      'forbidden',
      {
        'join a group': 'membership',
        'leave a group': 'membership',
        quarantine: 'quarantine:add',
        lift: 'quarantine:remove',
        'add a network tag': 'membership',
      },
    ],
  ]

  for (const [who, rights, locked] of EXPECTED) {
    it(`locks for ${who} only the changes their rights don't allow`, () => {
      setRights(rights)

      const { wrapper } = mountComposable(() => useVmReservedTags(vm))

      for (const [name, [tag, change]] of Object.entries(CHANGES)) {
        const right = locked[name as Change]

        expect(wrapper.vm.getTagLock(tag, change), name).toBe(right === undefined ? undefined : lockText(change, right))
      }

      expect(wrapper.vm.getTagLock('production', 'remove')).toBeUndefined()
    })
  }

  it('locks nothing while the rights are not known, or when the firewall is not enabled', () => {
    vdf.enabled = true

    const { wrapper } = mountComposable(() => useVmReservedTags(vm))

    expect(wrapper.vm.getTagLock('vdf:role=app', 'add')).toBeUndefined()

    vdf.enabled = false
    setRights('forbidden')
    vdf.enabled = false

    const { wrapper: disabled } = mountComposable(() => useVmReservedTags(vm))

    expect(disabled.vm.getTagLock('vdf:role=app', 'add')).toBeUndefined()
  })

  it('reads an older plugin, without rights: canEdit false locks every firewall tag', () => {
    vdf.enabled = true
    vdf.policy = { canEdit: false }

    const { wrapper } = mountComposable(() => useVmReservedTags(vm))

    expect(wrapper.vm.getTagLock('vdf:quarantine', 'add')).toBe(lockText('add', 'quarantine:add'))
    expect(wrapper.vm.getTagLock('vdf:role=app', 'remove')).toBe(lockText('remove', 'membership'))
  })
})

describe('firewall tags in the VM editor', () => {
  it('passes the separate add and remove rights to the selector', () => {
    setRights({ read: true, 'quarantine:add': true })
    const getTagLock = findTagSelect(mountTagsEditor()).props('tagLock')

    expect(getTagLock?.('vdf:quarantine', 'add')).toBeUndefined()
    expect(getTagLock?.('vdf:quarantine', 'remove')).toBe(lockText('remove', 'quarantine:remove'))
    expect(getTagLock?.('vdf:app', 'add')).toBe(lockText('add', 'membership'))
  })

  it('asks once before saving a group of changes and cancels all of them together', async () => {
    const wrapper = mountTagsEditor({ editedVm: createVm({ tags: ['vdf:app'] }) })
    const { open } = overlayMock.getOverlay()
    open.mockResolvedValue({ event: 'onCancel' })

    await saveTags(wrapper, { added: ['vdf:quarantine', 'db'], removed: ['vdf:app'] })

    expect(open).toHaveBeenCalledTimes(1)
    expect(open.mock.calls[0][0].props.warnings).toMatchObject([
      { title: t('vm-tag:quarantine-vm?') },
      { title: t('vm-tag:remove-firewall-tag?', { tag: 'vdf:app' }) },
    ])
    expect(put).not.toHaveBeenCalled()
    expect(remove).not.toHaveBeenCalled()
  })

  it('saves the changes after confirmation', async () => {
    const wrapper = mountTagsEditor()
    overlayMock.getOverlay().open.mockResolvedValue({ event: 'onConfirm' })

    await saveTags(wrapper, { added: ['vdf:quarantine'], removed: ['web'] })

    expect(put).toHaveBeenCalledWith('vms/vm-42/tags/vdf%3Aquarantine')
    expect(remove).toHaveBeenCalledWith('vms/vm-42/tags/web')
  })

  it('lists the server refusals of a partial save with the affected tags', async () => {
    silenceConsoleError()
    const wrapper = mountTagsEditor()
    overlayMock.getOverlay().open.mockResolvedValue({ event: 'onConfirm' })
    put.mockRejectedValueOnce(new ApiError('Forbidden', { status: 403, cause: { data: { reason: 'Missing right' } } }))
    remove.mockRejectedValueOnce(new Error('Network down'))

    await saveTags(wrapper, { added: ['vdf:quarantine', 'db'], removed: ['web'] })

    expect(overlayMock.getOverlay(1).open).toHaveBeenCalledWith({
      props: {
        errors: [
          { title: t('vm-tag:add-failed', { tag: 'vdf:quarantine' }), description: 'Missing right' },
          { title: t('vm-tag:remove-failed', { tag: 'web' }), description: 'Network down' },
        ],
      },
    })
  })
})
