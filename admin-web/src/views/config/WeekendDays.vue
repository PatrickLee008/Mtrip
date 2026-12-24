<script setup lang="ts">
import { computed } from 'vue';
import { useI18n } from 'vue-i18n';

defineProps<{ value: string }>();
const emit = defineEmits<{ (event: 'update:value', value: string): void }>();
const { locale } = useI18n();
const options = computed(() => {
  const formatter = new Intl.DateTimeFormat(locale.value, { weekday: 'short', timeZone: 'UTC' });
  return Array.from({ length: 7 }, (_, i) => ({
    value: String(i + 1), label: formatter.format(Date.UTC(2026, 0, 5 + i)),
  }));
});
function change(days: (string | number | boolean)[]) {
  emit('update:value', days.map(String).sort().join(','));
}
</script>

<template>
  <a-checkbox-group :value="value ? value.split(',') : []" :options="options" @change="change" />
</template>
