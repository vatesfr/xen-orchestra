<template>
  <ComponentStory
    v-slot="{ properties }"
    :params="[
      prop('type').type('ObjectOffHeroType').enum('host', 'vm', 'paused-vm').preset('host').required().widget(),
    ]"
  >
    <VtsObjectOffHero v-bind="properties" />
  </ComponentStory>
</template>

<script lang="ts" setup>
import ComponentStory from '@/components/component-story/ComponentStory.vue'
import { prop } from '@/libs/story/story-param.ts'
import VtsObjectOffHero from '@core/components/object-off-hero/VtsObjectOffHero.vue'
</script>
