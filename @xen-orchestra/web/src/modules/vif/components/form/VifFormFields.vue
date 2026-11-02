<template>
  <div class="vif-form-fields">
    <div class="row">
      <VifNetworkSelect v-bind="networkSelectBindings">
        <template #option="{ option }">
          <VtsOption :option>
            <span class="network-select-option">
              <VtsIcon :name="option.properties.icon" size="medium" />
              {{ option.properties.label }}
            </span>
          </VtsOption>
        </template>
      </VifNetworkSelect>
      <VifMacInput v-bind="macInputBindings" />
    </div>
    <div class="row">
      <VifRateLimitInput v-bind="rateLimitInputBindings" />
      <VifAllowedIpsTextarea v-bind="allowedIpsTextareaBindings" />
    </div>
    <div class="tx-checksumming">
      <VifTxChecksummingCheckbox v-bind="txChecksummingCheckboxBindings" />
    </div>
  </div>
</template>

<script setup lang="ts">
import VifAllowedIpsTextarea from '@/modules/vif/components/form/inputs/VifAllowedIpsTextarea.vue'
import VifMacInput from '@/modules/vif/components/form/inputs/VifMacInput.vue'
import VifNetworkSelect from '@/modules/vif/components/form/inputs/VifNetworkSelect.vue'
import VifRateLimitInput from '@/modules/vif/components/form/inputs/VifRateLimitInput.vue'
import VifTxChecksummingCheckbox from '@/modules/vif/components/form/inputs/VifTxChecksummingCheckbox.vue'
import type { VifForm } from '@/modules/vif/form/use-vif-form-base.ts'
import VtsIcon from '@core/components/icon/VtsIcon.vue'
import VtsOption from '@core/components/select/VtsOption.vue'

defineProps<{
  networkSelectBindings: VifForm['networkSelectBindings']['value']
  macInputBindings: VifForm['macInputBindings']['value']
  rateLimitInputBindings: VifForm['rateLimitInputBindings']['value']
  allowedIpsTextareaBindings: VifForm['allowedIpsTextareaBindings']['value']
  txChecksummingCheckboxBindings: VifForm['txChecksummingCheckboxBindings']['value']
}>()
</script>

<style lang="postcss" scoped>
.vif-form-fields {
  .row {
    display: flex;
    align-items: start;
    flex-direction: column;
    gap: 2.4rem;

    & > * {
      width: 100%;
      min-width: 0;
    }

    .network-select-option {
      display: flex;
      align-items: center;
      gap: 0.8rem;
    }

    @media (--medium-or-large) {
      flex-direction: row;
    }

    &:not(:first-child) {
      margin-block-start: 2.4rem;
    }
  }

  .tx-checksumming {
    margin-block-start: 2.4rem;
  }
}
</style>
