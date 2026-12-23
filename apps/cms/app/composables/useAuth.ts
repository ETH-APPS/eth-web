import axios from 'axios'
import { toast } from 'vue-sonner'
import { useQueryClient } from '@tanstack/vue-query'
import { getCmsUser, loginCms, logoutCms } from '~/services/api/auth'

function statusOf(error: unknown) {
  return axios.isAxiosError(error) ? error.response?.status : undefined
}

function messageOf(error: unknown) {
  if (!axios.isAxiosError(error))
    return 'Terjadi kesalahan. Silakan coba kembali.'

  if (error.response?.status === 401)
    return 'Email atau kata sandi salah.'
  if (error.response?.status === 403)
    return 'Akun ini tidak memiliki akses CMS.'
  if (!error.response)
    return 'API belum dapat dihubungi. Periksa koneksi lalu coba kembali.'

  return 'Login gagal. Silakan coba kembali.'
}

export function useAuth() {
  const { $api } = useNuxtApp()
  const queryClient = useQueryClient()
  const session = useUserSession()
  const isLoggingIn = useState('auth:login-pending', () => false)
  const isLoggingOut = useState('auth:logout-pending', () => false)
  const loginError = useState('auth:login-error', () => '')

  async function login(email: string, password: string) {
    isLoggingIn.value = true
    loginError.value = ''
    try {
      await loginCms($api, email, password)
      await session.fetch()
      toast.success('Berhasil masuk ke CMS.')
    } catch (error) {
      loginError.value = messageOf(error)
      toast.error(loginError.value)
      throw error
    } finally {
      isLoggingIn.value = false
    }
  }

  async function verify() {
    const user = await getCmsUser($api)
    queryClient.setQueryData(['auth', 'profile', user.id], user)
    await session.fetch()
    return user
  }

  async function logout() {
    isLoggingOut.value = true
    try {
      await logoutCms($api)
      toast.success('Anda telah keluar dari CMS.')
    } catch {
      toast.error('Sesi di perangkat ini diakhiri, tetapi logout API belum dapat dikonfirmasi.')
    } finally {
      queryClient.clear()
      await session.clear()
      isLoggingOut.value = false
      await navigateTo('/login')
    }
  }

  return {
    ...session,
    isLoggingIn: readonly(isLoggingIn),
    isLoggingOut: readonly(isLoggingOut),
    loginError,
    login,
    logout,
    verify,
    statusOf,
  }
}
