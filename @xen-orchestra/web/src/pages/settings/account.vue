<template>
  <VtsStateHero v-if="hasUserError" format="page" type="error" size="large" />
  <VtsStateHero v-else-if="!isUserReady || !user" format="page" type="busy" size="large" />
  <div v-else class="scroll-container">
    <div class="container">
      <VtsColumns>
        <VtsColumn>
          <AccountGeneralInfoCard :user />
          <AccountSsoCard :user />
        </VtsColumn>
        <VtsColumn>
          <AccountPasswordCard :user />
          <AccountOtpCard :user />
        </VtsColumn>
      </VtsColumns>
      <UiCard>
        <AccountSshKeysTable :user>
          <template #title-actions>
            <AccountNewSshKeyButton :user />
          </template>
        </AccountSshKeysTable>
      </UiCard>
      <UiCard>
        <AccountAuthenticationTokensTable :user>
          <template #title-actions>
            <AccountNewAuthenticationTokenButton />
          </template>
        </AccountAuthenticationTokensTable>
      </UiCard>
    </div>
  </div>
</template>

<script setup lang="ts">
import AccountNewAuthenticationTokenButton from '@/modules/account/components/actions/new-authentication-token/AccountNewAuthenticationTokenButton.vue'
import AccountNewSshKeyButton from '@/modules/account/components/actions/new-ssh-key/AccountNewSshKeyButton.vue'
import AccountAuthenticationTokensTable from '@/modules/account/components/authentication-tokens/AccountAuthenticationTokensTable.vue'
import AccountGeneralInfoCard from '@/modules/account/components/cards/AccountGeneralInfoCard.vue'
import AccountOtpCard from '@/modules/account/components/cards/AccountOtpCard.vue'
import AccountPasswordCard from '@/modules/account/components/cards/AccountPasswordCard.vue'
import AccountSsoCard from '@/modules/account/components/cards/AccountSsoCard.vue'
import AccountSshKeysTable from '@/modules/account/components/ssh-keys/AccountSshKeysTable.vue'
import { useXoUserResource } from '@/modules/user/remote-resources/use-xo-user.ts'
import VtsColumn from '@core/components/column/VtsColumn.vue'
import VtsColumns from '@core/components/columns/VtsColumns.vue'
import VtsStateHero from '@core/components/state-hero/VtsStateHero.vue'
import UiCard from '@core/components/ui/card/UiCard.vue'

const { user, isUserReady, hasUserError } = useXoUserResource({}, () => 'me')
</script>

<style scoped lang="postcss">
.scroll-container {
  flex: 1;
  min-height: 0;
  overflow-y: auto;
}

.container {
  height: fit-content;
  gap: 0.8rem;
  margin: 0.8rem;
  display: flex;
  flex-direction: column;
}
</style>
