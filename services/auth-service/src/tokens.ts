import { createHash, randomBytes, randomInt, randomUUID } from 'node:crypto';
import { SignJWT, exportJWK, importPKCS8, importSPKI, type JWK } from 'jose';
import type { Db, DbClient } from '@ccs/shared';
import { config } from './config.js';

const privatePem = Buffer.from(config.JWT_PRIVATE_KEY_B64, 'base64').toString('utf8');
const publicPem = Buffer.from(config.JWT_PUBLIC_KEY_B64, 'base64').toString('utf8');
const privateKey = await importPKCS8(privatePem, 'ES256');
const publicKey = await importSPKI(publicPem, 'ES256', { extractable: true });
const KID = createHash('sha256').update(publicPem).digest('hex').slice(0, 16);

export async function jwks(): Promise<{ keys: JWK[] }> {
  const jwk = await exportJWK(publicKey);
  return { keys: [{ ...jwk, kid: KID, alg: 'ES256', use: 'sig' }] };
}

export interface TokenUser {
  id: string;
  email: string;
  role: string;
  first_name: string;
  last_name: string;
  email_verified_at: Date | null;
}

export async function signAccessToken(u: TokenUser, familyId: string): Promise<string> {
  return new SignJWT({
    role: u.role,
    email: u.email,
    name: `${u.first_name} ${u.last_name}`.trim(),
    ev: Boolean(u.email_verified_at),
    sid: familyId,
  })
    .setProtectedHeader({ alg: 'ES256', kid: KID })
    .setSubject(u.id)
    .setIssuer(config.JWT_ISSUER)
    .setAudience(config.JWT_AUDIENCE)
    .setIssuedAt()
    .setExpirationTime(config.ACCESS_TOKEN_TTL)
    .setJti(randomUUID())
    .sign(privateKey);
}

export const sha256 = (s: string) => createHash('sha256').update(s).digest('hex');
export const opaqueToken = () => randomBytes(48).toString('base64url');
export const otpCode = () => String(randomInt(0, 1_000_000)).padStart(6, '0');

export async function issueRefreshToken(
  db: DbClient,
  userId: string,
  familyId: string,
  meta: { ip?: string; userAgent?: string },
): Promise<{ token: string; id: string; expiresAt: Date }> {
  const token = opaqueToken();
  const expiresAt = new Date(Date.now() + config.REFRESH_TOKEN_TTL_DAYS * 86_400_000);
  const r = await db.query(
    `INSERT INTO refresh_tokens (user_id, family_id, token_hash, expires_at, ip, user_agent)
     VALUES ($1,$2,$3,$4,$5,$6) RETURNING id`,
    [userId, familyId, sha256(token), expiresAt, meta.ip ?? null, meta.userAgent?.slice(0, 300) ?? null],
  );
  return { token, id: r.rows[0].id, expiresAt };
}

export async function revokeAllForUser(db: Db | DbClient, userId: string, reason: string) {
  await db.query(
    `UPDATE refresh_tokens SET revoked_at = now(), revoked_reason = $2 WHERE user_id = $1 AND revoked_at IS NULL`,
    [userId, reason],
  );
}
