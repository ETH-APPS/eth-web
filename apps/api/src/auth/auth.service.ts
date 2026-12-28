import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  Logger,
  UnauthorizedException,
} from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import argon2 from 'argon2';
import { createHash, randomBytes, randomUUID } from 'node:crypto';
import { Prisma, UserRole } from '../generated/prisma/client.js';
import { PrismaService } from '../database/prisma.service.js';
import type { LoginDto } from './dto/login.dto.js';
import type { GoogleAuthDto } from './dto/google-auth.dto.js';
import type { RegisterDto } from './dto/register.dto.js';
import type { AuthUser } from './auth-user.js';
import { GoogleTokenVerifier } from './google-token-verifier.js';
import { hashPassword } from './password.js';
import {
  authUserInclude,
  toAuthUser,
  type UserWithAuthContext,
} from './auth-user.mapper.js';

const ACCESS_TOKEN_SECONDS = 15 * 60;
const REFRESH_TOKEN_DAYS = 30;
const JWT_ISSUER = 'eth-cargo';
const JWT_AUDIENCE = 'eth-cargo-api';

function tokenHash(token: string): string {
  return createHash('sha256').update(token).digest('hex');
}

async function lockRefreshSession(
  transaction: Prisma.TransactionClient,
  hash: string,
) {
  const session = await transaction.refreshSession.findUnique({
    where: { tokenHash: hash },
    select: { id: true, familyId: true },
  });
  if (!session) return null;
  const familyId = session.familyId ?? session.id;
  // Serialize rotation, reuse detection and logout across API processes.
  await transaction.$queryRaw`SELECT pg_advisory_xact_lock(hashtextextended(${familyId}, 0))::text`;
  return transaction.refreshSession.findUnique({
    where: { tokenHash: hash },
    include: { user: { include: authUserInclude } },
  });
}

@Injectable()
export class AuthService {
  private readonly jwtSecret: string;
  private readonly logger = new Logger(AuthService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly jwt: JwtService,
    private readonly google: GoogleTokenVerifier,
  ) {
    const secret = process.env.JWT_ACCESS_SECRET;
    if (!secret || Buffer.byteLength(secret, 'utf8') < 32) {
      throw new Error('JWT_ACCESS_SECRET must contain at least 32 bytes');
    }
    this.jwtSecret = secret;
  }

  async register(input: RegisterDto) {
    const email = input.email.trim().toLowerCase();
    const passwordHash = await hashPassword(input.password);
    let user: UserWithAuthContext;
    try {
      user = await this.prisma.user.create({
        data: {
          email,
          firstName: input.firstName.trim(),
          lastName: input.lastName?.trim() || null,
          whatsapp: input.whatsapp?.trim() || null,
          passwordHash,
        },
        include: authUserInclude,
      });
    } catch (error) {
      if (
        error instanceof Prisma.PrismaClientKnownRequestError &&
        error.code === 'P2002'
      ) {
        throw new ConflictException('Email is already registered');
      }
      throw error;
    }
    return this.issueTokens(user);
  }

  async login(input: LoginDto) {
    const email = input.email.trim().toLowerCase();
    const user = await this.prisma.user.findUnique({
      where: { email },
      include: authUserInclude,
    });
    if (
      !user?.passwordHash ||
      !(await argon2.verify(user.passwordHash, input.password))
    ) {
      throw new UnauthorizedException('Invalid credentials');
    }
    return this.issueTokens(user);
  }

  async googleLogin(input: GoogleAuthDto) {
    const identity = await this.google.verify(input.idToken);
    const linked = await this.prisma.user.findUnique({
      where: { googleSub: identity.sub },
      include: authUserInclude,
    });
    if (linked) return this.issueTokens(linked);

    const existing = await this.prisma.user.findUnique({
      where: { email: identity.email },
    });
    if (existing) {
      throw new ConflictException({
        code: 'ACCOUNT_LINK_REQUIRED',
        message: 'Sign in with your password, then link Google to this account',
      });
    }
    if (input.acceptedTerms !== true) {
      throw new BadRequestException({
        code: 'TERMS_ACCEPTANCE_REQUIRED',
        message: 'Accept the terms before creating an account',
      });
    }

    try {
      const user = await this.prisma.user.create({
        data: {
          email: identity.email,
          firstName: identity.firstName,
          lastName: identity.lastName,
          googleSub: identity.sub,
        },
        include: authUserInclude,
      });
      return this.issueTokens(user);
    } catch (error) {
      if (
        error instanceof Prisma.PrismaClientKnownRequestError &&
        error.code === 'P2002'
      ) {
        const linkedAfterRace = await this.prisma.user.findUnique({
          where: { googleSub: identity.sub },
          include: authUserInclude,
        });
        if (linkedAfterRace) return this.issueTokens(linkedAfterRace);
        throw new ConflictException({
          code: 'ACCOUNT_LINK_REQUIRED',
          message:
            'Sign in with your password, then link Google to this account',
        });
      }
      throw error;
    }
  }

  async linkGoogle(userId: string, idToken: string): Promise<void> {
    const identity = await this.google.verify(idToken);
    const user = await this.prisma.user.findUnique({ where: { id: userId } });
    if (!user) throw new UnauthorizedException('Invalid access token');
    if (user.role !== UserRole.CUSTOMER) {
      throw new ForbiddenException('Google sign-in is for customers only');
    }
    if (user.email !== identity.email) {
      throw new ConflictException({
        code: 'GOOGLE_EMAIL_MISMATCH',
        message: 'Google email must match your account email',
      });
    }
    if (user.googleSub === identity.sub) return;
    if (user.googleSub) {
      throw new ConflictException('Another Google account is already linked');
    }
    try {
      const linked = await this.prisma.user.updateMany({
        where: { id: userId, googleSub: null },
        data: { googleSub: identity.sub },
      });
      if (linked.count !== 1) {
        throw new ConflictException('Another Google account is already linked');
      }
    } catch (error) {
      if (
        error instanceof Prisma.PrismaClientKnownRequestError &&
        error.code === 'P2002'
      ) {
        throw new ConflictException('Google account is already linked');
      }
      throw error;
    }
  }

  async refresh(refreshToken: string) {
    const nextRefreshToken = randomBytes(48).toString('base64url');
    const result = await this.prisma.$transaction(async (transaction) => {
      const session = await lockRefreshSession(
        transaction,
        tokenHash(refreshToken),
      );
      if (!session) return null;
      const now = new Date();
      const familyId = session.familyId ?? session.id;
      if (session.revokedAt) {
        await transaction.refreshSession.updateMany({
          where: { familyId, revokedAt: null },
          data: { revokedAt: now },
        });
        // Return instead of throwing so revocation commits before the 401.
        return { reusedFamilyId: familyId };
      }
      if (session.expiresAt <= now) return null;
      await transaction.refreshSession.update({
        where: { id: session.id },
        data: { revokedAt: now, familyId },
      });
      await transaction.refreshSession.create({
        data: {
          userId: session.userId,
          familyId,
          tokenHash: tokenHash(nextRefreshToken),
          expiresAt: new Date(
            now.getTime() + REFRESH_TOKEN_DAYS * 24 * 60 * 60 * 1000,
          ),
        },
      });
      return { user: session.user };
    });
    if (!result || 'reusedFamilyId' in result) {
      if (result) {
        this.logger.warn({
          event: 'auth.refresh_reuse_detected',
          familyId: result.reusedFamilyId,
        });
      }
      throw new UnauthorizedException('Invalid refresh token');
    }
    return this.tokenResponse(result.user, nextRefreshToken);
  }

  async logout(refreshToken: string): Promise<void> {
    await this.prisma.$transaction(async (transaction) => {
      const session = await lockRefreshSession(
        transaction,
        tokenHash(refreshToken),
      );
      if (!session) return;
      await transaction.refreshSession.updateMany({
        where: {
          OR: [
            { id: session.id },
            { familyId: session.familyId ?? session.id },
          ],
          revokedAt: null,
        },
        data: { revokedAt: new Date() },
      });
    });
  }

  async verifyAccessToken(token: string): Promise<AuthUser> {
    let payload: { sub?: string };
    try {
      payload = await this.jwt.verifyAsync<{ sub?: string }>(token, {
        secret: this.jwtSecret,
        issuer: JWT_ISSUER,
        audience: JWT_AUDIENCE,
      });
    } catch {
      throw new UnauthorizedException('Invalid access token');
    }
    if (!payload.sub) {
      throw new UnauthorizedException('Invalid access token');
    }
    const user = await this.prisma.user.findUnique({
      where: { id: payload.sub },
      include: authUserInclude,
    });
    if (!user) {
      throw new UnauthorizedException('Invalid access token');
    }
    return toAuthUser(user);
  }

  private async issueTokens(user: UserWithAuthContext) {
    const refreshToken = randomBytes(48).toString('base64url');
    await this.prisma.refreshSession.create({
      data: {
        userId: user.id,
        familyId: randomUUID(),
        tokenHash: tokenHash(refreshToken),
        expiresAt: new Date(
          Date.now() + REFRESH_TOKEN_DAYS * 24 * 60 * 60 * 1000,
        ),
      },
    });
    return this.tokenResponse(user, refreshToken);
  }

  private async tokenResponse(user: UserWithAuthContext, refreshToken: string) {
    const accessToken = await this.jwt.signAsync(
      { sub: user.id, role: user.role },
      {
        secret: this.jwtSecret,
        issuer: JWT_ISSUER,
        audience: JWT_AUDIENCE,
        expiresIn: ACCESS_TOKEN_SECONDS,
      },
    );
    return {
      user: toAuthUser(user),
      tokenType: 'Bearer' as const,
      accessToken,
      refreshToken,
      expiresInSeconds: ACCESS_TOKEN_SECONDS,
    };
  }
}
