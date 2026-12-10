import { forwardImportGuide } from '../../../../utils/import-guide'

export default defineEventHandler(event => forwardImportGuide(event, 'authors'))