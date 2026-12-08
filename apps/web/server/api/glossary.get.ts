import { getPublicGlossary } from '../utils/glossaryApi'

export default defineEventHandler(async (event) => {
  const result = await getPublicGlossary(event)
  return result ?? { error: { message: 'Glosarium belum dapat dimuat' } }
})