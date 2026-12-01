<script setup lang="ts">
import type { SessionState } from '~/types/auth'
import { computed, reactive, ref } from 'vue'

const { t } = useI18n()
const toast = useToast()
const pageTitle = computed(() => t('admin.login.seoTitle'))
const pageDescription = computed(() => t('admin.login.seoDescription'))

useSeoMeta({
  title: () => pageTitle.value,
  ogTitle: () => pageTitle.value,
  description: () => pageDescription.value,
  ogDescription: () => pageDescription.value,
  robots: 'noindex, nofollow',
})

const form = reactive({
  username: '',
  password: '',
})

const submitting = ref(false)
const errorMessage = ref('')

const { data: sessionState } = await useFetch<SessionState>('/api/auth/session', {
  default: () => ({ authenticated: false }),
})

if (sessionState.value?.authenticated) {
  await navigateTo('/admin')
}

async function handleSubmit(): Promise<void> {
  errorMessage.value = ''
  submitting.value = true
  try {
    await $fetch<SessionState>('/api/auth/login', {
      method: 'POST',
      body: { username: form.username, password: form.password },
    })
    await navigateTo('/admin')
  } catch (error) {
    const message = error instanceof Error ? error.message : t('admin.login.errorFallback')
    errorMessage.value = message
    toast.add({ title: t('admin.login.toastFailed'), description: message, color: 'error' })
  } finally {
    submitting.value = false
  }
}
</script>

<template>
  <div class="flex min-h-dvh items-center justify-center bg-bg px-4 py-10">
    <div class="w-full max-w-[22rem]">
      <div class="mb-6 flex items-center justify-center gap-2 text-highlighted">
        <Icon name="jannchie:aperture" class="h-5 w-5 shrink-0" />
        <span class="text-[15px] font-medium tracking-[-0.015em]">Liora</span>
      </div>
      <div class="rounded-lg border border-border bg-default p-5">
        <h1 class="page-title mb-4">
          {{ t('admin.login.heading') }}
        </h1>

        <UForm class="flex flex-col gap-4" @submit.prevent="handleSubmit">
          <UFormField name="admin-login-username" :label="t('admin.login.usernameLabel')">
            <UInput
              v-model="form.username"
              class="w-full"
              size="lg"
              autocomplete="username"
              :placeholder="t('admin.login.usernamePlaceholder')"
            />
          </UFormField>

          <UFormField name="admin-login-password" :label="t('admin.login.passwordLabel')">
            <UInput
              v-model="form.password"
              class="w-full"
              size="lg"
              type="password"
              autocomplete="current-password"
              :placeholder="t('admin.login.passwordPlaceholder')"
            />
          </UFormField>

          <UAlert
            v-if="errorMessage"
            color="error"
            variant="soft"
            :title="t('admin.login.errorTitle')"
            :description="errorMessage"
          />

          <UButton type="submit" color="primary" variant="solid" size="lg" block :loading="submitting">
            {{ t('admin.login.submit') }}
          </UButton>
        </UForm>
      </div>
    </div>
  </div>
</template>
