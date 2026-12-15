<template>
  <VtsContentSidePanel class="vdis">
    <UiCard class="container">
      <VdisTable :vdis :from-context="VDI_PAGE_CONTEXT.SR" :busy="!areVdisReady" :error="hasVdiFetchError">
        <template #title-actions>
          <VtsResponsiveMenu :title="t('action:add')" placement="bottom-end">
            <template #trigger="{ open, bindings }">
              <UiDropdownButton
                v-bind="bindings"
                variant="primary"
                size="medium"
                icon="action:add"
                @click="open($event)"
              >
                {{ t('action:add') }}
              </UiDropdownButton>
            </template>
            <VdiCreateOrImportButton :target />
          </VtsResponsiveMenu>
        </template>
      </VdisTable>
    </UiCard>
    <template #panel>
      <VdiSidePanel :vdi="selectedVdi" :from-context="VDI_PAGE_CONTEXT.SR" @close="selectedVdi = undefined" />
    </template>
  </VtsContentSidePanel>
</template>

<script lang="ts" setup>
import type { FrontXoHost } from '@/modules/host/remote-resources/use-xo-host-collection.ts'
import type { FrontXoSr } from '@/modules/storage-repository/remote-resources/use-xo-sr-collection.ts'
import { parseSrScopeQuery } from '@/modules/storage-repository/utils/sr-scope.util.ts'
import VdiCreateOrImportButton from '@/modules/vdi/components/actions/create-or-import/VdiCreateOrImportButton.vue'
import VdiSidePanel from '@/modules/vdi/components/list/panel/VdiSidePanel.vue'
import VdisTable from '@/modules/vdi/components/list/VdisTable.vue'
import { type FrontXoVdi, useXoVdiCollection } from '@/modules/vdi/remote-resources/use-xo-vdi-collection.ts'
import type { VdiTarget } from '@/modules/vdi/utils/vdi-target.util.ts'
import { VDI_PAGE_CONTEXT } from '@/shared/constants.ts'
import VtsContentSidePanel from '@core/components/layout/VtsContentSidePanel.vue'
import VtsResponsiveMenu from '@core/components/menu/VtsResponsiveMenu.vue'
import UiCard from '@core/components/ui/card/UiCard.vue'
import UiDropdownButton from '@core/components/ui/dropdown-button/UiDropdownButton.vue'
import { useRouteQuery } from '@core/composables/route-query.composable.ts'
import { SR_SCOPE_TYPE } from '@core/types/storage-repository.type.ts'
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import { useRoute } from 'vue-router'

const { sr } = defineProps<{
  sr: FrontXoSr
}>()

const { t } = useI18n()

const route = useRoute<'/sr/[id]/vdis'>()

// Reached from a host, the page only offers the SRs that host can use
const target = computed<VdiTarget>(() => {
  const scope = parseSrScopeQuery(route.query)

  return scope.type === SR_SCOPE_TYPE.HOST ? { sr, hostId: scope.hostId as FrontXoHost['id'] } : { sr }
})

const { useGetVdisByIds, areVdisReady, hasVdiFetchError } = useXoVdiCollection()

const vdis = useGetVdisByIds(() => sr.VDIs as FrontXoVdi['id'][])

const selectedVdi = useRouteQuery<FrontXoVdi | undefined>('id', {
  toData: id => vdis.value.find(vdi => vdi.id === id),
  toQuery: vdi => vdi?.id ?? '',
})
</script>

<style scoped lang="postcss">
.vdis {
  .container {
    height: fit-content;
    gap: 4rem;
    margin: 0.8rem;
  }
}
</style>
