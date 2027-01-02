import type { DashboardChanges } from '../../../../shared/types/dashboard'
import { dashboardGet } from '../../../utils/dashboard'

export default dashboardGet<DashboardChanges>('/cms/dashboard/changes')