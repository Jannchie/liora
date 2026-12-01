<script setup lang="ts">
defineOptions({ inheritAttrs: false })
</script>

<template>
  <div class="animate-pulse rounded-sm bg-fill" :class="$attrs.class" aria-busy="true" />
</template>
