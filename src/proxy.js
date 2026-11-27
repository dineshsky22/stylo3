import { NextResponse } from 'next/server'

// Quick check before pages load: no session cookie -> login screen.
// The real check (valid, unexpired session in the database) happens on every page and API call.
export default function proxy(request) {
  const hasSession = request.cookies.has('stylo3_session')
  if (!hasSession && request.nextUrl.pathname !== '/login') {
    return NextResponse.redirect(new URL('/login', request.url))
  }
  return NextResponse.next()
}

export const config = {
  matcher: ['/((?!api|_next/static|_next/image|favicon.ico|.*\.(?:png|svg|jpg|ico)$).*)'],
}
