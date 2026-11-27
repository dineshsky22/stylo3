import { route } from '@/lib/api'
import { getSetup } from '@/lib/server/setup'

// Signed-in user plus the stores and stylists the app needs
export const GET = route(async ({ user }) => getSetup(user))
