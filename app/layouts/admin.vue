<script setup lang="ts">
/*
 * Admin shell — a web app, not a document. The window never scrolls: the
 * sidebar sits on the app base, and the page lives in an inset panel one
 * step lighter that scrolls on its own, so the navigation and each page's
 * header stay put.
 *
 * Below `lg` there is no sidebar: the panel takes the whole window and a
 * tab bar under it carries the destinations.
 *
 * The login page stays out of it: it is shown to someone who is not
 * admin yet, so it has no nav.
 */
</script>

<template>
  <div
    class="app-shell grid h-dvh grid-rows-[minmax(0,1fr)_auto] overflow-hidden bg-default pt-safe lg:grid-cols-[var(--sidebar-w)_minmax(0,1fr)] lg:grid-rows-1 lg:bg-bg"
  >
    <AdminSidebar class="max-lg:hidden" />
    <div
      class="min-h-0 min-w-0 overflow-y-auto overflow-x-hidden bg-default lg:my-2 lg:mr-2 lg:rounded-lg lg:border lg:border-border"
    >
      <slot />
    </div>
    <AdminTabBar class="lg:hidden" />
    <AdminGlobalDrop enabled />
  </div>
</template>
