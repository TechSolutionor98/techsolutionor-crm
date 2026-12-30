import { NextRequest, NextResponse } from 'next/server';

const ADMIN_COOKIE = 'partnership_admin_session';

export function middleware(request: NextRequest) {
  const pathname = request.nextUrl.pathname;
  const hasSession = Boolean(request.cookies.get(ADMIN_COOKIE)?.value);

  // Guard protected pages: no cookie -> sign-in.
  if (pathname.startsWith('/admin') && !hasSession) {
    return NextResponse.redirect(new URL('/login', request.url));
  }

  // Do NOT redirect /login -> /admin on cookie presence alone.
  // An expired or revoked cookie still passes this check, which caused an infinite
  // login/admin redirect loop. Express is the single source of truth for session
  // validity; the login page verifies the session server-side before offering access.
  if (pathname === '/login') {
    return NextResponse.next();
  }

  return NextResponse.next();
}

export const config = { matcher: ['/admin/:path*', '/login'] };