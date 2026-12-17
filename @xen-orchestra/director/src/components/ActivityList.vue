<template>
  <ul class="activity-list">
    <li v-for="entry in entries" :key="entry.id" class="entry">
      <VtsIcon :name="ICONS[entry.kind]" size="medium" class="entry-icon" />
      <div class="entry-body">
        <span class="typo-body-regular-small">{{ entry.message }}</span>
        <span class="typo-body-regular-small meta">{{ entry.actor }} · {{ formatRelative(entry.at) }}</span>
      </div>
    </li>
  </ul>
</template>

<script lang="ts" setup>
import { formatRelative } from '@/shared/format.ts'
import type { ActivityEntry, ActivityKind } from '@/shared/types.ts'
import VtsIcon from '@core/components/icon/VtsIcon.vue'
import type { IconName } from '@core/icons'

defineProps<{ entries: ActivityEntry[] }>()

const ICONS: Record<ActivityKind, IconName> = {
  create: 'fa:plus',
  start: 'fa:play',
  stop: 'fa:stop',
  resize: 'fa:sliders',
  disk: 'fa:hard-drive',
  snapshot: 'fa:camera',
  backup: 'fa:floppy-disk',
  restore: 'fa:rotate-left',
  delete: 'fa:trash',
  expire: 'fa:clock',
}
</script>

<style lang="postcss" scoped>
.activity-list {
  list-style: none;
  margin: 0;
  padding: 0;
  display: flex;
  flex-direction: column;
  gap: 1.2rem;

  .entry {
    display: flex;
    gap: 1.2rem;
    align-items: flex-start;
  }

  .entry-icon {
    color: var(--color-brand-txt-base);
    margin-top: 0.2rem;
  }

  .entry-body {
    display: flex;
    flex-direction: column;
  }

  .meta {
    color: var(--color-neutral-txt-secondary);
  }
}
</style>
