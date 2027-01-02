import { setHeader } from 'h3'
import { currentCrmUser } from '../../utils/auth'

export default defineEventHandler(async (event) => {
  setHeader(event, 'cache-control', 'no-store')
  const user = await currentCrmUser(event)
  return { data: user }
})
