import { describe, expect, it, vi } from 'vitest';
import { BadRequestException, NotFoundException, UnauthorizedException } from '@nestjs/common';
import { SessionService } from './session.service.js';

/**
 * El reuso de un refresh token ya rotado debe revocar la familia completa.
 * Es la defensa contra una cadena de tokens robada.
 */
describe('SessionService.refresh', () => {
  function createService(overrides: { findByHash: any; revokeFamily: any }) {
    const jwtService = {
      verify: vi.fn(() => ({ sub: 'user-1', type: 'refresh' })),
    };
    const refreshTokenRepository = {
      findByHash: overrides.findByHash,
      revokeFamily: overrides.revokeFamily,
    };

    return new SessionService(
      {} as any,
      jwtService as any,
      {} as any,
      refreshTokenRepository as any,
      {} as any,
      {} as any,
      {} as any,
      {} as any,
      {} as any,
      {} as any,
    );
  }

  it('revoca la familia cuando el token ya fue rotado', async () => {
    const revokeFamily = vi.fn(async () => {});
    const service = createService({
      findByHash: vi.fn(async () => ({
        id: 'rt-1',
        user_id: 'user-1',
        expires_at: new Date(Date.now() + 60_000),
        revoked: true,
        family_id: 'family-1',
      })),
      revokeFamily,
    });

    await expect(service.refresh('token-viejo')).rejects.toBeInstanceOf(UnauthorizedException);
    expect(revokeFamily).toHaveBeenCalledWith('family-1');
  });

  it('rechaza un token que no existe sin tocar la familia', async () => {
    const revokeFamily = vi.fn(async () => {});
    const service = createService({
      findByHash: vi.fn(async () => undefined),
      revokeFamily,
    });

    await expect(service.refresh('token-inexistente')).rejects.toBeInstanceOf(UnauthorizedException);
    expect(revokeFamily).not.toHaveBeenCalled();
  });

  it('rechaza un token expirado', async () => {
    const revokeFamily = vi.fn(async () => {});
    const service = createService({
      findByHash: vi.fn(async () => ({
        id: 'rt-1',
        user_id: 'user-1',
        expires_at: new Date(Date.now() - 1000),
        revoked: false,
        family_id: 'family-1',
      })),
      revokeFamily,
    });

    await expect(service.refresh('token-expirado')).rejects.toThrow('expirado');
    expect(revokeFamily).not.toHaveBeenCalled();
  });
});

describe('SessionService: sesiones activas', () => {
  function createService(repo: Record<string, any>) {
    return new SessionService(
      {} as any,
      {} as any,
      {} as any,
      repo as any,
      {} as any,
      {} as any,
      {} as any,
      {} as any,
      {} as any,
      {} as any,
    );
  }

  const row = (id: string, lastUsed: string) => ({
    id,
    ip_address: '10.0.0.1',
    user_agent: 'Mozilla/5.0',
    last_used_at: new Date(lastUsed),
    created_at: new Date('2026-12-01T00:00:00Z'),
    expires_at: new Date('2026-12-31T00:00:00Z'),
  });

  it('lista la sesión actual primero y luego por actividad', async () => {
    const service = createService({
      listActiveSessions: vi.fn(async () => [
        row('old', '2026-12-10T00:00:00Z'),
        row('recent', '2026-12-14T00:00:00Z'),
        row('mine', '2026-12-12T00:00:00Z'),
      ]),
    });

    const sessions = await service.listSessions('user-1', 'mine');
    expect(sessions.map((s) => [s.id, s.current])).toEqual([
      ['mine', true],
      ['recent', false],
      ['old', false],
    ]);
  });

  it('no deja cerrar la sesión actual desde la lista', async () => {
    const revokeFamilyForUser = vi.fn(async () => 1);
    const service = createService({ revokeFamilyForUser });

    await expect(service.revokeSession('user-1', 'mine', 'mine')).rejects.toBeInstanceOf(
      BadRequestException,
    );
    expect(revokeFamilyForUser).not.toHaveBeenCalled();
  });

  it('responde 404 si la sesión no es del usuario o ya estaba cerrada', async () => {
    const service = createService({ revokeFamilyForUser: vi.fn(async () => 0) });
    await expect(service.revokeSession('user-1', 'ajena', 'mine')).rejects.toBeInstanceOf(
      NotFoundException,
    );
  });

  it('cierra las demás sesiones conservando la actual', async () => {
    const revokeOtherFamilies = vi.fn(async () => 2);
    const service = createService({ revokeOtherFamilies });

    const result = await service.revokeOtherSessions('user-1', 'mine');
    expect(revokeOtherFamilies).toHaveBeenCalledWith('user-1', 'mine');
    expect(result.sessions).toBe(2);
    await expect(service.revokeOtherSessions('user-1')).rejects.toBeInstanceOf(BadRequestException);
  });
});

describe('SessionService: verificación de correo', () => {
  function setup(user: Record<string, any> | null) {
    const userRepository = {
      findById: vi.fn(async () => user),
      findByVerificationToken: vi.fn(async () => user),
      setEmailVerificationToken: vi.fn(),
      setEmailVerified: vi.fn(),
      requestEmailChange: vi.fn(),
      confirmEmailChange: vi.fn(),
    };
    const emailService = { sendEmailVerification: vi.fn() };
    const companyService = { getUserCompanies: vi.fn(async () => [{ id: 'c-1' }]) };
    const auditLogService = { log: vi.fn() };
    const service = new SessionService(
      userRepository as any,
      {} as any,
      {} as any,
      {} as any,
      {} as any,
      companyService as any,
      auditLogService as any,
      {} as any,
      emailService as any,
      {} as any,
    );
    return { service, userRepository, emailService, auditLogService };
  }

  const pending = { id: 'u-1', email: 'ana@acme.co', email_verified: false, pending_email: null };

  it('al registrarse envía el enlace y guarda solo el hash del token', async () => {
    const { service, userRepository, emailService } = setup(pending);
    await service.sendEmailVerification('u-1', 'signup');

    const [, sentToken, purpose] = emailService.sendEmailVerification.mock.calls[0]!;
    const [, storedHash] = userRepository.setEmailVerificationToken.mock.calls[0]!;
    expect(purpose).toBe('signup');
    expect(storedHash).not.toBe(sentToken);
    expect(storedHash).toMatch(/^[a-f0-9]{64}$/);
  });

  it('no envía nada si el correo ya está verificado', async () => {
    const { service, emailService } = setup({ ...pending, email_verified: true });
    expect(await service.sendEmailVerification('u-1')).toBeNull();
    expect(emailService.sendEmailVerification).not.toHaveBeenCalled();
  });

  it('reenviar va al correo nuevo si hay un cambio pendiente, o al actual si falta verificarlo', async () => {
    const change = setup({ ...pending, email_verified: true, pending_email: 'nuevo@acme.co' });
    await expect(change.service.resendEmailVerification('u-1')).resolves.toEqual({ email: 'nuevo@acme.co' });
    expect(change.emailService.sendEmailVerification).toHaveBeenCalledWith('nuevo@acme.co', expect.any(String), 'change');

    const current = setup(pending);
    await expect(current.service.resendEmailVerification('u-1')).resolves.toEqual({ email: 'ana@acme.co' });
    expect(current.emailService.sendEmailVerification).toHaveBeenCalledWith('ana@acme.co', expect.any(String), 'verify');

    const done = setup({ ...pending, email_verified: true });
    await expect(done.service.resendEmailVerification('u-1')).rejects.toThrow('ya está verificado');
  });

  it('el enlace verifica el correo actual o aplica el cambio pendiente', async () => {
    const current = setup(pending);
    await expect(current.service.verifyEmail('tok')).resolves.toMatchObject({ changed: false, email: 'ana@acme.co' });
    expect(current.userRepository.setEmailVerified).toHaveBeenCalledWith('u-1');
    expect(current.userRepository.confirmEmailChange).not.toHaveBeenCalled();
    expect(current.auditLogService.log).toHaveBeenCalledWith(expect.objectContaining({ action: 'EMAIL_VERIFIED' }));

    const change = setup({ ...pending, pending_email: 'nuevo@acme.co' });
    await expect(change.service.verifyEmail('tok')).resolves.toMatchObject({ changed: true, email: 'nuevo@acme.co' });
    expect(change.userRepository.confirmEmailChange).toHaveBeenCalledWith('u-1', 'nuevo@acme.co');
  });

  it('rechaza enlaces vencidos o inexistentes', async () => {
    const expired = setup({ ...pending, email_verification_expires_at: new Date(Date.now() - 1000) });
    await expect(expired.service.verifyEmail('tok')).rejects.toBeInstanceOf(UnauthorizedException);
    expect(expired.userRepository.setEmailVerified).not.toHaveBeenCalled();

    const missing = setup(null);
    await expect(missing.service.verifyEmail('tok')).rejects.toBeInstanceOf(UnauthorizedException);
    await expect(missing.service.verifyEmail('')).rejects.toBeInstanceOf(UnauthorizedException);
  });
});
