import { Suspense } from 'react'
import { redirect } from 'next/navigation'
import { connection } from 'next/server'
import { getCurrentUser } from '@/lib/auth'
import { prisma } from '@/lib/db'
import { getBusiness } from '@/lib/server/settings'
import LoginForm from '@/components/LoginForm'

export const metadata = { title: 'Sign in · Stylo 3' }

export default function LoginPage() {
  return (
    <Suspense fallback={<LoginForm />}>
      <LoginScreen />
    </Suspense>
  )
}

// Already signed in? Go straight to billing. Otherwise show the login with the salon's name and stores.
async function LoginScreen() {
  await connection() // reads the database on every request, never at build time
  if (await getCurrentUser()) redirect('/')
  const [business, stores] = await Promise.all([
    getBusiness(),
    prisma.store.findMany({ where: { active: true }, orderBy: { createdAt: 'asc' }, select: { name: true } }),
  ])
  return <LoginForm business={{ name: business.name, tagline: business.tagline }} storeNames={stores.map((s) => s.name)} />
}
