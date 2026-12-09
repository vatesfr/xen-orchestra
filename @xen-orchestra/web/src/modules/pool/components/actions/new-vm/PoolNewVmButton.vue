<template>
  <MenuItem
    v-if="isInMenu"
    accent="neutral"
    icon="action:add"
    class="typo-body-bold-small"
    :restricted="isNewVmRestricted"
    @click="goToNewVm()"
  >
    {{ t('new-vm') }}
  </MenuItem>
  <UiLink v-else class="link" size="medium" icon="action:add" :to="newVmRoute" :restricted="isNewVmRestricted">
    {{ t('new-vm') }}
  </UiLink>
</template>

<script lang="ts" setup>
import {
  type FrontXoPool,
  poolFields,
  useXoPoolCollection,
} from '@/modules/pool/remote-resources/use-xo-pool-collection.ts'
import { useCurrentUserPrivileges } from '@/modules/user/composables/use-current-user-privileges.composable.ts'
import MenuItem from '@core/components/menu/MenuItem.vue'
import UiLink from '@core/components/ui/link/UiLink.vue'
import { IK_IN_MENU } from '@core/utils/injection-keys.util.ts'
import { computed, inject } from 'vue'
import { useI18n } from 'vue-i18n'
import { useRouter } from 'vue-router'

const { poolId } = defineProps<{ poolId: FrontXoPool['id'] }>()

const { t } = useI18n()
const router = useRouter()

const isInMenu = inject(IK_IN_MENU, false)

const newVmRoute = computed(() => ({ name: '/vm/new' as const, query: { poolid: poolId } }))

const goToNewVm = () => router.push(newVmRoute.value)

const { maybeCan } = useCurrentUserPrivileges()

const { useGetPoolById } = useXoPoolCollection()

const pool = useGetPoolById(() => poolId)

const isNewVmRestricted = computed(() => {
  if (pool.value === undefined) {
    return !maybeCan({ resource: 'pool', action: 'create:vm', objects: { id: poolId }, knownFields: ['id'] })
  }

  return !maybeCan({ resource: 'pool', action: 'create:vm', objects: pool.value, knownFields: poolFields })
})
</script>

<style lang="postcss" scoped>
.link {
  padding-inline: 1.6rem;
}
</style>
