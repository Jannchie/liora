<script setup lang="ts">
import type { SiteSettings, SiteSettingsPayload } from '~/types/site'
import { computed, reactive, ref, watch } from 'vue'
import { useSiteSettingsState } from '~/composables/useSiteSettings'

const { t } = useI18n()
definePageMeta({
  layout: 'admin',
  middleware: 'admin-auth',
})

const toast = useToast()

const pageTitle = computed(() => t('admin.site.seoTitle'))
const pageDescription = computed(() => t('admin.site.seoDescription'))
const toastMessages = computed(() => ({
  saveFailed: t('admin.site.toast.saveFailed'),
  saveFailedFallback: t('admin.site.toast.saveFailedFallback'),
  loadFailed: t('admin.site.toast.loadFailed'),
  iconUploadFailed: t('admin.site.toast.iconUploadFailed'),
  iconUploadFailedFallback: t('admin.site.toast.iconUploadFailedFallback'),
}))

useSeoMeta({
  title: () => pageTitle.value,
  ogTitle: () => pageTitle.value,
  description: () => pageDescription.value,
  ogDescription: () => pageDescription.value,
  robots: 'noindex, nofollow',
})

const {
  settings: settingsState,
  loading: loadingSettingsState,
  error: settingsErrorState,
  load: loadSettings,
  setSettings,
} = useSiteSettingsState()

void loadSettings(true)

const loadingSettings = computed(() => loadingSettingsState.value)
const settingsError = computed(() => settingsErrorState.value)

const form = reactive<SiteSettingsPayload>({
  name: '',
  description: '',
  iconUrl: '',
  infoPlacement: 'header',
  customCss: '',
  parallaxEnabled: false,
  social: {
    homepage: '',
    github: '',
    twitter: '',
    instagram: '',
    weibo: '',
    youtube: '',
    bilibili: '',
    tiktok: '',
    linkedin: '',
  },
})

const saving = ref(false)
const uploadingIcon = ref(false)
const iconFileInput = ref<HTMLInputElement | null>(null)

function applySettings(value: SiteSettings | null | undefined): void {
  if (!value) {
    return
  }
  form.name = value.name
  form.description = value.description
  form.iconUrl = value.iconUrl
  form.infoPlacement = value.infoPlacement ?? 'header'
  form.customCss = value.customCss ?? ''
  form.parallaxEnabled = value.parallaxEnabled === true
  form.social.homepage = value.social.homepage
  form.social.github = value.social.github
  form.social.twitter = value.social.twitter
  form.social.instagram = value.social.instagram
  form.social.weibo = value.social.weibo
  form.social.youtube = value.social.youtube
  form.social.bilibili = value.social.bilibili
  form.social.tiktok = value.social.tiktok
  form.social.linkedin = value.social.linkedin
}

watch(settingsState, applySettings, { immediate: true })

const lastUpdated = computed(() => {
  if (!settingsState.value?.updatedAt) {
    return t('admin.site.lastUpdated.none')
  }
  const date = new Date(settingsState.value.updatedAt)
  return Number.isNaN(date.getTime()) ? t('admin.site.lastUpdated.none') : date.toLocaleString()
})

const resolvedIconPreview = computed(() => {
  const iconUrl = form.iconUrl?.trim() ?? ''
  if (iconUrl.length > 0) {
    return iconUrl
  }
  return '/favicon.ico'
})

const parallaxOptions = computed(() => [
  { label: t('admin.site.fields.parallax.off'), value: 'off' as const },
  { label: t('admin.site.fields.parallax.on'), value: 'on' as const },
])
const parallaxSelection = computed<'on' | 'off'>({
  get: () => (form.parallaxEnabled ? 'on' : 'off'),
  set: value => {
    form.parallaxEnabled = value === 'on'
  },
})

const infoPlacementOptions = computed(() => [
  { label: t('admin.site.fields.infoPlacement.header'), value: 'header' as const },
  { label: t('admin.site.fields.infoPlacement.waterfall'), value: 'waterfall' as const },
])

async function handleSubmit(): Promise<void> {
  saving.value = true
  try {
    const updated = await $fetch<SiteSettings>('/api/site', {
      method: 'PUT',
      body: {
        name: form.name,
        description: form.description,
        iconUrl: form.iconUrl,
        infoPlacement: form.infoPlacement,
        customCss: form.customCss,
        parallaxEnabled: form.parallaxEnabled,
        social: { ...form.social },
      },
    })
    setSettings(updated)
  } catch (error) {
    const message = error instanceof Error ? error.message : toastMessages.value.saveFailedFallback
    toast.add({ title: toastMessages.value.saveFailed, description: message, color: 'error' })
  } finally {
    saving.value = false
  }
}

function openIconPicker(): void {
  iconFileInput.value?.click()
}

async function handleIconFileChange(event: Event): Promise<void> {
  if (uploadingIcon.value) {
    return
  }
  const target = event.target as HTMLInputElement | null
  const file = target?.files?.[0]
  if (!file) {
    return
  }
  if (target) {
    target.value = ''
  }
  uploadingIcon.value = true
  try {
    const formData = new FormData()
    formData.append('icon', file)
    const updated = await $fetch<SiteSettings>('/api/site/icon', {
      method: 'POST',
      body: formData,
    })
    applySettings(updated)
    setSettings(updated)
  } catch (error) {
    const message = error instanceof Error ? error.message : toastMessages.value.iconUploadFailedFallback
    toast.add({ title: toastMessages.value.iconUploadFailed, description: message, color: 'error' })
  } finally {
    uploadingIcon.value = false
  }
}

function handleReset(): void {
  applySettings(settingsState.value)
}
</script>

<template>
  <div>
    <UPageHeader :title="t('admin.site.title')" :description="t('admin.site.seoDescription')">
      <template #actions>
        <span
          class="mr-1.5 hidden self-center num-tabular text-xs text-dimmed sm:inline-flex sm:items-center sm:gap-1.5"
        >
          <Icon name="jannchie:clock" class="h-3.5 w-3.5" />
          {{ lastUpdated }}
        </span>
        <UButton
          variant="ghost"
          color="neutral"
          size="sm"
          :disabled="saving || loadingSettings"
          icon="jannchie:undo"
          @click="handleReset"
        >
          {{ t('common.actions.reset') }}
        </UButton>
        <UButton
          color="primary"
          size="sm"
          :loading="saving"
          :disabled="saving || loadingSettings"
          icon="jannchie:save"
          @click="handleSubmit"
        >
          {{ t('common.actions.save') }}
        </UButton>
      </template>
    </UPageHeader>

    <!-- Page-level alerts live in their own band so the rule rhythm holds. -->
    <div v-if="settingsError" class="wire-band">
      <UAlert color="error" variant="soft" :title="toastMessages.loadFailed" :description="settingsError?.message" />
    </div>

    <USection panel :label="t('admin.site.sections.basic.title')" icon="jannchie:settings">
      <div class="grid gap-x-6 gap-y-4 sm:grid-cols-2">
        <UFormField :label="t('admin.site.fields.name.label')" :description="t('admin.site.fields.name.help')">
          <UInput
            v-model="form.name"
            class="w-full"
            :placeholder="t('admin.site.fields.name.placeholder')"
            :disabled="saving || loadingSettings"
          />
        </UFormField>
        <UFormField
          :label="t('admin.site.fields.infoPlacement.label')"
          :description="t('admin.site.fields.infoPlacement.help')"
        >
          <USelect
            v-model="form.infoPlacement"
            class="w-full"
            :items="infoPlacementOptions"
            :disabled="saving || loadingSettings"
          />
        </UFormField>
        <UFormField :label="t('admin.site.fields.parallax.label')" :description="t('admin.site.fields.parallax.help')">
          <USelect
            v-model="parallaxSelection"
            class="w-full"
            :items="parallaxOptions"
            :disabled="saving || loadingSettings"
          />
        </UFormField>
        <UFormField
          :label="t('admin.site.fields.description.label')"
          :description="t('admin.site.fields.description.help')"
          class="sm:col-span-2"
        >
          <UTextarea
            v-model="form.description"
            class="w-full"
            :rows="3"
            :placeholder="t('admin.site.fields.description.placeholder')"
            :disabled="saving || loadingSettings"
          />
        </UFormField>
        <UFormField
          :label="t('admin.site.fields.icon.label')"
          :description="t('admin.site.fields.icon.help')"
          class="sm:col-span-2"
        >
          <div class="flex gap-2">
            <img
              :src="resolvedIconPreview"
              alt="Site icon preview"
              class="h-9 w-9 shrink-0 self-center rounded-md border border-border bg-white object-contain p-0.5"
            />
            <UInput
              v-model="form.iconUrl"
              class="min-w-0 flex-1"
              :placeholder="t('admin.site.fields.icon.placeholder')"
              :disabled="saving || loadingSettings"
            />
            <UButton
              color="neutral"
              variant="outline"
              :loading="uploadingIcon"
              :disabled="saving || loadingSettings || uploadingIcon"
              icon="jannchie:image-plus"
              class="shrink-0"
              @click="openIconPicker"
            >
              {{ t('admin.site.fields.icon.upload') }}
            </UButton>
            <input
              ref="iconFileInput"
              type="file"
              accept="image/png,image/jpeg,image/webp,image/avif,image/svg+xml,image/x-icon,image/vnd.microsoft.icon"
              class="hidden"
              @change="handleIconFileChange"
            />
          </div>
        </UFormField>
      </div>
    </USection>

    <USection panel :label="t('admin.site.fields.customCss.label')" icon="jannchie:code">
      <UFormField :description="t('admin.site.fields.customCss.help')">
        <UTextarea
          v-model="form.customCss"
          :rows="10"
          :placeholder="t('admin.site.fields.customCss.placeholder')"
          :disabled="saving || loadingSettings"
          class="w-full font-mono text-xs"
        />
      </UFormField>
    </USection>

    <USection panel :label="t('admin.site.sections.social.title')" icon="jannchie:share">
      <div class="grid gap-x-6 gap-y-4 sm:grid-cols-2 lg:grid-cols-3">
        <UFormField label="Homepage">
          <UInput
            v-model="form.social.homepage"
            class="w-full"
            :placeholder="t('admin.site.fields.homepage.placeholder')"
            :disabled="saving || loadingSettings"
            icon="jannchie:home"
          />
        </UFormField>
        <UFormField label="GitHub">
          <UInput
            v-model="form.social.github"
            class="w-full"
            :placeholder="t('admin.site.fields.github.placeholder')"
            :disabled="saving || loadingSettings"
            icon="tabler:brand-github"
          />
        </UFormField>
        <UFormField label="X (Twitter)">
          <UInput
            v-model="form.social.twitter"
            class="w-full"
            :placeholder="t('admin.site.fields.twitter.placeholder')"
            :disabled="saving || loadingSettings"
            icon="tabler:brand-x"
          />
        </UFormField>
        <UFormField label="Instagram">
          <UInput
            v-model="form.social.instagram"
            class="w-full"
            :placeholder="t('admin.site.fields.instagram.placeholder')"
            :disabled="saving || loadingSettings"
            icon="tabler:brand-instagram"
          />
        </UFormField>
        <UFormField label="YouTube">
          <UInput
            v-model="form.social.youtube"
            class="w-full"
            :placeholder="t('admin.site.fields.youtube.placeholder')"
            :disabled="saving || loadingSettings"
            icon="tabler:brand-youtube"
          />
        </UFormField>
        <UFormField label="Bilibili">
          <UInput
            v-model="form.social.bilibili"
            class="w-full"
            :placeholder="t('admin.site.fields.bilibili.placeholder')"
            :disabled="saving || loadingSettings"
            icon="tabler:brand-bilibili"
          />
        </UFormField>
        <UFormField label="TikTok">
          <UInput
            v-model="form.social.tiktok"
            class="w-full"
            :placeholder="t('admin.site.fields.tiktok.placeholder')"
            :disabled="saving || loadingSettings"
            icon="tabler:brand-tiktok"
          />
        </UFormField>
        <UFormField label="LinkedIn">
          <UInput
            v-model="form.social.linkedin"
            class="w-full"
            :placeholder="t('admin.site.fields.linkedin.placeholder')"
            :disabled="saving || loadingSettings"
            icon="tabler:brand-linkedin"
          />
        </UFormField>
        <UFormField label="Weibo">
          <UInput
            v-model="form.social.weibo"
            class="w-full"
            :placeholder="t('admin.site.fields.weibo.placeholder')"
            :disabled="saving || loadingSettings"
            icon="tabler:brand-weibo"
          />
        </UFormField>
      </div>
    </USection>
  </div>
</template>
