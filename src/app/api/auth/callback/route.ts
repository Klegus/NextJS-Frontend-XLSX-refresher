import { NextRequest, NextResponse } from 'next/server';
import {
  createAuthToken, SERVER_REDIRECT_URI, OAUTH_COOKIES,
  OAUTH_NONCE_COOKIE, OAUTH_STATE_COOKIE, OAUTH_VERIFIER_COOKIE, oauthEndpoint, publicUrl,
} from '@/lib/msauth-server';
import { getTenantId, verifyIdToken } from '@/lib/oidc';

// Only a fixed code goes to the login page; details stay in the server log
function loginError(code: 'expired' | 'failed', detail?: string) {
  if (detail) console.error('Sign-in failed:', detail);
  const response = NextResponse.redirect(publicUrl(`/login?error=${code}`));
  clearOAuthCookies(response);
  return response;
}

function clearOAuthCookies(response: NextResponse) {
  for (const name of OAUTH_COOKIES) {
    response.cookies.set({ name, value: '', path: '/api/auth', maxAge: 0, httpOnly: true });
  }
}

// Issues the session cookie and sends the user to the home page
async function signIn(subject: string) {
  const response = NextResponse.redirect(publicUrl('/'), { status: 302 });
  response.headers.set('Cache-Control', 'no-store, no-cache, must-revalidate, proxy-revalidate, max-age=0');
  response.headers.set('Pragma', 'no-cache');
  response.cookies.set({
    name: 'auth-token',
    value: await createAuthToken(subject),
    httpOnly: true,
    secure: process.env.NODE_ENV === 'production',
    maxAge: 60 * 60 * 24, // 24 h
    path: '/',
    sameSite: 'lax',
  });
  clearOAuthCookies(response);
  return response;
}

export async function GET(request: NextRequest) {
  const searchParams = request.nextUrl.searchParams;
  const code = searchParams.get('code');
  const error = searchParams.get('error');

  // The state must match the one issued by /api/auth/login (login CSRF protection)
  const expectedState = request.cookies.get(OAUTH_STATE_COOKIE)?.value;
  const codeVerifier = request.cookies.get(OAUTH_VERIFIER_COOKIE)?.value;
  const nonce = request.cookies.get(OAUTH_NONCE_COOKIE)?.value;
  if (!error && (!expectedState || !codeVerifier || !nonce || searchParams.get('state') !== expectedState)) {
    return loginError('expired');
  }
  if (error) {
    return loginError('failed', searchParams.get('error_description') || error);
  }
  if (!code) {
    return loginError('failed', 'No authorization code received');
  }

  try {
    const clientId = process.env.AZURE_AD_CLIENT_ID || '';
    const tokenResponse = await fetch(oauthEndpoint('token'), {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        client_id: clientId,
        client_secret: process.env.AZURE_AD_CLIENT_SECRET || '',
        code,
        redirect_uri: SERVER_REDIRECT_URI,
        grant_type: 'authorization_code',
        code_verifier: codeVerifier || '',
      }).toString(),
    });
    const tokenData = await tokenResponse.json().catch(() => ({}));
    if (!tokenResponse.ok) {
      throw new Error(tokenData.error_description || `Token endpoint returned ${tokenResponse.status}`);
    }
    if (typeof tokenData.id_token !== 'string') {
      throw new Error('Token response without id_token');
    }

    // Membership check: a valid id_token signed by Microsoft for this app and
    // issued by the configured tenant. Nothing else about the user is read.
    const subject = await verifyIdToken(tokenData.id_token, {
      tenantId: getTenantId(), clientId, nonce: nonce || '',
    });
    return await signIn(subject);
  } catch (err: any) {
    return loginError('failed', err?.message);
  }
}
