import type { Image, ImageVersion, Instance, Offering, Project, ProjectRole, VmClass } from '@/shared/types.ts'
import { endOfMonth, hoursBetween, startOfMonth } from '@/shared/format.ts'
import * as fixtures from '@/stores/fixtures.ts'
import { NOW } from '@/stores/fixtures.ts'
import { defineStore } from 'pinia'
import { computed, ref } from 'vue'

export interface InstanceCost {
  instance: Instance
  compute: number
  storage: number
  snapshots: number
  total: number
  /** Cost per hour at this instant */
  hourlyRate: number
}

export interface QuotaUsage {
  instances: number
  vcpus: number
  memoryGiB: number
  storageGiB: number
  snapshots: number
}

export const useTenantStore = defineStore('tenant', () => {
  // --- Fixtures (would come from XO and the Director API) ---
  const branding = ref(fixtures.branding)
  const organization = ref(fixtures.organization)
  const users = ref(fixtures.users)
  const projects = ref<Project[]>(fixtures.projects)
  const instances = ref<Instance[]>(fixtures.instances)
  const activity = ref(fixtures.activity)
  const vmClasses = ref<VmClass[]>(fixtures.vmClasses)
  const storageClasses = ref(fixtures.storageClasses)
  const offerings = ref<Offering[]>(fixtures.offerings)
  const images = ref<Image[]>(fixtures.images)
  const zones = ref(fixtures.zones)

  const currentUserId = ref('u-camille')
  const currentProjectId = ref('p-production')

  const currentUser = computed(() => users.value.find(u => u.id === currentUserId.value)!)
  const currentProject = computed(() => projects.value.find(p => p.id === currentProjectId.value)!)

  const currency = computed(() => branding.value.currency)

  // --- Membership ---
  function roleOf(userId: string, project: Project): ProjectRole | undefined {
    const user = users.value.find(u => u.id === userId)
    if (user?.isOrganizationAdmin) {
      return 'admin'
    }
    return project.members.find(m => m.userId === userId)?.role
  }

  const currentRole = computed(() => roleOf(currentUserId.value, currentProject.value))
  const can = computed(() => ({
    view: currentRole.value !== undefined,
    operate: currentRole.value === 'member' || currentRole.value === 'admin',
    administer: currentRole.value === 'admin',
  }))

  const myProjects = computed(() =>
    projects.value
      .map(project => ({ project, role: roleOf(currentUserId.value, project) }))
      .filter((entry): entry is { project: Project; role: ProjectRole } => entry.role !== undefined)
  )

  // --- Catalog ---
  const vmClassById = (id: string) => vmClasses.value.find(c => c.id === id)!
  const storageClassOf = (project: Project) => storageClasses.value.find(c => c.id === project.storageClassId)!
  const offeringById = (id: string) => offerings.value.find(o => o.id === id)!
  const imageById = (id: string) => images.value.find(i => i.id === id)!

  /** Hourly rate of an offering in a project: derived from the classes unless overridden (design §8.4) */
  function offeringHourRate(offering: Offering, project: Project = currentProject.value): number {
    if (offering.hourRateOverride !== undefined) {
      return offering.hourRateOverride
    }
    const vmClass = vmClassById(offering.vmClassId)
    const storageClass = storageClassOf(project)
    return (
      offering.vcpus * vmClass.vcpuHourRate +
      offering.memoryGiB * vmClass.memoryGiBHourRate +
      offering.diskGiB * storageClass.diskGiBHourRate
    )
  }

  const projectOfferings = computed(() =>
    offerings.value.filter(o => currentProject.value.allowedVmClassIds.includes(o.vmClassId))
  )

  /** Images published to the project, with their selectable versions (current first, then published) */
  const projectImages = computed(() =>
    currentProject.value.imageIds
      .map(imageById)
      .map(image => ({
        image,
        versions: image.versions
          .filter(v => v.state === 'current' || v.state === 'published')
          .sort((a, b) => (a.state === 'current' ? -1 : b.state === 'current' ? 1 : 0)),
      }))
      .filter(entry => entry.versions.length > 0)
  )

  function versionLabel(image: Image, versionId: string): ImageVersion | undefined {
    return image.versions.find(v => v.id === versionId)
  }

  // --- Instances and quota ---
  const projectInstances = computed(() => instances.value.filter(i => i.projectId === currentProjectId.value))

  function usageOf(list: Instance[]): QuotaUsage {
    return list.reduce<QuotaUsage>(
      (acc, instance) => {
        const offering = offeringById(instance.offeringId)
        acc.instances += 1
        acc.vcpus += offering.vcpus
        acc.memoryGiB += offering.memoryGiB
        acc.storageGiB += instance.disks.reduce((sum, d) => sum + d.sizeGiB, 0)
        // Snapshots consume the storage quota with their frozen delta (design §4.1, delta mode)
        acc.storageGiB += instance.snapshots.reduce((sum, s) => sum + s.deltaGiB, 0)
        acc.snapshots += instance.snapshots.length
        return acc
      },
      { instances: 0, vcpus: 0, memoryGiB: 0, storageGiB: 0, snapshots: 0 }
    )
  }

  const quotaUsage = computed(() => usageOf(projectInstances.value))

  const runningInstances = computed(() => projectInstances.value.filter(i => i.state === 'running'))
  const protectedInstances = computed(() =>
    projectInstances.value.filter(i => vmClassById(i.vmClassId).backupPolicies.length > 0)
  )
  const unprotectedInstances = computed(() =>
    projectInstances.value.filter(i => vmClassById(i.vmClassId).backupPolicies.length === 0)
  )

  // --- Costs (metered on observed resources, design §8) ---
  const monthStart = startOfMonth(NOW)
  const monthEnd = endOfMonth(NOW)
  const elapsedHours = hoursBetween(monthStart, NOW)
  const remainingHours = hoursBetween(NOW, monthEnd)

  function hoursExistedThisMonth(createdAt: string): number {
    const created = new Date(createdAt)
    return hoursBetween(created > monthStart ? created : monthStart, NOW)
  }

  function costOf(instance: Instance, project: Project): InstanceCost {
    const offering = offeringById(instance.offeringId)
    const vmClass = vmClassById(instance.vmClassId)
    const storageClass = storageClassOf(project)

    const computeRate = offering.vcpus * vmClass.vcpuHourRate + offering.memoryGiB * vmClass.memoryGiBHourRate
    const compute = instance.runningHoursThisMonth * computeRate

    const diskRate = instance.disks.reduce((sum, d) => sum + d.sizeGiB * storageClass.diskGiBHourRate, 0)
    const storage = instance.disks.reduce(
      (sum, d) => sum + d.sizeGiB * storageClass.diskGiBHourRate * hoursExistedThisMonth(d.createdAt),
      0
    )

    const snapshotRate = instance.snapshots.reduce((sum, s) => sum + s.deltaGiB * storageClass.snapshotGiBHourRate, 0)
    const snapshots = instance.snapshots.reduce(
      (sum, s) => sum + s.deltaGiB * storageClass.snapshotGiBHourRate * hoursExistedThisMonth(s.createdAt),
      0
    )

    return {
      instance,
      compute,
      storage,
      snapshots,
      total: compute + storage + snapshots,
      hourlyRate: (instance.state === 'running' ? computeRate : 0) + diskRate + snapshotRate,
    }
  }

  const projectCosts = computed(() => projectInstances.value.map(i => costOf(i, currentProject.value)))

  const monthToDate = computed(() => {
    const totals = projectCosts.value.reduce(
      (acc, c) => {
        acc.compute += c.compute
        acc.storage += c.storage
        acc.snapshots += c.snapshots
        acc.hourlyRate += c.hourlyRate
        return acc
      },
      { compute: 0, storage: 0, snapshots: 0, hourlyRate: 0 }
    )
    const total = totals.compute + totals.storage + totals.snapshots
    return { ...totals, total, projected: total + totals.hourlyRate * remainingHours, elapsedHours, remainingHours }
  })

  /** Cumulative cost per day since the start of the month, then a projection at the current rate */
  const costSeries = computed(() => {
    const spent: { timestamp: number; value: number }[] = []
    const dayMs = 24 * 3_600_000
    for (let t = monthStart.getTime(); t <= NOW.getTime(); t += dayMs) {
      const at = new Date(Math.min(t + dayMs, NOW.getTime()))
      let value = 0
      for (const cost of projectCosts.value) {
        const start = new Date(cost.instance.createdAt) > monthStart ? new Date(cost.instance.createdAt) : monthStart
        const span = hoursBetween(start, NOW)
        const done = hoursBetween(start, at)
        value += span === 0 ? cost.total : cost.total * Math.min(1, done / span)
      }
      spent.push({ timestamp: at.getTime(), value: Number(value.toFixed(2)) })
    }
    const projection = [
      { timestamp: NOW.getTime(), value: Number(monthToDate.value.total.toFixed(2)) },
      { timestamp: monthEnd.getTime(), value: Number(monthToDate.value.projected.toFixed(2)) },
    ]
    return { spent, projection }
  })

  const projectActivity = computed(() =>
    activity.value.filter(a => a.projectId === currentProjectId.value).sort((a, b) => b.at.localeCompare(a.at))
  )

  // --- Actions (local only: the product calls the XO REST API) ---
  function switchProject(projectId: string) {
    currentProjectId.value = projectId
  }

  function createInstance(input: {
    name: string
    imageId: string
    imageVersionId: string
    offeringId: string
    extraDiskGiB: number
    expiresAt?: string
  }): Instance {
    const offering = offeringById(input.offeringId)
    const instance: Instance = {
      id: `vm-${input.name}-${Date.now()}`,
      name: input.name,
      projectId: currentProjectId.value,
      state: 'running',
      offeringId: offering.id,
      imageId: input.imageId,
      imageVersionId: input.imageVersionId,
      vmClassId: offering.vmClassId,
      ipv4: undefined,
      createdAt: NOW.toISOString(),
      expiresAt: input.expiresAt,
      runningHoursThisMonth: 0,
      disks: [
        {
          id: `d-${input.name}-sys`,
          name: 'system',
          sizeGiB: offering.diskGiB,
          isSystem: true,
          createdAt: NOW.toISOString(),
        },
        ...(input.extraDiskGiB > 0
          ? [
              {
                id: `d-${input.name}-data`,
                name: 'data',
                sizeGiB: input.extraDiskGiB,
                isSystem: false,
                createdAt: NOW.toISOString(),
              },
            ]
          : []),
      ],
      snapshots: [],
    }
    instances.value.push(instance)
    activity.value.unshift({
      id: `a-${instance.id}`,
      projectId: currentProjectId.value,
      at: NOW.toISOString(),
      actor: currentUser.value.name,
      kind: 'create',
      message: `Created ${instance.name} (${offering.name}, ${imageById(input.imageId).name})`,
    })
    return instance
  }

  return {
    branding,
    organization,
    users,
    projects,
    instances,
    vmClasses,
    storageClasses,
    offerings,
    images,
    zones,
    currency,
    currentUserId,
    currentProjectId,
    currentUser,
    currentProject,
    currentRole,
    can,
    myProjects,
    roleOf,
    vmClassById,
    storageClassOf,
    offeringById,
    imageById,
    versionLabel,
    offeringHourRate,
    projectOfferings,
    projectImages,
    projectInstances,
    runningInstances,
    protectedInstances,
    unprotectedInstances,
    quotaUsage,
    projectCosts,
    monthToDate,
    costSeries,
    projectActivity,
    switchProject,
    createInstance,
  }
})
