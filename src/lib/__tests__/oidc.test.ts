import { describe, expect, it, beforeAll } from 'vitest';
import { SignJWT, createLocalJWKSet, exportJWK, generateKeyPair, type JWTVerifyGetKey } from 'jose';
import { verifyIdToken, getTenantId } from '@/lib/oidc';

const TENANT = '11111111-2222-3333-4444-555555555555';
const OTHER_TENANT = '99999999-2222-3333-4444-555555555555';
const CLIENT = 'aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee';
const NONCE = 'n0nce';

let keys: JWTVerifyGetKey;
let privateKey: CryptoKey;
let foreignKey: CryptoKey;

beforeAll(async () => {
  const pair = await generateKeyPair('RS256');
  privateKey = pair.privateKey as CryptoKey;
  foreignKey = (await generateKeyPair('RS256')).privateKey as CryptoKey;
  const jwk = { ...(await exportJWK(pair.publicKey)), kid: 'k1', alg: 'RS256', use: 'sig' };
  keys = createLocalJWKSet({ keys: [jwk] });
});

// An id_token shaped like the ones Entra ID v2 issues
function idToken(over: Record<string, unknown> = {}, key?: CryptoKey) {
  const { iss = `https://login.microsoftonline.com/${TENANT}/v2.0`, aud = CLIENT,
    exp = '10m', sub = 'pairwise-sub', ...claims } = over as any;
  let jwt = new SignJWT({ tid: TENANT, nonce: NONCE, ...claims })
    .setProtectedHeader({ alg: 'RS256', kid: 'k1' })
    .setIssuedAt()
    .setIssuer(iss)
    .setAudience(aud);
  if (exp !== null) jwt = jwt.setExpirationTime(exp);
  if (sub) jwt = jwt.setSubject(sub);
  return jwt.sign(key ?? privateKey);
}

const check = () => ({ tenantId: TENANT, clientId: CLIENT, nonce: NONCE, keys });

describe('verifyIdToken', () => {
  it('accepts a token from the configured tenant and returns only the subject', async () => {
    await expect(verifyIdToken(await idToken(), check())).resolves.toBe('pairwise-sub');
  });

  it.each([
    ['signed with a foreign key', () => idToken({}, foreignKey)],
    ['issued by another tenant', () => idToken({ iss: `https://login.microsoftonline.com/${OTHER_TENANT}/v2.0`, tid: OTHER_TENANT })],
    ['right issuer but another tid', () => idToken({ tid: OTHER_TENANT })],
    ['for another application', () => idToken({ aud: 'other-client' })],
    ['with another nonce (replayed)', () => idToken({ nonce: 'old' })],
    ['expired', () => idToken({ exp: Math.floor(Date.now() / 1000) - 3600 })],
    ['without expiry', () => idToken({ exp: null })],
    ['without subject', () => idToken({ sub: '' })],
  ])('rejects a token %s', async (_label, make) => {
    await expect(verifyIdToken(await make(), check())).rejects.toThrow();
  });

  it('rejects an unsigned token (alg none)', async () => {
    const header = Buffer.from(JSON.stringify({ alg: 'none' })).toString('base64url');
    const body = Buffer.from(JSON.stringify({
      iss: `https://login.microsoftonline.com/${TENANT}/v2.0`, aud: CLIENT, tid: TENANT,
      nonce: NONCE, sub: 'x', exp: Math.floor(Date.now() / 1000) + 600,
    })).toString('base64url');
    await expect(verifyIdToken(`${header}.${body}.`, check())).rejects.toThrow();
  });

  it('refuses to run without a nonce or client id', async () => {
    const token = await idToken();
    await expect(verifyIdToken(token, { ...check(), nonce: '' })).rejects.toThrow();
    await expect(verifyIdToken(token, { ...check(), clientId: '' })).rejects.toThrow();
  });
});

describe('getTenantId', () => {
  it('requires the Directory (tenant) ID GUID', () => {
    process.env.AZURE_AD_TENANT_ID = 'wspa.onmicrosoft.com';
    expect(() => getTenantId()).toThrow(/GUID/);
    process.env.AZURE_AD_TENANT_ID = ` ${TENANT.toUpperCase()} `;
    expect(getTenantId()).toBe(TENANT);
  });
});
