import axios from 'axios'

export default defineNuxtPlugin(() => {
  const api = axios.create({
    baseURL: import.meta.server ? useRuntimeConfig().apiBaseUrl : '/api',
    timeout: 10_000,
    headers: { Accept: 'application/json' },
  })

  return { provide: { api } }
})
