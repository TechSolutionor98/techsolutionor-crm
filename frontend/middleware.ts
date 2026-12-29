import { NextRequest, NextResponse } from 'next/server';

export function middleware(request: NextRequest) {
  const pathname = request.nextUrl.pathname;
  const hasSession = Boolean(request.cookies.get('partnership_admin_session')?.value);
  if (pathname.startsWith('/admin') && !hasSession) return NextResponse.redirect(new URL('/login', request.url));
  if (pathname === '/login' && hasSession) return NextResponse.redirect(new URL('/admin', request.url));
  return NextResponse.next();
}

export const config = { matcher: ['/admin/:path*', '/login'] };
