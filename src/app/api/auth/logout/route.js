import { deleteSession } from '@/lib/auth'
import { route } from '@/lib/api'

export const POST = route(
  async () => {
    await deleteSession()
    return { ok: true }
  },
  { public: true },
)
