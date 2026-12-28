import { api } from '@/shared/api.ts'
import { allocatedMemory, currentMonth } from '@/shared/format.ts'
import type { Catalog, Group, Instance, Me, Usage } from '@/shared/types.ts'
import { useLocalStorage } from '@vueuse/core'
import { defineStore } from 'pinia'
import { computed, ref, watch } from 'vue'

export const usePortalStore = defineStore('portal', () => {
  const me = ref<Me>()
  const catalog = ref<Catalog>()
  const instances = ref<Instance[]>([])
  const usage = ref<Usage>()
  const error = ref<string>()
  const loading = ref(false)

  const branding = { name: 'Votre marque', themeClass: 'theme-helios' }

  const selectedGroupId = useLocalStorage<string | undefined>('director.group', undefined)

  /** Groups that hold instances: neither an organization's admin group nor Director's provider admin group */
  const projects = computed<Group[]>(() =>
    (me.value?.groups ?? []).filter(group => group.project !== 'org-admins' && group.path !== 'director/admins')
  )
  const currentGroup = computed(
    () => projects.value.find(group => group.id === selectedGroupId.value) ?? projects.value[0]
  )
  const currency = computed(() => catalog.value?.pricing.currency ?? 'EUR')

  const running = computed(() => instances.value.filter(instance => instance.power_state === 'Running'))
  const allocated = computed(() => ({
    vcpus: instances.value.reduce((sum, instance) => sum + instance.CPUs.number, 0),
    memoryBytes: instances.value.reduce((sum, instance) => sum + allocatedMemory(instance), 0),
  }))
  const monthToDate = computed(() => (usage.value?.instances ?? []).reduce((sum, row) => sum + row.cost, 0))

  async function load() {
    loading.value = true
    error.value = undefined
    try {
      ;[me.value, catalog.value] = await Promise.all([api<Me>('/me'), api<Catalog>('/catalog')])
      await refresh()
    } catch (err) {
      error.value = (err as Error).message
    } finally {
      loading.value = false
    }
  }

  async function refresh() {
    const group = currentGroup.value
    if (group === undefined) {
      instances.value = []
      usage.value = undefined
      return
    }
    const [list, monthUsage] = await Promise.all([
      api<Instance[]>(`/instances?group=${group.id}`),
      api<Usage>(`/usage?group=${group.id}&month=${currentMonth()}`),
    ])
    instances.value = list
    usage.value = monthUsage
  }

  watch(currentGroup, (next, previous) => {
    if (previous !== undefined && next?.id !== previous.id) {
      refresh().catch(err => (error.value = err.message))
    }
  })

  function selectGroup(id: string) {
    selectedGroupId.value = id
  }

  async function act(instanceId: string, action: string) {
    await api(`/instances/${instanceId}/actions/${action}`, { method: 'POST' })
    await refresh()
  }

  async function remove(instanceId: string) {
    await api(`/instances/${instanceId}`, { method: 'DELETE' })
    await refresh()
  }

  async function create(input: {
    name: string
    image: string
    size: string
    tier: string
    network: string
    sshKeys: string[]
    login: string
    password?: string
  }) {
    const created = await api<{ id: string }>('/instances', {
      method: 'POST',
      body: { ...input, group: currentGroup.value?.id },
    })
    await refresh()
    return created.id
  }

  return {
    me,
    catalog,
    instances,
    usage,
    error,
    loading,
    branding,
    projects,
    currentGroup,
    currency,
    running,
    allocated,
    monthToDate,
    load,
    refresh,
    selectGroup,
    act,
    remove,
    create,
  }
})
