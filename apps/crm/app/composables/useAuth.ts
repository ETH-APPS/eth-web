import type { ApiEnvelope } from '#shared/types/api'
import type { CrmUser } from '#shared/types/auth'

function statusOf(error: unknown): number | undefined {
  if (error && typeof error === 'object' && 'statusCode' in error && typeof error.statusCode === 'number')
    return error.statusCode
}

export function useAuth() {
  const session = useUserSession()
  const isLoggingIn = useState('crm:login-pending', () => false)
  const isLoggingOut = useState('crm:logout-pending', () => false)
  const loginError = useState('crm:login-error', () => '')

  async function login(email: string, password: string) {
    if (isLoggingIn.value) return
    isLoggingIn.value = true
    loginError.value = ''
    try {
      await $fetch('/api/auth/login', { method: 'POST', body: { email, password }, retry: 0 })
      await session.fetch()
    } catch (error) {
      const status = statusOf(error)
      loginError.value = status === 403
        ? 'Akun ini tidak memiliki akses CRM. Hubungi admin untuk mendapatkan izin.'
        : status === 401
          ? 'Email atau kata sandi salah.'
          : status === 429
            ? 'Terlalu banyak percobaan masuk. Tunggu beberapa saat lalu coba kembali.'
            : 'Login belum berhasil. Periksa koneksi lalu coba kembali.'
      throw error
    } finally {
      isLoggingIn.value = false
    }
  }

  async function verify() {
    const response = await $fetch<ApiEnvelope<CrmUser>>('/api/auth/me', { retry: 0 })
    await session.fetch()
    return response.data
  }

  async function logout() {
    if (isLoggingOut.value) return
    isLoggingOut.value = true
    try {
      await $fetch('/api/auth/logout', { method: 'POST', retry: 0 })
      await session.clear()
      await navigateTo('/login')
    } finally {
      isLoggingOut.value = false
    }
  }

  return { ...session, login, verify, logout, statusOf, isLoggingIn: readonly(isLoggingIn), isLoggingOut: readonly(isLoggingOut), loginError }
}
