import { createRemoteJWKSet, jwtVerify, type JWTVerifyGetKey } from 'jose';

// The sign-in is a yes/no gate: "does this account belong to the configured
// Entra ID tenant?". The app asks only for the `openid` scope, reads no profile
// data (no Microsoft Graph, no name, no e-mail) and trusts the id_token only
// after checking its signature, issuer, audience, tenant, nonce and expiry.

const GUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

// The tenant must be the Directory (tenant) ID (a GUID): the id_token's issuer
// and `tid` claim always carry the GUID, never a domain name
export function getTenantId(): string {
  const tenantId = (process.env.AZURE_AD_TENANT_ID || '').trim();
  if (!GUID.test(tenantId)) {
    throw new Error('AZURE_AD_TENANT_ID must be the Directory (tenant) ID (GUID)');
  }
  return tenantId.toLowerCase();
}

// Microsoft's public signing keys for the tenant, fetched once and cached by jose
// (it refetches on an unknown key id, so key rotation needs no restart)
const jwksCache = new Map<string, JWTVerifyGetKey>();
function tenantKeys(tenantId: string): JWTVerifyGetKey {
  let jwks = jwksCache.get(tenantId);
  if (!jwks) {
    jwks = createRemoteJWKSet(new URL(`https://login.microsoftonline.com/${tenantId}/discovery/v2.0/keys`));
    jwksCache.set(tenantId, jwks);
  }
  return jwks;
}

export interface IdTokenCheck {
  tenantId: string;
  clientId: string;
  nonce: string;
  keys?: JWTVerifyGetKey;  // tests pass local keys
}

// Returns the account's pairwise subject (unique per app, says nothing about the
// person) or throws when any check fails
export async function verifyIdToken(idToken: string, check: IdTokenCheck): Promise<string> {
  if (!check.clientId) throw new Error('Azure AD Client ID not configured');
  if (!check.nonce) throw new Error('Missing sign-in nonce');
  const { payload } = await jwtVerify(idToken, check.keys ?? tenantKeys(check.tenantId), {
    algorithms: ['RS256'],
    issuer: `https://login.microsoftonline.com/${check.tenantId}/v2.0`,
    audience: check.clientId,
    clockTolerance: 60,
    requiredClaims: ['exp'],
  });
  if (String(payload.tid || '').toLowerCase() !== check.tenantId) {
    throw new Error('id_token issued for another tenant');
  }
  if (payload.nonce !== check.nonce) {
    throw new Error('id_token nonce mismatch');
  }
  if (typeof payload.sub !== 'string' || !payload.sub) {
    throw new Error('id_token without subject');
  }
  return payload.sub;
}
