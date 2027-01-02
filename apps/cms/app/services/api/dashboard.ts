import type { AxiosInstance } from 'axios'
import type { ApiEnvelope } from '#shared/types/api'
import type { DashboardArticle, DashboardChanges, DashboardPage, DashboardSummary } from '#shared/types/dashboard'

async function readDashboard<T>(api: AxiosInstance, path: string, signal: AbortSignal, params?: { page: number }) {
  const response = await api.get<ApiEnvelope<T>>(path, { params, signal })
  return response.data.data
}

export const getDashboard = (api: AxiosInstance, signal: AbortSignal) =>
  readDashboard<DashboardSummary>(api, '/cms/dashboard', signal)

export const getDashboardArticles = (api: AxiosInstance, page: number, signal: AbortSignal) =>
  readDashboard<DashboardPage<DashboardArticle>>(api, '/cms/dashboard/articles', signal, { page })

export const getDashboardChanges = (api: AxiosInstance, page: number, signal: AbortSignal) =>
  readDashboard<DashboardChanges>(api, '/cms/dashboard/changes', signal, { page })