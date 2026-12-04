/** Every page but sign-in needs the admin cookie (the API checks the token itself). */
import { NextResponse, type NextRequest } from 'next/server';

export function middleware(req: NextRequest) {
  if (!req.cookies.get('thaw_admin')) return NextResponse.redirect(new URL('/login', req.url));
  return NextResponse.next();
}

export const config = { matcher: ['/((?!login|_next/|favicon).*)'] };
