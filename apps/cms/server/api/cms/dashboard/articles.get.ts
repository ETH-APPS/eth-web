import type { DashboardArticle, DashboardPage } from '../../../../shared/types/dashboard'
import { dashboardGet } from '../../../utils/dashboard'

export default dashboardGet<DashboardPage<DashboardArticle>>('/cms/dashboard/articles')