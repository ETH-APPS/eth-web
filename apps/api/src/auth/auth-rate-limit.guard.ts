import {
  type CanActivate,
  type ExecutionContext,
  HttpException,
  HttpStatus,
  Injectable,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import type { Request, Response } from 'express';
import {
  AUTH_RATE_LIMITS,
  type AuthRateLimitAction,
  AuthRateLimitService,
} from './auth-rate-limit.service.js';

export const AUTH_RATE_LIMIT_ACTION = 'authRateLimitAction';

@Injectable()
export class AuthRateLimitGuard implements CanActivate {
  constructor(
    private readonly limits: AuthRateLimitService,
    private readonly reflector: Reflector,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const action = this.reflector.get<AuthRateLimitAction>(
      AUTH_RATE_LIMIT_ACTION,
      context.getHandler(),
    );
    if (!action) return true;
    const policy = AUTH_RATE_LIMITS[action];
    const request = context
      .switchToHttp()
      .getRequest<Request<Record<string, string>, unknown, unknown>>();
    const response = context.switchToHttp().getResponse<Response>();
    // Express defaults to the socket peer. Never read untrusted forwarding headers.
    const ip = request.ip ?? request.socket.remoteAddress ?? 'unknown';
    let retryAfter = await this.limits.consume(
      `${action}:ip`,
      ip,
      policy.ip,
      policy.windowSeconds,
    );
    if (
      !retryAfter &&
      'account' in policy &&
      typeof request.body === 'object' &&
      request.body !== null &&
      'email' in request.body &&
      typeof request.body.email === 'string'
    ) {
      retryAfter = await this.limits.consume(
        `${action}:account`,
        request.body.email.trim().toLowerCase(),
        policy.account,
        policy.windowSeconds,
      );
    }
    if (retryAfter) {
      response.setHeader('Retry-After', retryAfter);
      response.setHeader('Cache-Control', 'no-store');
      throw new HttpException(
        {
          code: 'AUTH_RATE_LIMITED',
          message: 'Too many authentication requests',
        },
        HttpStatus.TOO_MANY_REQUESTS,
      );
    }
    return true;
  }
}
