import { route } from '@/lib/api'
import { signOutUser } from '@/lib/server/settings'

// Ends every session of this login, so they must sign in again
export const POST = route(async ({ params, user }) => signOutUser(user, params.id), { admin: true })
