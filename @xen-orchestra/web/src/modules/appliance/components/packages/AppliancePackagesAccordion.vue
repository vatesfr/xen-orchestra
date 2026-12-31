<template>
  <UiAccordion class="appliance-packages-accordion" size="small" title-tag="h3">
    <UiAccordionItem>
      <UiAccordionItemTitle>{{ t('appliance:packages') }}</UiAccordionItemTitle>
      <UiAccordionItemContent>
        <dl class="packages">
          <div v-for="appliancePackage of sortedPackages" :key="appliancePackage.name" class="package">
            <dt class="name typo-body-bold-small">{{ appliancePackage.name }}</dt>
            <dd class="versions">
              <span v-if="appliancePackage.installedVersion !== undefined" class="installed typo-body-regular-small">
                {{ appliancePackage.installedVersion }}
              </span>
              <VtsIcon v-if="appliancePackage.isVersionChanged" class="arrow" name="fa:arrow-right" size="small" />
              <span v-if="appliancePackage.isAvailableVersionShown" class="available typo-body-bold-small">
                {{ appliancePackage.availableVersion }}
              </span>
            </dd>
          </div>
        </dl>
      </UiAccordionItemContent>
    </UiAccordionItem>
  </UiAccordion>
</template>

<script lang="ts" setup>
import type { AppliancePackage } from '@/modules/appliance/types/appliance-package.type.ts'
import { isAppliancePackageOutdated } from '@/modules/appliance/utils/appliance-package.util.ts'
import VtsIcon from '@core/components/icon/VtsIcon.vue'
import UiAccordion from '@core/components/ui/accordion/UiAccordion.vue'
import UiAccordionItem from '@core/components/ui/accordion-item/UiAccordionItem.vue'
import UiAccordionItemContent from '@core/components/ui/accordion-item-content/UiAccordionItemContent.vue'
import UiAccordionItemTitle from '@core/components/ui/accordion-item-title/UiAccordionItemTitle.vue'
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'

const { packages } = defineProps<{
  packages: AppliancePackage[]
}>()

const { t } = useI18n()

const sortedPackages = computed(() => {
  const displayedPackages = packages.map(appliancePackage => {
    const isOutdated = isAppliancePackageOutdated(appliancePackage)
    const isAvailableVersionShown = isOutdated && appliancePackage.availableVersion !== undefined

    return {
      ...appliancePackage,
      isAvailableVersionShown,
      // both versions are known and differ: the package goes from one to the other
      isVersionChanged: isAvailableVersionShown && appliancePackage.installedVersion !== undefined,
    }
  })

  return [
    ...displayedPackages.filter(appliancePackage => appliancePackage.isVersionChanged),
    ...displayedPackages.filter(appliancePackage => !appliancePackage.isVersionChanged),
  ]
})
</script>

<style lang="postcss" scoped>
.appliance-packages-accordion {
  .packages {
    display: flex;
    flex-direction: column;
    margin: 0;
  }

  .package {
    display: flex;
    justify-content: space-between;
    gap: 2.4rem;
    padding-block: 0.8rem;

    & + .package {
      border-block-start: 0.1rem solid var(--color-neutral-border);
    }

    &:first-child {
      padding-block-start: 0;
    }

    &:last-child {
      padding-block-end: 0;
    }
  }

  .versions {
    display: flex;
    align-items: center;
    gap: 0.8rem;
    margin: 0;
  }

  .installed {
    color: var(--color-neutral-txt-secondary);
  }

  .arrow {
    color: var(--color-brand-txt-base);
  }

  .available {
    color: var(--color-neutral-txt-primary);
  }
}
</style>
