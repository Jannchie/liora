import { ref } from 'vue'

/**
 * Ending the admin session, shared by the sidebar (desktop) and the "more"
 * sheet of the tab bar (phone).
 */
export function useAdminLogout() {
  const { t } = useI18n()
  const toast = useToast()
  const loggingOut = ref(false)

  async function logout(): Promise<void> {
    loggingOut.value = true
    try {
      await $fetch('/api/auth/logout', { method: 'POST' })
      await navigateTo('/admin/login')
    } catch (error) {
      const message = error instanceof Error ? error.message : t('admin.nav.logoutFailed')
      toast.add({ title: t('admin.nav.logoutFailed'), description: message, color: 'error' })
    } finally {
      loggingOut.value = false
    }
  }

  return { loggingOut, logout }
}
