<template>
  <VtsStateHero
    v-if="!isPublishedPolicyReady && hasPublishedPolicyError"
    format="page"
    type="error"
    size="medium"
    class="vm-firewall-state"
  >
    {{ t('firewall:error:unreachable') }}
  </VtsStateHero>
  <VtsStateHero
    v-else-if="!isPublishedPolicyReady || !areHostsReady"
    format="page"
    type="busy"
    size="medium"
    class="vm-firewall-state"
  />
  <div v-else class="vm-firewall">
    <div class="status">
      <UiAlert :accent="statusAccent" class="status-alert">
        <span class="status-title">
          <span class="typo-body-bold">{{ t(`firewall:vm:status:${protection}`) }}</span>
        </span>
        <template #description>{{ statusDetail }}</template>
      </UiAlert>
      <div class="status-actions">
        <VdfPreviewBadge />
        <UiButton
          v-if="isQuarantined"
          v-tooltip="!quarantine.restricted && (quarantine.hint ?? false)"
          :restricted="quarantine.restricted"
          variant="primary"
          accent="brand"
          size="medium"
          left-icon="fa:lock-open"
          :busy="quarantine.busy"
          :disabled="quarantine.disabled"
          @click="quarantine.onClick()"
        >
          {{ t('firewall:vm:release') }}
        </UiButton>
        <MenuList v-else placement="bottom-end">
          <template #trigger="{ open }">
            <UiButtonIcon
              v-tooltip="t('more-actions')"
              icon="action:more-actions"
              accent="brand"
              size="medium"
              :aria-label="t('more-actions')"
              @click="open($event)"
            />
          </template>
          <MenuItem
            v-tooltip="!quarantine.restricted && (quarantine.hint ?? false)"
            :restricted="quarantine.restricted"
            accent="danger"
            icon="fa:lock"
            :busy="quarantine.busy"
            :disabled="quarantine.disabled"
            @click="quarantine.onClick()"
          >
            {{ t('firewall:vm:quarantine-action') }}
          </MenuItem>
        </MenuList>
      </div>
    </div>

    <!-- vdf#141: its quarantine lifted outside this XO, until put back or acknowledged -->
    <VdfQuarantineLiftedAlert
      :pool-id="pool.id"
      :changes="quarantineLifted"
      vm
      class="state-alert"
      @acknowledged="reloadPublishedPolicy()"
      @requarantined="reloadPublishedPolicy()"
    />

    <!-- what most changes what "Protected" means, in words, each with its way out -->
    <UiAlert v-if="vmShadows.length > 0" accent="danger" class="state-alert">
      {{ t('firewall:vm:bypassed') }}
      <template #description>
        <span class="state-detail">
          <span>{{ bypassedInfo }}</span>
          <UiLink :to="trafficRulesRoute" size="small" icon="fa:arrow-right">
            {{ t('firewall:traffic-rules:open') }}
          </UiLink>
        </span>
      </template>
    </UiAlert>
    <VdfAdmissionAlert v-if="host" :hosts="[host]" :bridges="attachedBridges" class="state-alert" />
    <!-- its host enforces the document, but reports errors where the VM is connected: a port failed closed, an alarm on its bridge, a policy not realized there -->
    <UiAlert v-if="hostProblems.length > 0" :accent="isTampered ? 'danger' : 'warning'" class="state-alert">
      {{
        t(isTampered ? 'firewall:vm:host-tampered' : 'firewall:vm:host-errors', {
          host: host?.host.name_label ?? vm.$container,
        })
      }}
      <template #description>
        <ul class="host-problems">
          <li v-for="problem of hostProblems" :key="problem">{{ problem }}</li>
        </ul>
      </template>
    </UiAlert>
    <!-- vdf#47: a tag change or a publish put it under a default drop -->
    <UiAlert v-if="vmJoined.length > 0" accent="warning" class="state-alert">
      {{ t('firewall:vm:joined') }}
      <template #description>
        <span class="state-detail">
          <I18nT
            v-for="entry of vmJoined"
            :key="entry.policy"
            :keypath="`firewall:vm:joined:${entry.by === 'policy' ? 'policy' : 'tags'}`"
            tag="span"
            scope="global"
          >
            <template #policy>{{ displayName(entry.policy) }}</template>
            <template #tier>{{ tierText(entry.tier) }}</template>
            <template #drops>{{ t(`firewall:joined:drops:${joinedDirection(entry)}`) }}</template>
            <template #time><VtsRelativeTime :date="entry.since" /></template>
          </I18nT>
          <UiButton
            variant="tertiary"
            accent="brand"
            size="small"
            left-icon="fa:route"
            @click="openTrace(pool.id, { to: vm.id })"
          >
            {{ t('firewall:vm:test:to') }}
          </UiButton>
        </span>
      </template>
    </UiAlert>
    <UiAlert v-if="untrustedMembers.length > 0" accent="warning" class="state-alert">
      {{ t('firewall:untrusted') }}
      <template #description>
        <span class="state-detail">
          <span>{{ t('firewall:untrusted:info', { vms: formatList(untrustedMembers) }) }}</span>
          <UiButton
            v-if="untrustedTargets.length > 0"
            variant="secondary"
            accent="warning"
            size="small"
            left-icon="fa:lock"
            @click="lockUntrusted()"
          >
            {{ t('firewall:untrusted:lock') }}
          </UiButton>
        </span>
      </template>
    </UiAlert>

    <!-- vdf#141: XO stripped its source's group tags, which its creator may not add -->
    <UiAlert v-if="notInherited.length > 0" accent="warning" class="state-alert">
      {{ t('firewall:vm:not-inherited') }}
      <template #description>
        <span class="state-detail">
          <span v-for="change of notInherited" :key="change.id">
            {{ t('firewall:vm:not-inherited:info', { tags: change.tags.join(', '), user: change.createdBy }) }}
          </span>
        </span>
      </template>
    </UiAlert>

    <UiAlert v-if="tagError" accent="danger">
      {{ t('firewall:vm:tags-failed', { vm: vm.name_label }) }}
      <template #description>{{ tagError }}</template>
    </UiAlert>

    <VdfDraftHint v-if="hasDraft" :to="{ name: '/pool/[id]/firewall/policies', params: { id: pool.id } }" />

    <VtsColumns>
      <VtsColumn>
        <UiCard>
          <UiTitle>
            {{ t('firewall:vm:effective') }}
            <template #action>
              <UiLink :to="{ name: '/pool/[id]/firewall/policies', params: { id: pool.id } }" size="medium">
                {{ t('firewall:manage-policies') }}
              </UiLink>
            </template>
          </UiTitle>
          <!-- vdf#98: protected because an interface is on a network, no VM tag needed -->
          <UiInfo v-for="item of networkPolicies" :key="item.name" accent="info" wrap>{{ item.text }}</UiInfo>
          <VdfEffectivePolicy
            :pool-id="pool.id"
            :document="publishedDocument"
            :vm-tags="vm.tags"
            :iface-net-tags="ifaceNetTags"
            :interfaces="interfacesOf(vm)"
            :quarantined="protection === 'quarantined'"
            :shadow-notes
          />
        </UiCard>
      </VtsColumn>

      <VtsColumn>
        <!-- vdf#40: XO's Traffic Rules decide before VDF for what they match -->
        <UiCard v-if="isGuarded && vmTrafficRules.length > 0" id="vdf-traffic-rules">
          <UiTitle>{{ t('firewall:traffic-rules') }}</UiTitle>
          <p class="secondary typo-body-regular-small">
            {{ t(isAboveTrafficRules ? 'firewall:traffic-rules:info:above' : 'firewall:traffic-rules:info') }}
          </p>
          <div v-for="(item, index) of vmTrafficRules" :key="index" class="traffic-rule typo-body-regular-small">
            <span>{{ ruleText(item) }}</span>
            <UiTag
              v-tooltip="
                t(`firewall:traffic-rule:status:${statusOf(item, shadowed, isAboveTrafficRules, isAnyPriority)}:info`)
              "
              :accent="TRAFFIC_RULE_ACCENTS[statusOf(item, shadowed, isAboveTrafficRules, isAnyPriority)]"
              variant="secondary"
              tabindex="0"
            >
              {{ t(`firewall:traffic-rule:status:${statusOf(item, shadowed, isAboveTrafficRules, isAnyPriority)}`) }}
            </UiTag>
          </div>
          <UiLink :to="{ name: '/pool/[id]/traffic-rules', params: { id: pool.id } }" size="small">
            {{ t('firewall:traffic-rules:open') }}
          </UiLink>
        </UiCard>

        <UiCard>
          <UiTitle>{{ t('firewall:groups') }}</UiTitle>
          <UiTagsList v-if="vmGroups.length > 0">
            <UiChip
              v-for="group of vmGroups"
              :key="group.name"
              v-tooltip="membershipLock ?? t('firewall:vm:leave', { group: group.label })"
              accent="info"
              :disabled="isUpdatingTags || membershipLock !== undefined"
              @remove="leaveGroup(group.name)"
            >
              <span class="chip">
                <VtsIcon :name="group.isGlobal ? 'fa:globe' : 'fa:object-group'" size="small" />
                {{ group.label }}
              </span>
            </UiChip>
          </UiTagsList>
          <span v-else class="secondary typo-body-regular-small">{{ t('firewall:vm:no-group') }}</span>
          <VtsInputWrapper v-if="joinableGroups.length > 0" :label="t('firewall:vm:join-group')">
            <VtsSelect :id="joinSelectId" accent="neutral" />
          </VtsInputWrapper>
          <!-- vdf#141: joining or leaving a group takes the membership right -->
          <span class="secondary typo-body-regular-small">{{ membershipLock ?? t('firewall:vm:groups:info') }}</span>
        </UiCard>

        <UiCard>
          <UiTitle>{{ t('firewall:vm:interfaces') }}</UiTitle>
          <VtsStateHero v-if="vmVifs.length === 0" format="card" type="no-data" size="extra-small" horizontal>
            {{ t('firewall:vm:no-interface') }}
          </VtsStateHero>
          <VdfVmInterface
            v-for="vif of vmVifs"
            :key="vif.id"
            :vif
            :vm
            :network="getNetworkById(vif.$network)"
            :policies="interfacePolicies(vif)"
            :monitored="interfacePolicies(vif, true)"
            :unprotected="getNetworkById(vif.$network)?.tags.includes(VDF_UNPROTECTED_TAG)"
            :is-outside-groups="vmGroups.length === 0"
            class="interface"
            @lock="target => confirmLock([target])"
            @unlock="target => confirmUnlock(target)"
          />
        </UiCard>

        <UiCard>
          <UiTitle>{{ t('firewall:vm:test') }}</UiTitle>
          <div v-if="isRunning" class="links">
            <UiButton
              variant="tertiary"
              accent="brand"
              size="medium"
              left-icon="fa:route"
              @click="openTrace(pool.id, { to: vm.id })"
            >
              {{ t('firewall:vm:test:to') }}
            </UiButton>
            <UiButton
              variant="tertiary"
              accent="brand"
              size="medium"
              left-icon="fa:route"
              @click="openTrace(pool.id, { from: vm.id })"
            >
              {{ t('firewall:vm:test:from') }}
            </UiButton>
            <UiLink
              :to="{ name: '/pool/[id]/firewall/traffic', params: { id: pool.id }, query: { vm: vm.id } }"
              size="medium"
              icon="fa:network-wired"
            >
              {{ t('firewall:vm:live') }}
            </UiLink>
          </div>
          <span v-else class="secondary typo-body-regular-small">{{ t('firewall:vm:test:not-running') }}</span>
        </UiCard>
      </VtsColumn>
    </VtsColumns>

    <!-- full width: a table of eight columns -->
    <UiCard>
      <UiTitle>{{ t('firewall:vm:log') }}</UiTitle>
      <VdfRuleLogTable :pool-id="pool.id" :vm-name="vm.name_label" />
    </UiCard>
  </div>
</template>

<script lang="ts" setup>
import { useXoNetworkCollection } from '@/modules/network/remote-resources/use-xo-network-collection.ts'
import type { FrontXoPool } from '@/modules/pool/remote-resources/use-xo-pool-collection.ts'
import VdfDraftHint from '@/modules/vdf/components/overview/VdfDraftHint.vue'
import VdfAdmissionAlert from '@/modules/vdf/components/VdfAdmissionAlert.vue'
import VdfEffectivePolicy from '@/modules/vdf/components/VdfEffectivePolicy.vue'
import VdfPreviewBadge from '@/modules/vdf/components/VdfPreviewBadge.vue'
import VdfQuarantineLiftedAlert from '@/modules/vdf/components/VdfQuarantineLiftedAlert.vue'
import VdfRuleLogTable from '@/modules/vdf/components/VdfRuleLogTable.vue'
import VdfVmInterface from '@/modules/vdf/components/vm/VdfVmInterface.vue'
import { provideVdfGroups } from '@/modules/vdf/composables/vdf-groups-context.composable.ts'
import { useVdfInterfaces } from '@/modules/vdf/composables/vdf-interfaces.composable.ts'
import { lockTarget, useVdfLock, useVdfUnlock } from '@/modules/vdf/composables/vdf-lock.composable.ts'
import { useVdfMembership } from '@/modules/vdf/composables/vdf-membership.composable.ts'
import { useVdfMonitorShadows } from '@/modules/vdf/composables/vdf-monitor-shadows.composable.ts'
import { useVdfPolicy } from '@/modules/vdf/composables/vdf-policy.composable.ts'
import { isVmQuarantined, useVdfQuarantine } from '@/modules/vdf/composables/vdf-quarantine.composable.ts'
import { useVdfFirewallRights } from '@/modules/vdf/composables/vdf-rights.composable.ts'
import { useVdfTagPrivileges } from '@/modules/vdf/composables/vdf-tag-privileges.composable.ts'
import { useVdfTierLabel } from '@/modules/vdf/composables/vdf-tier-label.composable.ts'
import { useVdfTraceDrawer } from '@/modules/vdf/composables/vdf-trace-drawer.composable.ts'
import { useVdfTrafficRules } from '@/modules/vdf/composables/vdf-traffic-rules.composable.ts'
import { useVdfUntrustedMembers } from '@/modules/vdf/composables/vdf-untrusted.composable.ts'
import { useVdfVifLocks } from '@/modules/vdf/composables/vdf-vif-lock.composable.ts'
import { useVdfHistory } from '@/modules/vdf/remote-resources/use-vdf-history.ts'
import type { VdfGroup } from '@/modules/vdf/types.ts'
import { displayName, isGlobalName } from '@/modules/vdf/utils/vdf-global.util.ts'
import { lockProposal, reportedAddresses } from '@/modules/vdf/utils/vdf-locking.util.ts'
import { isMonitored } from '@/modules/vdf/utils/vdf-monitor.util.ts'
import {
  groupNetworks,
  isNetworksOnly,
  isOnNetworks,
  networkTagLabel,
  selectsByNetwork,
  VDF_UNPROTECTED_TAG,
} from '@/modules/vdf/utils/vdf-networks.util.ts'
import { effectiveTiers, groupUsage, reportedTierValue, vmGroupNames } from '@/modules/vdf/utils/vdf-policy.util.ts'
import {
  errorsExceptAlarms,
  joinedDirection,
  joinedVms,
  vmProtection,
  type VdfVmProtection,
} from '@/modules/vdf/utils/vdf-status.util.ts'
import { notInheritedTagsOf } from '@/modules/vdf/utils/vdf-tag-changes.util.ts'
import {
  shadowedVifs,
  TRAFFIC_RULE_ACCENTS,
  TRAFFIC_RULE_DECIDES_FIRST,
} from '@/modules/vdf/utils/vdf-traffic-rules.util.ts'
import { type FrontXoVif, useXoVifCollection } from '@/modules/vif/remote-resources/use-xo-vif-collection.ts'
import { type FrontXoVm, useXoVmCollection } from '@/modules/vm/remote-resources/use-xo-vm-collection.ts'
import VtsColumn from '@core/components/column/VtsColumn.vue'
import VtsColumns from '@core/components/columns/VtsColumns.vue'
import VtsIcon from '@core/components/icon/VtsIcon.vue'
import VtsInputWrapper from '@core/components/input-wrapper/VtsInputWrapper.vue'
import MenuItem from '@core/components/menu/MenuItem.vue'
import MenuList from '@core/components/menu/MenuList.vue'
import VtsRelativeTime from '@core/components/relative-time/VtsRelativeTime.vue'
import VtsSelect from '@core/components/select/VtsSelect.vue'
import VtsStateHero from '@core/components/state-hero/VtsStateHero.vue'
import UiAlert from '@core/components/ui/alert/UiAlert.vue'
import UiButton from '@core/components/ui/button/UiButton.vue'
import UiButtonIcon from '@core/components/ui/button-icon/UiButtonIcon.vue'
import UiCard from '@core/components/ui/card/UiCard.vue'
import UiChip from '@core/components/ui/chip/UiChip.vue'
import UiInfo from '@core/components/ui/info/UiInfo.vue'
import UiLink from '@core/components/ui/link/UiLink.vue'
import UiTag from '@core/components/ui/tag/UiTag.vue'
import UiTagsList from '@core/components/ui/tag/UiTagsList.vue'
import UiTitle from '@core/components/ui/title/UiTitle.vue'
import { vTooltip } from '@core/directives/tooltip.directive.ts'
import { useFormSelect } from '@core/packages/form-select'
import { useOverlay } from '@core/packages/overlay/use-overlay.ts'
import { VM_POWER_STATE } from '@vates/types'
import { computed, ref, watch } from 'vue'
import { I18nT, useI18n } from 'vue-i18n'

// the VM page's Firewall tab, once its pool is known (a direct link can
// get the VM before the pool collection)
const { vm, pool } = defineProps<{
  vm: FrontXoVm
  pool: FrontXoPool
}>()

const { t, te, locale } = useI18n()

// what the hosts enforce for this VM: the published document, never the
// draft
const {
  publishedPolicy,
  publishedDocument,
  isPublishedPolicyReady,
  hasPublishedPolicyError,
  reloadPublishedPolicy,
  hasDraft,
  hosts,
  hostOf,
  areHostsReady,
} = useVdfPolicy(() => pool)

// vdf#141: its quarantine lifted outside this XO, not resolved since
const quarantineLifted = computed(() =>
  (publishedPolicy.value?.quarantineLifted ?? []).filter(change => change.object.id === vm.id)
)

const tierLabel = useVdfTierLabel()

// as the agent names it (a tier name or a number)
const tierText = (tier: string) => (tier === '' ? '?' : tierLabel(reportedTierValue(tier)))

// the policies that newly put it under a default drop (vdf#47), as the
// hosts report them (the one running it)
const vmJoined = computed(() =>
  joinedVms(hosts.value.map(({ host, status }) => ({ name: host.name_label, status }))).entries.filter(
    entry => entry.vm === vm.id
  )
)

const membership = useVdfMembership()

// vdf#141: the group tags it did not inherit from its source and still
// lacks, as the pool's history keeps them
const { history } = useVdfHistory({}, () => pool.id)

const notInherited = computed(() => notInheritedTagsOf(history.value?.tagChanges ?? [], vm))

// a trace, in the drawer: the page stays
const { openTrace } = useVdfTraceDrawer()

const { setTags, removeVmFromGroup, isUpdatingTags, tagError } = membership

const { vifs } = useXoVifCollection()

const { networks, getNetworkById } = useXoNetworkCollection()

const isQuarantined = computed(() => isVmQuarantined(vm))

const isRunning = computed(() => vm.power_state === VM_POWER_STATE.RUNNING)

const { interfacesOf, netTagsOfInterfaces } = useVdfInterfaces()

// its interfaces' network tags: a group on networks alone selects it by
// them (vdf#98)
const ifaceNetTags = computed(() => netTagsOfInterfaces(vm))

const appliedPolicies = computed(() =>
  effectiveTiers(vm.tags, publishedDocument.value, ifaceNetTags.value).flatMap(tier => tier.policies)
)

// "protected by network policy X" (vdf#98): what applies to it because
// an interface is on a network, without any VM tag
const networkPolicies = computed(() =>
  appliedPolicies.value
    .filter(policy => isNetworksOnly(publishedDocument.value.groups[policy.appliedTo]))
    .map(policy => ({
      name: policy.name,
      text: t(isMonitored(policy) ? 'firewall:vm:network-policy:monitor' : 'firewall:vm:network-policy', {
        policy: displayName(policy.name),
        networks: new Intl.ListFormat(locale.value, { type: 'conjunction' }).format(
          groupNetworks(publishedDocument.value.groups[policy.appliedTo]).map(networkTagLabel)
        ),
      }),
    }))
)

// enforced: what protects it; monitored: what records what it would drop
const policyNames = computed(() =>
  appliedPolicies.value.filter(policy => !isMonitored(policy)).map(policy => displayName(policy.name))
)

const monitoredNames = computed(() => appliedPolicies.value.filter(isMonitored).map(policy => displayName(policy.name)))

// monitored policies an enforced one decides first for on this VM (vdf#86):
// their report stays empty for it
const { shadowsIn, shadowText } = useVdfMonitorShadows()

const shadowNotes = computed(() => {
  const notes: Record<string, string[]> = {}

  for (const shadow of shadowsIn(publishedDocument.value, [{ vm }])) {
    notes[shadow.policy] = [...(notes[shadow.policy] ?? []), shadowText(shadow)]
  }

  return notes
})

// enforcement happens on the host the VM runs on only (#37)
const host = computed(() => (isRunning.value ? hostOf(vm) : undefined))

const protection = computed(() =>
  vmProtection({
    quarantined: isQuarantined.value,
    running: isRunning.value,
    policyCount: policyNames.value.length,
    monitoredCount: monitoredNames.value.length,
    hostState: host.value?.state ?? 'unknown',
  })
)

const STATUS_ACCENTS: Record<VdfVmProtection, 'success' | 'info' | 'warning' | 'danger'> = {
  protected: 'success',
  outdated: 'warning',
  exposed: 'danger',
  'protected-when-running': 'info',
  monitored: 'info',
  unprotected: 'warning',
  quarantined: 'danger',
  'quarantine-not-enforced': 'danger',
}

const formatList = (items: string[]) => new Intl.ListFormat(locale.value, { type: 'conjunction' }).format(items)

const statusDetail = computed(() => {
  const names = protection.value === 'monitored' ? monitoredNames.value : policyNames.value
  const params = {
    n: names.length,
    policies: formatList(names),
    host: host.value?.host.name_label ?? vm.$container,
  }

  // the host can't enforce what applies: say why, and what to do there
  if (
    protection.value === 'exposed' ||
    protection.value === 'outdated' ||
    protection.value === 'quarantine-not-enforced'
  ) {
    const state = host.value?.state ?? 'unknown'
    const hint = te(`firewall:host-state:${state}:hint`) ? `. ${t(`firewall:host-state:${state}:hint`)}` : '.'

    // a stale agent's flows stay: only what changed since it stopped isn't enforced
    const key = `firewall:vm:status:${protection.value}:detail${state === 'stale' && protection.value !== 'outdated' ? ':stale' : ''}`

    return `${t(key, params)} ${t(`firewall:host-state:${state}`)}${hint}`
  }

  return t(`firewall:vm:status:${protection.value}:detail`, params)
})

// UNTRUSTED MEMBERS (vdf#41): the VM, or the peers its enforced policies
// allow or drop, with addresses their guests choose (an interface not
// locked, one XAPI can't lock while an SDN controller is registered, or a
// VDF lock its host's agent doesn't enforce)

const { untrustedInPolicy, isVmUntrusted } = useVdfUntrustedMembers(() => vm.$pool, publishedDocument)

const untrustedMembers = computed(() => {
  if (protection.value !== 'protected' && protection.value !== 'outdated' && protection.value !== 'exposed') {
    return []
  }

  const peers = appliedPolicies.value
    .filter(policy => !isMonitored(policy))
    .flatMap(policy => untrustedInPolicy(policy, { peersOnly: true }))

  return [...new Set([...(isVmUntrusted(vm) ? [vm.name_label] : []), ...peers])].sort((a, b) => a.localeCompare(b))
})

// TRAFFIC RULES (vdf#40): XO's SDN controller writes them in table 0 above
// VDF's flows, so for what they match they decide first; the hosts' agents
// report the guarded VIFs they shadow

const { rulesOfVm, ruleText, statusOf } = useVdfTrafficRules()

const vmTrafficRules = computed(() => rulesOfVm(vm))

const shadowed = computed(() => shadowedVifs(hosts.value))

const vmShadows = computed(() => [...shadowed.value.values()].filter(shadow => shadow.vm === vm.id))

// VDF decides for its interfaces (it protects or quarantines it)
const isGuarded = computed(() => protection.value !== 'unprotected' && protection.value !== 'monitored')

// the Traffic Rules card when the page shows it, else the pool's tab
const trafficRulesRoute = computed(() =>
  isGuarded.value && vmTrafficRules.value.length > 0
    ? { hash: '#vdf-traffic-rules' }
    : { name: '/pool/[id]/traffic-rules' as const, params: { id: pool.id } }
)

const bypassedInfo = computed(() =>
  t('firewall:vm:bypassed:info', {
    allows: vmShadows.value.reduce((sum, shadow) => sum + shadow.allows, 0),
    drops: vmShadows.value.reduce((sum, shadow) => sum + shadow.drops, 0),
    sample: vmShadows.value[0]?.sample ?? '',
  })
)

// the agent of the VM's host puts VDF's flows above Traffic Rules (vdf#40),
// and a Traffic Rule of any priority after them (vdf#114)
const isAboveTrafficRules = computed(() => host.value?.status?.aboveTrafficRules === true)
const isAnyPriority = computed(() => host.value?.status?.trafficRulesAnyPriority === true)

// GROUPS: membership is tags, written at once (no draft), after a
// confirmation that says what changes

// the pool's own groups first, then the global ones ("app · global": a
// global group can share its name with the pool's own)
const vmGroups = computed(() =>
  vmGroupNames(vm.tags, publishedDocument.value)
    .map(name => ({
      name,
      label: isGlobalName(name) ? t('firewall:global-name', { name: displayName(name) }) : name,
      isGlobal: isGlobalName(name),
    }))
    .sort(
      (groupA, groupB) => Number(groupA.isGlobal) - Number(groupB.isGlobal) || groupA.label.localeCompare(groupB.label)
    )
)

// published groups only: hosts don't know the draft's
const joinableGroups = computed(() =>
  Object.entries(publishedDocument.value.groups)
    .filter(([name, group]) => (group.tags ?? []).length > 0 && !vmGroups.value.some(vmGroup => vmGroup.name === name))
    .map(([name, group]) => ({
      name,
      // a global group and the pool's own can share a name: "app (global)"
      label: t('firewall:vm:group-option', {
        group: isGlobalName(name) ? t('firewall:global-name', { name: displayName(name) }) : name,
        tags: formatList(group.tags ?? []),
      }),
    }))
    .sort(
      (groupA, groupB) =>
        Number(isGlobalName(groupA.name)) - Number(isGlobalName(groupB.name)) ||
        groupA.label.localeCompare(groupB.label)
    )
)

const groupToJoin = ref('')

// joining or leaving a group takes `membership` on the pool's firewall
const { lockReason } = useVdfFirewallRights(() => pool.id)

const { tagUpdateLock } = useVdfTagPrivileges()

const membershipLock = computed(() => lockReason('membership') ?? tagUpdateLock(vm))

const { id: joinSelectId } = useFormSelect(joinableGroups, {
  model: groupToJoin,
  placeholder: t('firewall:vm:join-group:placeholder'),
  searchable: true,
  disabled: computed(() => isUpdatingTags.value || membershipLock.value !== undefined),
  option: { id: 'name', value: 'name', label: 'label' },
})

const { open: openJoin } = useOverlay({
  component: () => import('@/modules/vdf/components/vm/VdfJoinGroupModal.vue'),
  events: { onConfirm: true, onCancel: true },
})

async function joinGroup(name: string) {
  const group = publishedDocument.value.groups[name]

  if (group === undefined) {
    return
  }

  const response = await openJoin({
    props: {
      vmName: vm.name_label,
      groupName: displayName(name),
      tags: group.tags ?? [],
      protectedBy: groupUsage(publishedDocument.value, name).appliedTo.map(displayName),
      // vdf#40: those that keep deciding first once the VM is protected
      trafficRules: vmTrafficRules.value.filter(item =>
        TRAFFIC_RULE_DECIDES_FIRST.includes(
          statusOf(item, shadowed.value, isAboveTrafficRules.value, isAnyPriority.value)
        )
      ).length,
      monitorBlind: shadowsIn(publishedDocument.value, [
        { vm, tags: [...new Set([...vm.tags, ...(group.tags ?? [])])] },
      ])
        .filter(shadow => publishedDocument.value.policies.some(p => p.name === shadow.policy && p.appliedTo === name))
        .map(shadowText),
    },
  })

  if (response.event === 'onConfirm') {
    try {
      await setTags([vm], group.tags ?? [], true)
    } catch {
      // shown through tagError
    }
  }
}

// picking a group asks to join it, and the select goes back to its
// placeholder whatever the answer
watch(groupToJoin, async name => {
  if (name === '') {
    return
  }

  await joinGroup(name)
  groupToJoin.value = ''
})

function leaveGroup(name: string) {
  const group = publishedDocument.value.groups[name]

  if (group !== undefined) {
    return removeVmFromGroup(vm, group, { name, document: publishedDocument.value })
  }
}

// INTERFACES

// the enforced policies on an interface (or those in monitor mode): those
// whose group has no networks, or one its network carries (vdf#36)
function interfacePolicies(vif: FrontXoVif, monitored = false) {
  const netTags = getNetworkById(vif.$network)?.tags ?? []
  const selects = (group: VdfGroup | undefined) =>
    isNetworksOnly(group) ? selectsByNetwork(group, netTags) : isOnNetworks(netTags, groupNetworks(group))

  return appliedPolicies.value
    .filter(policy => isMonitored(policy) === monitored && selects(publishedDocument.value.groups[policy.appliedTo]))
    .map(policy => displayName(policy.name))
}

// the chips show what the groups they name are (their networks)
provideVdfGroups(() => publishedDocument.value.groups)

const vmVifs = computed(() =>
  vifs.value.filter(vif => vif.$VM === vm.id).sort((vifA, vifB) => Number(vifA.device) - Number(vifB.device))
)

// HOST ERRORS: a host in error still enforces the document, on its other
// bridges at least. What concerns the VM: the errors of its networks'
// bridges, those of no bridge (the host's), and its policies the host
// doesn't realize, with why

const bridgesOf = (vifs: FrontXoVif[]) =>
  new Set(vifs.map(vif => getNetworkById(vif.$network)?.bridge).filter(bridge => bridge !== undefined))

const vmBridges = computed(() => bridgesOf(vmVifs.value))
const attachedBridges = computed(() => bridgesOf(vmVifs.value.filter(vif => vif.attached)))

const poolBridges = computed(
  () => new Set(networks.value.filter(network => network.$pool === vm.$pool).map(network => network.bridge))
)

const hostProblems = computed(() => {
  if (host.value?.state !== 'error' || protection.value !== 'protected') {
    return []
  }

  const status = host.value.status
  // The bridge-wide admission report says nothing about this VM's policies.
  const errors = errorsExceptAlarms(status, 'admission').filter(error => {
    const bridge = error.split(': ', 1)[0]

    return vmBridges.value.has(bridge) || !poolBridges.value.has(bridge)
  })
  const unrealized = (status?.policies ?? [])
    .filter(policy => !policy.realized && policyNames.value.includes(displayName(policy.name)))
    .map(policy =>
      t('firewall:vm:host-errors:unrealized', { policy: displayName(policy.name), reason: policy.reason ?? '' })
    )

  return [...new Set([...unrealized, ...errors])]
})

// a bridge of the VM's tampered with: its policy may have been bypassed
const isTampered = computed(
  () =>
    hostProblems.value.length > 0 &&
    (host.value?.status?.alarms ?? []).some(alarm => alarm.kind === 'tamper' && vmBridges.value.has(alarm.bridge))
)

const statusAccent = computed(() =>
  isTampered.value ? 'danger' : hostProblems.value.length > 0 ? 'warning' : STATUS_ACCENTS[protection.value]
)

// QUARANTINE: the same confirmation as the VM's header menu and the Live
// tables.

const { quarantineAction } = useVdfQuarantine(() => pool.id)
const quarantine = computed(() => quarantineAction(vm))

// LOCKING: an interface locked to the addresses its guest reports, after
// a confirmation (vdf#15); with VDF where XAPI refuses, and unlocked from
// here then (vdf#41)

const { confirmLock } = useVdfLock()

// UNTRUSTED MEMBERS, locked at once: the unlocked interfaces of the
// running VMs of this pool the warning names (this VM, its policies'
// peers), in one confirmation (a VDF lock not enforced is locked already)

const { vms } = useXoVmCollection()

const { lockHostOf, vdfLockUnavailableFor } = useVdfVifLocks()

const untrustedTargets = computed(() => {
  const names = new Set(untrustedMembers.value)

  return vms.value
    .filter(
      other => other.$pool === vm.$pool && other.power_state === VM_POWER_STATE.RUNNING && names.has(other.name_label)
    )
    .flatMap(other =>
      interfacesOf(other)
        .filter(iface => iface.lock === 'unlocked')
        .map(iface =>
          lockTarget(iface.vif, {
            vmName: other.name_label,
            network: iface.network,
            proposal: lockProposal(reportedAddresses(iface.vif, other.addresses), iface.vif.MAC),
            lock: iface.lock,
            vdfUnavailable: vdfLockUnavailableFor(other),
            hostName: lockHostOf(other)?.host.name_label,
          })
        )
    )
})

function lockUntrusted() {
  void confirmLock(untrustedTargets.value, { group: t('firewall:untrusted:members') })
}

const { confirmUnlock } = useVdfUnlock()
</script>

<style lang="postcss" scoped>
.vm-firewall-state {
  margin: 0.8rem;
}

.vm-firewall {
  display: flex;
  flex-direction: column;
  gap: 0.8rem;
  margin: 0.8rem;

  .traffic-rule {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 0.4rem 0.8rem;
  }

  .status-title {
    display: inline-flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 0.4rem 0.8rem;
  }

  .state-detail {
    display: flex;
    flex-direction: column;
    align-items: flex-start;
    gap: 0.8rem;
  }

  .host-problems {
    display: flex;
    flex-direction: column;
    gap: 0.4rem;
    padding-inline-start: 1.6rem;
    overflow-wrap: anywhere;
  }

  .status {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 1.6rem;
  }

  .status-alert {
    flex: 1 1 24rem;
    min-width: 0;
  }

  .status-actions {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 0.8rem;
  }

  .chip {
    display: inline-flex;
    align-items: center;
    gap: 0.4rem;
  }

  .links {
    display: flex;
    flex-wrap: wrap;
    gap: 0.8rem 1.6rem;
  }

  .interface + .interface {
    padding-block-start: 1.6rem;
    border-block-start: 0.1rem solid var(--color-neutral-border);
  }

  .secondary {
    color: var(--color-neutral-txt-secondary);
  }
}
</style>
