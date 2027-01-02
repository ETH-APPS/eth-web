export default defineNuxtRouteMiddleware(async (to) => {
  const auth = useAuth()
  if (!auth.ready.value) await auth.fetch()

  if (!auth.loggedIn.value) {
    if (to.path !== '/login') return navigateTo('/login')
    return
  }

  try {
    await auth.verify()
  } catch (error) {
    if (![401, 403].includes(auth.statusOf(error) ?? 0)) throw error
    await auth.clear()
    auth.loginError.value = auth.statusOf(error) === 403
      ? 'Akun ini tidak memiliki akses CRM. Hubungi admin untuk mendapatkan izin.'
      : 'Sesi berakhir. Silakan masuk kembali.'
    if (to.path !== '/login') return navigateTo('/login')
    return
  }

  if (to.path === '/login') return navigateTo('/')
})
