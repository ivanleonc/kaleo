import { Injectable } from '@nestjs/common';
import { DataSource } from 'typeorm';
import { InjectDataSource } from '@nestjs/typeorm';
import { sha256 } from '../../common/utils/crypto.js';

export interface StoredRefreshToken {
  id: string;
  user_id: string;
  expires_at: Date;
  revoked: boolean;
  family_id: string;
}

export interface RefreshTokenMetadata {
  familyId?: string;
  ipAddress?: string;
  userAgent?: string;
}

export interface ActiveSessionRow {
  id: string;
  ip_address: string | null;
  user_agent: string | null;
  last_used_at: Date;
  created_at: Date;
  expires_at: Date;
}

@Injectable()
export class RefreshTokenRepository {
  constructor(@InjectDataSource('auth') private dataSource: DataSource) {}

  async create(
    userId: string,
    token: string,
    expiresAt: Date,
    metadata: RefreshTokenMetadata = {},
  ) {
    const tokenHash = sha256(token);
    const result = await this.dataSource.query(
      `INSERT INTO refresh_tokens
         (user_id, token_hash, expires_at, family_id, ip_address, user_agent, last_used_at)
       VALUES ($1, $2, $3, COALESCE($4::uuid, gen_random_uuid()), $5, $6, NOW())
       RETURNING id, user_id, expires_at, created_at, family_id`,
      [
        userId,
        tokenHash,
        expiresAt,
        metadata.familyId ?? null,
        metadata.ipAddress ?? null,
        metadata.userAgent ?? null,
      ],
    );
    return result[0];
  }

  /**
   * Busca el token aunque esté revocado: es lo que permite detectar reuso.
   */
  async findByHash(token: string): Promise<StoredRefreshToken | undefined> {
    const tokenHash = sha256(token);
    const result = await this.dataSource.query(
      `SELECT id, user_id, expires_at, revoked, family_id
       FROM refresh_tokens
       WHERE token_hash = $1`,
      [tokenHash],
    );
    return result[0];
  }

  async revoke(token: string) {
    const tokenHash = sha256(token);
    await this.dataSource.query(
      `UPDATE refresh_tokens SET revoked = TRUE WHERE token_hash = $1`,
      [tokenHash],
    );
  }

  async revokeFamily(familyId: string) {
    await this.dataSource.query(
      `UPDATE refresh_tokens SET revoked = TRUE
       WHERE family_id = $1 AND revoked = FALSE`,
      [familyId],
    );
  }

  async revokeAllForUser(userId: string) {
    await this.dataSource.query(
      `UPDATE refresh_tokens SET revoked = TRUE WHERE user_id = $1`,
      [userId],
    );
  }

  /**
   * Sesiones activas del usuario: una por familia de refresh tokens con al
   * menos un token vigente. Los datos de dispositivo salen del token más
   * reciente de la familia.
   */
  async listActiveSessions(userId: string): Promise<ActiveSessionRow[]> {
    return this.dataSource.query(
      `SELECT DISTINCT ON (family_id)
              family_id AS id,
              ip_address,
              user_agent,
              COALESCE(last_used_at, created_at) AS last_used_at,
              (SELECT MIN(f.created_at) FROM refresh_tokens f
                WHERE f.family_id = t.family_id) AS created_at,
              expires_at
         FROM refresh_tokens t
        WHERE user_id = $1 AND revoked = FALSE AND expires_at > NOW()
        ORDER BY family_id, created_at DESC`,
      [userId],
    );
  }

  /** Revoca una sesión del usuario. Devuelve cuántos tokens se revocaron. */
  async revokeFamilyForUser(userId: string, familyId: string): Promise<number> {
    const rows = await this.dataSource.query(
      `UPDATE refresh_tokens SET revoked = TRUE
        WHERE user_id = $1 AND family_id = $2 AND revoked = FALSE
        RETURNING id`,
      [userId, familyId],
    );
    return Array.isArray(rows) ? rows.length : 0;
  }

  /** Revoca todas las sesiones del usuario salvo `keepFamilyId`. */
  async revokeOtherFamilies(userId: string, keepFamilyId: string): Promise<number> {
    const rows = await this.dataSource.query(
      `SELECT COUNT(DISTINCT family_id)::int AS sessions
         FROM refresh_tokens
        WHERE user_id = $1 AND family_id <> $2 AND revoked = FALSE AND expires_at > NOW()`,
      [userId, keepFamilyId],
    );
    await this.dataSource.query(
      `UPDATE refresh_tokens SET revoked = TRUE
        WHERE user_id = $1 AND family_id <> $2 AND revoked = FALSE`,
      [userId, keepFamilyId],
    );
    return rows[0]?.sessions ?? 0;
  }

  async cleanup() {
    await this.dataSource.query(
      `DELETE FROM refresh_tokens WHERE expires_at < NOW() OR revoked = TRUE`,
    );
  }
}
