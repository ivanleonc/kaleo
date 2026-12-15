import { Injectable, Logger } from '@nestjs/common';
import { RegistrationService } from './registration.service.js';
import { SessionService } from './session.service.js';
import { PasswordService } from './password.service.js';

@Injectable() 
export class AuthService {
  constructor(
    private registrationService: RegistrationService,
    private sessionService: SessionService,
    private passwordService: PasswordService,
  ) {}

  private readonly logger = new Logger(AuthService.name);

  async register(email: string, passwordPlain: string, name?: string) {
    const result = await this.registrationService.register(email, passwordPlain, name);
    // El correo de verificación no debe hacer fallar el registro: si no sale,
    // la persona puede reenviarlo desde el aviso de la app.
    try {
      await this.sessionService.sendEmailVerification(result.user.id, 'signup');
    } catch (error) {
      this.logger.error(
        `Registro ${result.user.id}: no se pudo enviar la verificación: ${(error as Error).message}`,
      );
    }
    return result;
  }

  login(email: string, passwordPlain: string, ip?: string, userAgent?: string) {
    return this.sessionService.login(email, passwordPlain, ip, userAgent);
  }

  refresh(refreshToken: string, ip?: string, userAgent?: string) {
    return this.sessionService.refresh(refreshToken, ip, userAgent);
  }

  listSessions(userId: string, currentSessionId?: string) {
    return this.sessionService.listSessions(userId, currentSessionId);
  }

  revokeSession(userId: string, sessionId: string, currentSessionId?: string) {
    return this.sessionService.revokeSession(userId, sessionId, currentSessionId);
  }

  revokeOtherSessions(userId: string, currentSessionId?: string) {
    return this.sessionService.revokeOtherSessions(userId, currentSessionId);
  }

  logout(userId: string, accessToken: string, refreshToken?: string) {
    return this.sessionService.logout(userId, accessToken, refreshToken);
  }

  getProfile(userId: string) {
    return this.sessionService.getProfile(userId);
  }

  updateProfile(userId: string, data: {
    name?: string; email?: string; phone?: string; avatar_url?: string;
    position?: string; document_type?: string; document_number?: string;
    timezone?: string; locale?: string;
  }) {
    return this.sessionService.updateProfile(userId, data);
  }

  resendEmailVerification(userId: string) {
    return this.sessionService.resendEmailVerification(userId);
  }

  verifyEmail(token: string) {
    return this.sessionService.verifyEmail(token);
  }

  cancelEmailChange(userId: string) {
    return this.sessionService.cancelEmailChange(userId);
  }

  changeTemporaryPassword(userId: string, newPasswordPlain: string) {
    return this.passwordService.changeTemporaryPassword(userId, newPasswordPlain);
  }

  changePassword(
    userId: string,
    currentPassword: string,
    newPasswordPlain: string,
    currentSessionId?: string,
  ) {
    return this.passwordService.changePassword(
      userId,
      currentPassword,
      newPasswordPlain,
      currentSessionId,
    );
  }

  requestPasswordReset(email: string) {
    return this.passwordService.requestPasswordReset(email);
  }

  resetPassword(email: string, token: string, newPasswordPlain: string) {
    return this.passwordService.resetPassword(email, token, newPasswordPlain);
  }
}
