import { Injectable } from '@nestjs/common';
import { DataSource } from 'typeorm';
import { InjectDataSource } from '@nestjs/typeorm';
import { buildDynamicUpdate } from '../../common/utils/sql.helper.js';
// db.ts disponible para uso tipado: import { row, rows } from '../../common/utils/db.js'
// Los métodos de este repositorio siguen el patrón legacy result[0]/result[]
// para no romper los servicios de auth que usan los retornos como `any`.
// Migración a tipos explícitos: tarea pendiente cuando se defina UserRow en un tipo compartido.

@Injectable()
export class UserRepository {
  constructor(@InjectDataSource('auth') private dataSource: DataSource) {}

  async findByEmail(email: string) {
    const result = await this.dataSource.query(
      `SELECT id, email, name, password_hash, must_change_password, email_verified,
              failed_login_attempts, locked_until, password_changed_at,
              phone, avatar_url, position, document_type, document_number,
              timezone, locale, pending_email, is_super_admin
       FROM users WHERE lower(email) = lower($1) AND deleted_at IS NULL`,
      [email],
    );
    return result[0];
  }

  async findById(userId: string) {
    const result = await this.dataSource.query(
      `SELECT id, email, name, must_change_password, email_verified, password_changed_at,
              phone, avatar_url, position, document_type, document_number,
              timezone, locale, pending_email, locked_until, is_super_admin
       FROM users WHERE id = $1 AND deleted_at IS NULL`,
      [userId],
    );
    return result[0] || null;
  }

  /**
   * Fuente de verdad del flag super-admin (una sola query indexada por PK).
   * Se usa en el miss-path de CompanyAccessGuard y en SuperAdminGuard para
   * no depender del claim del JWT (que puede tener hasta 15 min de atraso).
   */
  async isSuperAdmin(userId: string): Promise<boolean> {
    const result = await this.dataSource.query(
      `SELECT is_super_admin FROM users WHERE id = $1 AND deleted_at IS NULL`,
      [userId],
    );
    return result[0]?.is_super_admin === true;
  }



  async create(email: string, passwordHash: string, name?: string) {
    const result = await this.dataSource.query(
      `INSERT INTO users (email, password_hash, name, must_change_password) 
       VALUES ($1, $2, $3, FALSE) 
       RETURNING id, email, name, must_change_password`,
      [email.trim().toLowerCase(), passwordHash, name || null],
    );
    return result[0];
  }

  async updatePassword(userId: string, newPasswordHash: string): Promise<void> {
    await this.dataSource.query(
      `UPDATE users SET password_hash = $1, password_changed_at = NOW() WHERE id = $2`,
      [newPasswordHash, userId],
    );
  }

  async setMustChangePassword(userId: string, value: boolean): Promise<void> {
    await this.dataSource.query(
      `UPDATE users SET must_change_password = $1 WHERE id = $2`,
      [value, userId],
    );
  }

  async updateTemporaryPassword(userId: string, newPasswordHash: string): Promise<void> {
    await this.dataSource.query(
      `UPDATE users SET password_hash = $1, must_change_password = FALSE, password_changed_at = NOW() WHERE id = $2`,
      [newPasswordHash, userId],
    );
  }

  async incrementFailedLoginAttempts(userId: string): Promise<void> {
    await this.dataSource.query(
      `UPDATE users SET failed_login_attempts = failed_login_attempts + 1 WHERE id = $1`,
      [userId],
    );
  }

  async lockAccount(userId: string, lockMinutes: number = 15): Promise<void> {
    await this.dataSource.query(
      `UPDATE users SET locked_until = NOW() + ($2 || ' minutes')::interval WHERE id = $1`,
      [userId, String(lockMinutes)],
    );
  }

  async resetFailedLoginAttempts(userId: string): Promise<void> {
    await this.dataSource.query(
      `UPDATE users SET failed_login_attempts = 0, locked_until = NULL WHERE id = $1`,
      [userId],
    );
  }

  async updateLastLogin(userId: string): Promise<void> {
    await this.dataSource.query(
      `UPDATE users SET last_login_at = NOW() WHERE id = $1`,
      [userId],
    );
  }

  async setEmailVerified(userId: string): Promise<void> {
    await this.dataSource.query(
      `UPDATE users SET email_verified = TRUE, email_verification_token = NULL,
              email_verification_expires_at = NULL WHERE id = $1`,
      [userId],
    );
  }

  /** Token (ya hasheado) para verificar el correo actual; vence en 24 horas. */
  async setEmailVerificationToken(userId: string, tokenHash: string): Promise<void> {
    await this.dataSource.query(
      `UPDATE users SET email_verification_token = $1,
              email_verification_expires_at = NOW() + INTERVAL '24 hours'
       WHERE id = $2`,
      [tokenHash, userId],
    );
  }

  /**
   * Busca por el hash del token. También acepta el token en claro para los
   * enlaces emitidos antes de guardar solo el hash.
   */
  async findByVerificationToken(tokenHash: string, legacyToken: string) {
    const result = await this.dataSource.query(
      `SELECT id, email, name, email_verified, pending_email, email_verification_expires_at FROM users
       WHERE email_verification_token IN ($1, $2) AND deleted_at IS NULL`,
      [tokenHash, legacyToken],
    );
    return result[0] || null;
  }

  async requestEmailChange(userId: string, pendingEmail: string, tokenHash: string): Promise<void> {
    // NOTE: migration 015 must add column email_verification_expires_at (TIMESTAMPTZ) to users table
    await this.dataSource.query(
      `UPDATE users SET pending_email = $1, email_verification_token = $2,
              email_verification_expires_at = NOW() + INTERVAL '24 hours' WHERE id = $3`,
      [pendingEmail.trim().toLowerCase(), tokenHash, userId],
    );
  }

  async confirmEmailChange(userId: string, newEmail: string): Promise<void> {
    await this.dataSource.query(
      `UPDATE users SET email = $1, pending_email = NULL,
              email_verified = TRUE, email_verification_token = NULL,
              email_verification_expires_at = NULL
       WHERE id = $2`,
      [newEmail.trim().toLowerCase(), userId],
    );
  }

  async clearPendingEmail(userId: string): Promise<void> {
    await this.dataSource.query(
      `UPDATE users SET pending_email = NULL, email_verification_token = NULL,
              email_verification_expires_at = NULL WHERE id = $1`,
      [userId],
    );
  }

  async updateProfile(userId: string, data: {
    name?: string; email?: string; phone?: string; avatar_url?: string;
    position?: string; document_type?: string; document_number?: string;
    timezone?: string; locale?: string;
  }): Promise<void> {
    const normalized = data.email
      ? { ...data, email: data.email.trim().toLowerCase() }
      : data;
    const { updates, values, startIndex } = buildDynamicUpdate(
      normalized,
      ['name', 'email', 'phone', 'avatar_url', 'position', 'document_type', 'document_number', 'timezone', 'locale'],
      { nullEmptyStrings: true, extraSet: ['updated_at = NOW()'] },
    );

    if (updates.length === 1) return;

    values.push(userId);
    await this.dataSource.query(
      `UPDATE users SET ${updates.join(', ')} WHERE id = $${startIndex}`,
      values,
    );
  }
}
