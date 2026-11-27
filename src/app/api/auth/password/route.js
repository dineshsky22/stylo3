import { readJson, route } from '@/lib/api'
import { changeOwnPassword } from '@/lib/server/settings'

// Any signed-in user can change their own password
export const POST = route(async ({ request, user }) => changeOwnPassword(user, await readJson(request)))
