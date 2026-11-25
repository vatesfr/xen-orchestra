<template>
  <UiPanelCard>
    <UiPanelCardTitle :label="t('general')" size="medium" />
    <VtsCardRowList>
      <VtsCardRowKeyValue>
        <template #key>{{ t('name') }}</template>
        <template #value>{{ proxy.name }}</template>
        <template #addons>
          <VtsCopyButton :value="proxy.name" />
        </template>
      </VtsCardRowKeyValue>
      <VtsCardRowKeyValue>
        <template #key>{{ t('id') }}</template>
        <template #value>
          <VtsCodeSnippet :content="proxy.id" copy />
        </template>
      </VtsCardRowKeyValue>
      <VtsCardRowKeyValue>
        <template #key>{{ t('address') }}</template>
        <template #value>{{ proxy.address ?? t('vm-ip-address-no-address-set') }}</template>
        <template v-if="proxy.address" #addons>
          <VtsCopyButton :value="proxy.address" />
        </template>
      </VtsCardRowKeyValue>
      <VtsCardRowKeyValue>
        <template #key>{{ t('vm') }}</template>
        <template v-if="proxy.vmUuid === undefined" #value>{{ t('no-vm') }}</template>
        <template v-else-if="vm" #value>
          <UiLink
            size="small"
            :icon="vmIcon"
            :icon-tooltip="vmIconTooltip"
            :to="{ name: '/vm/[id]/dashboard', params: { id: vm.id } }"
          >
            {{ vm.name_label }}
          </UiLink>
        </template>
        <template v-else #value>{{ t('unknown') }}</template>
        <template v-if="vm" #addons>
          <VtsCopyButton :value="vm.name_label" />
        </template>
      </VtsCardRowKeyValue>
      <VtsCardRowKeyValue>
        <template #key>{{ t('version') }}</template>
        <template #value>{{ proxy.version ?? t('unknown') }}</template>
        <template v-if="proxy.version" #addons>
          <VtsCopyButton :value="proxy.version" />
        </template>
      </VtsCardRowKeyValue>
    </VtsCardRowList>
  </UiPanelCard>
</template>

<script lang="ts" setup>
import type { FrontXoProxy } from '@/modules/proxy/remote-resources/use-xo-proxy-collection.ts'
import { useXoVmOperationLabel } from '@/modules/vm/composables/xo-vm-operation-label.composable.ts'
import { useXoVmCollection } from '@/modules/vm/remote-resources/use-xo-vm-collection.ts'
import { getVmIcon } from '@/modules/vm/utils/xo-vm.util.ts'
import VtsCardRowKeyValue from '@core/components/card/VtsCardRowKeyValue.vue'
import VtsCardRowList from '@core/components/card/VtsCardRowList.vue'
import VtsCodeSnippet from '@core/components/code-snippet/VtsCodeSnippet.vue'
import VtsCopyButton from '@core/components/copy-button/VtsCopyButton.vue'
import UiLink from '@core/components/ui/link/UiLink.vue'
import UiPanelCard from '@core/components/ui/panel-card/UiPanelCard.vue'
import UiPanelCardTitle from '@core/components/ui/panel-card-title/UiPanelCardTitle.vue'
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'

const { proxy } = defineProps<{
  proxy: FrontXoProxy
}>()

const { t } = useI18n()

const { useGetVmById } = useXoVmCollection()

const { getVmIconTooltip } = useXoVmOperationLabel()

const vm = useGetVmById(() => proxy.vmUuid)

const vmIcon = computed(() => getVmIcon(vm.value))

const vmIconTooltip = computed(() => getVmIconTooltip(vm.value))
</script>
