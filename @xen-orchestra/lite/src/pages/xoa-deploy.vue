<template>
  <TitleBar icon="fa:download">{{ t('action:deploy-xoa') }}</TitleBar>
  <div class="scroll-container">
    <div v-if="isDeployStarted" class="status">
      <div class="title">
        <img src="@/assets/xo.svg" width="450" alt="Xen Orchestra" />
        <h2 v-if="isDeploying" class="typo-h1">{{ t('xoa-deploy') }}</h2>
      </div>

      <!-- Error -->
      <template v-if="error !== undefined">
        <div class="error">
          <h2>{{ t('xoa-deploy-failed!') }}</h2>
          <VtsIcon name="status:danger-circle" size="medium" />
        </div>
        <div class="error-log">
          <UiLogEntryViewer :label="t('check-errors:')" :content="error" accent="danger" size="medium" />
        </div>
        <UiButton size="medium" accent="brand" variant="primary" left-icon="fa:download" @click="resetValues()">
          {{ t('xoa-deploy-retry') }}
        </UiButton>
      </template>

      <!-- No IP address -->
      <template v-else-if="isIpAddressMissing">
        <div class="no-ip-address">
          <h2>{{ t('xoa-deploy-no-ip-address') }}</h2>
          <VtsIcon name="status:warning-circle" size="medium" />
          <p>{{ t('xoa-deploy-no-ip-address-description') }}</p>
        </div>
        <VtsButtonGroup>
          <UiButton
            size="medium"
            accent="danger"
            variant="secondary"
            left-icon="fa:trash"
            :busy="isCancelling"
            @click="deleteXoaVm()"
          >
            {{ t('action:delete-n-vms', { n: 1 }) }}
          </UiButton>
          <UiButton
            size="medium"
            accent="brand"
            variant="primary"
            left-icon="fa:arrow-up-right-from-square"
            :disabled="xoaVm === undefined || isCancelling"
            @click="openXoaConsole()"
          >
            {{ t('action:open-console-in-new-tab') }}
          </UiButton>
        </VtsButtonGroup>
      </template>

      <!-- Success -->
      <template v-else-if="url !== undefined">
        <div>
          <h2>{{ t('xoa-deploy-successful!') }}</h2>
          <VtsIcon name="status:success-circle" size="medium" />
        </div>
        <UiButton
          size="medium"
          accent="brand"
          variant="primary"
          left-icon="fa:arrow-up-right-from-square"
          @click="openXoa"
        >
          {{ t('access-xoa') }}
        </UiButton>
      </template>

      <!-- Deploying -->
      <template v-else>
        <p class="typo-body-regular deploy-status">
          {{ isCancelling ? t('deploy-xoa-status:cancelling') : status }}
        </p>
        <UiProgressBar
          v-if="importProgress !== undefined"
          class="import-progress"
          accent="info"
          :fill-width="`${importProgress}%`"
          :legend="{ label: t('progress'), value: `${importProgress}%` }"
        />
        <UiInfo accent="warning" size="small">{{ t('keep-page-open') }}</UiInfo>
        <UiButton
          size="medium"
          :disabled="vmRef === undefined || isCancelling"
          accent="danger"
          variant="secondary"
          @click="cancel()"
        >
          {{ t('cancel') }}
        </UiButton>
      </template>
    </div>

    <div v-else-if="uiStore.isSmall" class="not-available">
      <p>{{ t('deploy-xoa-available-on-desktop') }}</p>
    </div>

    <div v-else class="card-view">
      <UiCard>
        <form @submit.prevent="deploy">
          <FormSection :label="t('configuration')">
            <div class="row">
              <VtsInputWrapper :label="t('storage')" :message="t('n-gb-required', { n: REQUIRED_GB })">
                <VtsSelect :id="srSelectId" accent="neutral" />
              </VtsInputWrapper>
            </div>
            <div class="row">
              <VtsInputWrapper :label="t('network')">
                <VtsSelect :id="networkSelectId" accent="neutral" />
              </VtsInputWrapper>
              <VtsInputWrapper
                :label="t('deploy-xoa-custom-ntp-servers')"
                learn-more-url="https://docs.xen-orchestra.com/xoa#setting-a-custom-ntp-server"
              >
                <FormInput v-model="ntp" placeholder="xxx.xxx.xxx.xxx" />
              </VtsInputWrapper>
            </div>
            <div class="row">
              <VtsInputWrapper>
                <UiRadioButtonGroup accent="brand" gap="wide">
                  <UiRadioButton v-model="ipStrategy" accent="brand" value="static">
                    {{ t('static-ip') }}
                  </UiRadioButton>
                  <UiRadioButton v-model="ipStrategy" accent="brand" value="dhcp">
                    {{ t('dhcp') }}
                  </UiRadioButton>
                </UiRadioButtonGroup>
              </VtsInputWrapper>
            </div>
            <div class="row">
              <VtsInputWrapper
                :label="t('xoa-ip')"
                learn-more-url="https://docs.xen-orchestra.com/xoa#network-configuration"
                :disabled-reason="staticIpDisabledReason"
              >
                <FormInput v-model="ip" :disabled="!requireIpConf" placeholder="xxx.xxx.xxx.xxx" />
              </VtsInputWrapper>
              <VtsInputWrapper
                :label="t('netmask')"
                learn-more-url="https://docs.xen-orchestra.com/xoa#network-configuration"
                :disabled-reason="staticIpDisabledReason"
              >
                <FormInput v-model="netmask" :disabled="!requireIpConf" placeholder="255.255.255.0" />
              </VtsInputWrapper>
            </div>
            <div class="row">
              <VtsInputWrapper
                :label="t('dns')"
                learn-more-url="https://docs.xen-orchestra.com/xoa#network-configuration"
                :disabled-reason="staticIpDisabledReason"
              >
                <FormInput v-model="dns" :disabled="!requireIpConf" placeholder="8.8.8.8" />
              </VtsInputWrapper>
              <VtsInputWrapper
                :label="t('gateway')"
                learn-more-url="https://docs.xen-orchestra.com/xoa#network-configuration"
                :disabled-reason="staticIpDisabledReason"
              >
                <FormInput v-model="gateway" :disabled="!requireIpConf" placeholder="xxx.xxx.xxx.xxx" />
              </VtsInputWrapper>
            </div>
          </FormSection>

          <FormSection :label="t('xoa-admin-account')">
            <div class="row">
              <VtsInputWrapper
                :label="t('admin-login')"
                learn-more-url="https://docs.xen-orchestra.com/xoa#default-xo-account"
              >
                <FormInput v-model="xoaUser" required placeholder="email@example.com" />
              </VtsInputWrapper>
            </div>
            <div class="row">
              <VtsInputWrapper
                :label="t('admin-password')"
                learn-more-url="https://docs.xen-orchestra.com/xoa#default-xo-account"
              >
                <FormInput v-model="xoaPwd" type="password" required :placeholder="t('password')" />
              </VtsInputWrapper>
              <VtsInputWrapper
                :label="t('admin-password-confirm')"
                learn-more-url="https://docs.xen-orchestra.com/xoa#default-xo-account"
              >
                <FormInput v-model="xoaPwdConfirm" type="password" required :placeholder="t('password')" />
              </VtsInputWrapper>
            </div>
          </FormSection>

          <FormSection :label="t('xoa-ssh-account')">
            <div class="row">
              <UiToggle v-model="enableSshAccount">{{ t('ssh-account') }}</UiToggle>
            </div>
            <div class="row">
              <VtsInputWrapper :label="t('ssh-login')">
                <UiInput model-value="xoa" accent="neutral" readonly />
              </VtsInputWrapper>
            </div>
            <div class="row">
              <VtsInputWrapper :label="t('ssh-password')" :disabled-reason="sshPasswordDisabledReason">
                <FormInput
                  v-model="sshPwd"
                  type="password"
                  :placeholder="t('password')"
                  :disabled="!enableSshAccount"
                  :required="enableSshAccount"
                />
              </VtsInputWrapper>
              <VtsInputWrapper :label="t('ssh-password-confirm')" :disabled-reason="sshPasswordDisabledReason">
                <FormInput
                  v-model="sshPwdConfirm"
                  type="password"
                  :placeholder="t('password')"
                  :disabled="!enableSshAccount"
                  :required="enableSshAccount"
                />
              </VtsInputWrapper>
            </div>
          </FormSection>

          <VtsButtonGroup>
            <UiButton size="medium" accent="brand" variant="secondary" @click="router.back()">
              {{ t('cancel') }}
            </UiButton>
            <UiButton size="medium" accent="brand" variant="primary" type="submit">
              {{ t('action:deploy') }}
            </UiButton>
          </VtsButtonGroup>
        </form>
      </UiCard>
    </div>
  </div>
</template>

<script lang="ts" setup>
import FormInput from '@/components/form/FormInput.vue'
import FormSection from '@/components/form/FormSection.vue'
import TitleBar from '@/components/TitleBar.vue'
import type { XenApiNetwork, XenApiSr, XenApiVm } from '@/libs/xen-api/xen-api.types.ts'
import { usePageTitleStore } from '@/stores/page-title.store.ts'
import { useNetworkStore } from '@/stores/xen-api/network.store.ts'
import { useSrStore } from '@/stores/xen-api/sr.store.ts'
import { useVmStore } from '@/stores/xen-api/vm.store.ts'
import { useXenApiStore } from '@/stores/xen-api.store.ts'
import VtsButtonGroup from '@core/components/button-group/VtsButtonGroup.vue'
import VtsIcon from '@core/components/icon/VtsIcon.vue'
import VtsInputWrapper from '@core/components/input-wrapper/VtsInputWrapper.vue'
import VtsSelect from '@core/components/select/VtsSelect.vue'
import UiButton from '@core/components/ui/button/UiButton.vue'
import UiCard from '@core/components/ui/card/UiCard.vue'
import UiInfo from '@core/components/ui/info/UiInfo.vue'
import UiInput from '@core/components/ui/input/UiInput.vue'
import UiLogEntryViewer from '@core/components/ui/log-entry-viewer/UiLogEntryViewer.vue'
import UiProgressBar from '@core/components/ui/progress-bar/UiProgressBar.vue'
import UiRadioButton from '@core/components/ui/radio-button/UiRadioButton.vue'
import UiRadioButtonGroup from '@core/components/ui/radio-button-group/UiRadioButtonGroup.vue'
import UiToggle from '@core/components/ui/toggle/UiToggle.vue'
import { useDeleteModal } from '@core/composables/modals/use-delete-modal.ts'
import { useFormSelect } from '@core/packages/form-select'
import { useOverlay } from '@core/packages/overlay/use-overlay.ts'
import { useUiStore } from '@core/stores/ui.store.ts'
import { noop } from '@vueuse/core'
import { logicNot } from '@vueuse/math'
import { defer, type Defer } from 'golike-defer'
import { computed, onUnmounted, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { onBeforeRouteLeave, useRouter } from 'vue-router'

const REQUIRED_GB = 20

const { t } = useI18n()
const router = useRouter()

usePageTitleStore().setTitle(() => t('action:deploy-xoa'))

const { open: openModal } = useOverlay({
  component: () => import('@/components/modals/InvalidFieldModal.vue'),
  events: {
    onClose: true,
  },
})

function openInvalidFieldModal(message: string) {
  return openModal({ props: { message } })
}

const uiStore = useUiStore()

const xapi = useXenApiStore().getXapi()

const { records: srs, isReady: isSrReady } = useSrStore().subscribe()
const filteredSrs = computed(() =>
  srs.value
    .filter(sr => sr.content_type !== 'iso' && sr.physical_size > 0)
    // Sort: shared first then largest free space first
    .sort((sr1, sr2) => {
      if (sr1.shared === sr2.shared) {
        return sr2.physical_size - sr2.physical_utilisation - (sr1.physical_size - sr1.physical_utilisation)
      } else {
        return sr1.shared ? -1 : 1
      }
    })
)

const { records: networks, isReady: isNetworkReady } = useNetworkStore().subscribe()
const filteredNetworks = computed(() =>
  [...networks.value].sort((network1, network2) => (network1.name_label < network2.name_label ? -1 : 1))
)

const isDeploying = ref(false)
const isDeployStarted = ref(false)
const isCancelling = ref(false)
const isIpAddressMissing = ref(false)
const status = ref<string | undefined>()
const importProgress = ref<number | undefined>()
const error = ref<string | undefined>()
const url = ref<string | undefined>()
const vmRef = ref<XenApiVm['$ref'] | undefined>()

const { getByOpaqueRef: getVmByOpaqueRef } = useVmStore().subscribe()
const xoaVm = computed(() => (vmRef.value === undefined ? undefined : getVmByOpaqueRef(vmRef.value)))

let abortDeploy: (() => Promise<void>) | undefined

const beforeWindowUnload = (event: BeforeUnloadEvent) => {
  event.preventDefault()
}

onBeforeRouteLeave(() => {
  if (isDeploying.value) {
    if (!window.confirm(t('do-you-really-want-to-leave-this-page?'))) {
      return false
    }

    window.removeEventListener('beforeunload', beforeWindowUnload)
    cancel()
    return true
  }
})

watch(
  isDeploying,
  isDeploying => {
    if (isDeploying) {
      window.addEventListener('beforeunload', beforeWindowUnload)
    } else {
      window.removeEventListener('beforeunload', beforeWindowUnload)
    }
  },
  { flush: 'sync' }
)

onUnmounted(() => {
  window.removeEventListener('beforeunload', beforeWindowUnload)
  if (isDeploying.value) {
    cancel()
  }
})

const resetValues = () => {
  isDeployStarted.value = false
  isDeploying.value = false
  isCancelling.value = false
  isIpAddressMissing.value = false
  status.value = undefined
  importProgress.value = undefined
  error.value = undefined
  url.value = undefined
  vmRef.value = undefined
}

const openXoa = () => {
  window.open(url.value, '_blank', 'noopener')
}

const openXoaConsole = () => {
  if (xoaVm.value === undefined) {
    return
  }

  const { href } = router.resolve({ name: '/vm/[uuid]/console', params: { uuid: xoaVm.value.uuid } })
  window.open(href, '_blank')
}

const { open: openDeleteModal } = useDeleteModal()

const deleteXoaVm = () => {
  openDeleteModal({
    props: {
      accent: 'danger',
      subject: xoaVm.value?.name_label ?? t('xoa'),
      description: t('vm-delete-warning'),
      confirmLabel: t('action:delete-n-vms', { n: 1 }),
    },
    events: {
      onConfirm: cancel,
    },
  })
}

// SR SELECTOR

const { id: srSelectId, selectedValue: selectedSr } = useFormSelect(filteredSrs, {
  loading: logicNot(isSrReady),
  placeholder: t('action:select-storage'),
  option: {
    properties: sr => {
      const spaceLeft = computed(() => sr.physical_size - sr.physical_utilisation)
      return {
        spaceLeft,
        accent: computed(() => (spaceLeft.value < REQUIRED_GB * 1024 ** 3 ? 'warning' : 'normal')),
      }
    },
    id: sr => sr.uuid,
    label: (sr, { spaceLeft }) => {
      const gbLeft = t('n-gb-left', { n: Math.round(spaceLeft.value / 1024 ** 3) })
      return `${sr.name_label} - ${gbLeft}`
    },
  },
})

// NETWORK SELECTOR

const { id: networkSelectId, selectedValue: selectedNetwork } = useFormSelect(filteredNetworks, {
  loading: logicNot(isNetworkReady),
  searchable: true,
  placeholder: t('action:select-network'),
  option: {
    id: 'uuid',
    label: 'name_label',
  },
})

const ntp = ref('')
const ipStrategy = ref<'static' | 'dhcp'>('dhcp')
const requireIpConf = computed(() => ipStrategy.value === 'static')

const staticIpDisabledReason = computed(() => (requireIpConf.value ? undefined : t('only-available-with-static-ip')))

const ip = ref('')
const netmask = ref('')
const dns = ref('')
const gateway = ref('')
const xoaUser = ref('')
const xoaPwd = ref('')
const xoaPwdConfirm = ref('')
const enableSshAccount = ref(true)

const sshPasswordDisabledReason = computed(() =>
  enableSshAccount.value ? undefined : t('only-available-when-ssh-account-enabled')
)
const sshPwd = ref('')
const sshPwdConfirm = ref('')

const runDeploy = defer(async ($defer: Defer, signal: AbortSignal, sr: XenApiSr, network: XenApiNetwork) => {
  status.value = t('deploy-xoa-status:importing')
  importProgress.value = 0

  // no signal: on `task.cancel`, XAPI stops the download but the import task stays pending
  const [xoaVmRef] = await xapi.callAsync<XenApiVm['$ref'][]>(
    'VM.import',
    [
      'http://xoa.io/xva',
      sr.$ref,
      false, // full_restore
      false, // force
    ],
    {
      onProgress: progress => {
        importProgress.value = Math.round(progress * 100)
      },
    }
  )
  $defer.onFailure(() => xapi.vm.delete(xoaVmRef, { deleteDisks: true }))
  signal.throwIfAborted()

  importProgress.value = undefined
  vmRef.value = xoaVmRef
  status.value = t('deploy-xoa-status:configuring')

  const [vifRef] = await xapi.call<string[]>('VM.get_VIFs', [xoaVmRef])
  await xapi.call('VIF.destroy', [vifRef])
  signal.throwIfAborted()

  const [device] = await xapi.call<string[]>('VM.get_allowed_VIF_devices', [xoaVmRef])
  await xapi.call('VIF.create', [
    {
      device,
      MAC: '',
      MTU: network.MTU,
      network: network.$ref,
      other_config: {},
      qos_algorithm_params: {},
      qos_algorithm_type: '',
      VM: xoaVmRef,
    },
  ])
  signal.throwIfAborted()

  const promises = [
    xapi.call('VM.add_to_xenstore_data', [
      xoaVmRef,
      'vm-data/admin-account',
      JSON.stringify({ email: xoaUser.value, password: xoaPwd.value }),
    ]),
  ]

  if (ntp.value !== '') {
    promises.push(xapi.call('VM.add_to_xenstore_data', [xoaVmRef, 'vm-data/ntp', ntp.value]))
  }

  // TODO: add host to servers with session token?

  if (ipStrategy.value === 'static') {
    promises.push(
      xapi.call('VM.add_to_xenstore_data', [xoaVmRef, 'vm-data/ip', ip.value]),
      xapi.call('VM.add_to_xenstore_data', [xoaVmRef, 'vm-data/netmask', netmask.value]),
      xapi.call('VM.add_to_xenstore_data', [xoaVmRef, 'vm-data/gateway', gateway.value]),
      xapi.call('VM.add_to_xenstore_data', [xoaVmRef, 'vm-data/dns', dns.value])
    )
  }

  if (enableSshAccount.value) {
    promises.push(xapi.call('VM.add_to_xenstore_data', [xoaVmRef, 'vm-data/system-account-xoa-password', sshPwd.value]))
  }

  await Promise.all(promises)
  signal.throwIfAborted()

  status.value = t('deploy-xoa-status:starting')

  await xapi.callAsync(
    'VM.start',
    [
      xoaVmRef,
      false, // start_paused
      false, // force
    ],
    { signal }
  )
  signal.throwIfAborted()

  status.value = t('deploy-xoa-status:waiting')

  const metricsRef = await xapi.call('VM.get_guest_metrics', [xoaVmRef])
  let attempts = 120
  let networks: { '0/ip': string } | undefined
  await new Promise(resolve => setTimeout(resolve, 10e3)) // Sleep 10s
  do {
    await new Promise(resolve => setTimeout(resolve, 1e3)) // Sleep 1s
    networks = await xapi.call('VM_guest_metrics.get_networks', [metricsRef])
    signal.throwIfAborted()
  } while (networks?.['0/ip'] === undefined && --attempts > 0)

  if (networks?.['0/ip'] === undefined) {
    isIpAddressMissing.value = true
    return
  }

  await Promise.all(
    ['admin-account', 'dns', 'gateway', 'ip', 'netmask', 'xoa-updater-credentials'].map(key =>
      xapi.call('VM.remove_from_xenstore_data', [xoaVmRef, `vm-data/${key}`])
    )
  )
  signal.throwIfAborted()

  status.value = t('deploy-xoa-status:ready')

  // TODO: handle IPv6
  url.value = `https://${networks['0/ip']}`
})

async function deploy() {
  if (selectedSr.value === undefined || selectedNetwork.value === undefined) {
    // Should not happen
    console.error('SR or network is undefined')
    return
  }

  if (
    ipStrategy.value === 'static' &&
    (ip.value === '' || netmask.value === '' || dns.value === '' || gateway.value === '')
  ) {
    // Should not happen
    console.error('Missing IP config')
    return
  }

  if (xoaUser.value === '' || xoaPwd.value === '') {
    // Should not happen
    console.error('Missing XOA credentials')
    return
  }

  if (xoaPwd.value !== xoaPwdConfirm.value) {
    // TODO: use formal validation system
    openInvalidFieldModal(t('xoa-password-confirm-different'))
    return
  }

  if (enableSshAccount.value && sshPwd.value === '') {
    // Should not happen
    console.error('Missing XOA credentials')
    return
  }

  if (enableSshAccount.value && sshPwd.value !== sshPwdConfirm.value) {
    // TODO: use form validation system
    openInvalidFieldModal(t('xoa-ssh-password-confirm-different'))
    return
  }

  isDeployStarted.value = true
  isDeploying.value = true

  const abortController = new AbortController()
  const deployment = runDeploy(abortController.signal, selectedSr.value, selectedNetwork.value)

  abortDeploy = () => {
    abortController.abort()
    return deployment.then(noop, noop)
  }

  try {
    await deployment
  } catch (err: any) {
    if (!abortController.signal.aborted) {
      console.error(err)
      error.value = err?.message ?? err?.code ?? 'Unknown error'
    }
  } finally {
    isDeploying.value = false
  }
}

async function cancel() {
  if (isCancelling.value) {
    return
  }

  isCancelling.value = true

  try {
    if (isDeploying.value) {
      await abortDeploy?.()
    } else if (vmRef.value !== undefined) {
      await xapi.vm.delete(vmRef.value, { deleteDisks: true })
    }
  } catch (err) {
    console.error(err)
  } finally {
    resetValues()
  }
}
</script>

<style lang="postcss" scoped>
.scroll-container {
  flex: 1;
  min-height: 0;
  overflow-y: auto;
}

.card-view {
  flex-direction: column;
}

.row {
  width: 100%;
  display: flex;
  flex-wrap: wrap;
  column-gap: 10rem;
  margin-bottom: 2.4rem;

  & > div {
    flex: 1;
    max-width: calc(50% - 4rem);
  }
}

.input-container * {
  vertical-align: middle;
}

.not-available,
.status {
  display: flex;
  flex-direction: column;
  gap: 4rem;
  justify-content: center;
  align-items: center;
  min-height: 76.5vh;
  color: var(--color-brand-txt-base);
  padding: 5rem;
  margin: auto;

  h2 {
    margin-bottom: 1rem;
  }

  .error {
    text-align: center;
  }

  .no-ip-address {
    text-align: center;
    max-width: 60rem;
  }

  .title {
    display: flex;
    flex-direction: column;
    align-items: center;
  }

  .deploy-status {
    color: var(--color-neutral-txt-secondary);
  }

  .import-progress {
    width: 50rem;
  }

  * {
    max-width: 100%;
  }
}

.not-available {
  font-size: 2rem;
}

.status {
  color: var(--color-neutral-txt-primary);
}

.success {
  color: var(--color-success-txt-base);
}

.danger {
  color: var(--color-danger-txt-base);
}

.success,
.danger {
  &.ui-icon {
    font-size: 3rem;
  }
}

.error-log {
  width: 60rem;
}
</style>
