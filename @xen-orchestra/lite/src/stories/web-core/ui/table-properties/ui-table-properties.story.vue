<template>
  <ComponentStory
    v-slot="{ properties }"
    :params="[
      prop('properties')
        .type('TableProperty[]')
        .required()
        .help(
          'Columns that can be shown or hidden. A `disabled` column stays as it is, its `disabledReason` is displayed under it'
        ),
      prop('mobile').bool().preset(false).required().widget(),
      event('toggle').args({ id: 'string', visible: 'boolean' }),
      event('showAll'),
      event('hideAll'),
      event('close'),
    ]"
  >
    <UiTableProperties
      v-bind="properties"
      :properties="tableProperties"
      @toggle="toggle"
      @show-all="setAllVisible(true)"
      @hide-all="setAllVisible(false)"
    />
  </ComponentStory>
</template>

<script lang="ts" setup>
import ComponentStory from '@/components/component-story/ComponentStory.vue'
import { event, prop } from '@/libs/story/story-param.ts'
import UiTableProperties, { type TableProperty } from '@core/components/ui/table-properties/UiTableProperties.vue'
import { ref } from 'vue'

const tableProperties = ref<TableProperty[]>([
  { id: 'vm', label: 'VM', visible: true, disabled: true, disabledReason: 'This column is always shown' },
  { id: 'description', label: 'Description', visible: true },
  { id: 'host', label: 'Host', visible: false },
  { id: 'ipv4', label: 'IPv4 addresses', visible: true },
  { id: 'ipv6', label: 'IPv6 addresses', visible: true },
  { id: 'osName', label: 'OS name', visible: false },
  { id: 'pool', label: 'Pool', visible: false },
  { id: 'cpu', label: 'CPU', visible: true },
  { id: 'ram', label: 'RAM', visible: true },
  { id: 'tags', label: 'Tags', visible: true },
])

function toggle(id: string, visible: boolean) {
  tableProperties.value = tableProperties.value.map(property =>
    property.id === id ? { ...property, visible } : property
  )
}

function setAllVisible(visible: boolean) {
  tableProperties.value = tableProperties.value.map(property =>
    property.disabled ? property : { ...property, visible }
  )
}
</script>
