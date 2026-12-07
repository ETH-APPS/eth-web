import { forwardCmsGlossary } from '../../../utils/glossary'

export default defineEventHandler(event => forwardCmsGlossary(event, 'DELETE'))