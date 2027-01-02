import type { DashboardSummary } from '../../../../shared/types/dashboard'
import { dashboardGet } from '../../../utils/dashboard'

export default dashboardGet<DashboardSummary>('/cms/dashboard')