import { NextResponse } from 'next/server'

// Quick check before pages load: no session cookie -> login screen.
// The real check (valid, unexpired session in the database) happens on every page and API call.
export default function proxy(request) {
  const hasSession = request.cookies.has('stylo3_session')
  const path = request.nextUrl.pathname
  if (!hasSession && path !== '/login') {
    const to = new URL('/login', request.url)
    // A scanned membership card opens again after signing in
    if (path.startsWith('/m/')) to.searchParams.set('next', path)
    return NextResponse.redirect(to)
  }
  return NextResponse.next()
}

export const config = {
  matcher: ['/((?!api|_next/static|_next/image|favicon.ico|.*\.(?:png|svg|jpg|ico)$).*)'],
}
