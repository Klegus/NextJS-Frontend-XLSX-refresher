import { NextRequest, NextResponse } from 'next/server';
import { publicUrl } from '@/lib/msauth-server';

// The session cookie is httpOnly, so it can only be cleared by the server.
// POST only, and only from this site: a link or form on another site cannot log a student out.
export async function POST(request: NextRequest) {
  const origin = request.headers.get('origin');
  if (origin && origin !== publicUrl('/').origin) {
    return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
  }
  const response = NextResponse.redirect(publicUrl('/login'), 303);
  response.cookies.set({ name: 'auth-token', value: '', path: '/', maxAge: 0, httpOnly: true });
  response.headers.set('Cache-Control', 'no-store');
  return response;
}
