<script setup lang="ts">
import { ref } from 'vue';
import { DownOutlined } from '@ant-design/icons-vue';

defineProps<{ title: string }>();
const expanded = ref(true);
</script>

<template>
  <section class="profile-card edit-card">
    <div class="section-head">
      <h2>
        <button type="button" :aria-expanded="expanded" @click="expanded = !expanded">
          <span>{{ title }} <slot name="count" /></span>
          <DownOutlined />
        </button>
      </h2>
      <slot name="actions" />
    </div>
    <div v-show="expanded" class="section-body"><slot /></div>
  </section>
</template>

<style scoped>
.section-head { display: flex; align-items: center; gap: 12px; }
h2 { flex: 1; margin: 0; font-size: 14px; font-weight: 700; }
button { display: flex; align-items: center; justify-content: space-between; gap: 8px; width: 100%; padding: 0; min-height: 32px; border: 0; background: none; color: inherit; font: inherit; text-align: left; cursor: pointer; }
.anticon { color: #858895; }
[aria-expanded="false"] .anticon { transform: rotate(-90deg); }
.section-body { margin-top: 12px; padding-top: 16px; border-top: 1px solid #edf0f4; }
@media (max-width: 600px) { .section-head { flex-wrap: wrap; } h2 { flex-basis: 100%; } }
</style>
