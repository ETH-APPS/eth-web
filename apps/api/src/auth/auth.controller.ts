import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Post,
  UseGuards,
} from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiNoContentResponse,
  ApiOperation,
  ApiTags,
} from '@nestjs/swagger';
import { ApiDataResponse } from '../openapi/api-data-response.decorator.js';
import {
  ApiErrorResponse,
  validationExample,
} from '../openapi/api-error-response.decorator.js';
import { UserRole } from '../generated/prisma/client.js';
import { AccessGuard } from './auth.guard.js';
import type { AuthUser } from './auth-user.js';
import { CurrentUser } from './current-user.decorator.js';
import { Roles } from './roles.decorator.js';
import { AuthTokenResponseDto } from './dto/auth-token-response.dto.js';
import { AuthUserResponseDto } from './dto/auth-user-response.dto.js';
import { LoginDto } from './dto/login.dto.js';
import { GoogleAuthDto } from './dto/google-auth.dto.js';
import { LinkGoogleDto } from './dto/link-google.dto.js';
import { RefreshTokenDto } from './dto/refresh-token.dto.js';
import { RegisterDto } from './dto/register.dto.js';
import { AuthService } from './auth.service.js';
import { AuthRateLimit } from './auth-rate-limit.decorator.js';
import { AuthRateLimitGuard } from './auth-rate-limit.guard.js';

@Controller('auth')
@ApiTags('Auth')
@UseGuards(AuthRateLimitGuard)
export class AuthController {
  constructor(private readonly auth: AuthService) {}

  @Post('register')
  @AuthRateLimit('register')
  @ApiOperation({ summary: 'Register a customer account' })
  @ApiDataResponse(201, AuthTokenResponseDto)
  @ApiErrorResponse(400, {
    cases: { validation: validationExample({ email: ['INVALID_FORMAT'] }) },
  })
  @ApiErrorResponse(409, {
    description: 'Email is already registered',
    cases: {
      duplicateEmail: {
        code: 'CONFLICT',
        message: 'Email is already registered',
      },
    },
  })
  register(@Body() input: RegisterDto) {
    return this.auth.register(input);
  }

  @Post('login')
  @AuthRateLimit('login')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Log in with email and password' })
  @ApiDataResponse(200, AuthTokenResponseDto)
  @ApiErrorResponse(400, {
    cases: { validation: validationExample({ email: ['INVALID_FORMAT'] }) },
  })
  @ApiErrorResponse(401, {
    description: 'Invalid credentials',
    cases: {
      invalidCredentials: {
        code: 'UNAUTHORIZED',
        message: 'Invalid credentials',
      },
    },
  })
  login(@Body() input: LoginDto) {
    return this.auth.login(input);
  }

  @Post('google')
  @AuthRateLimit('google')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Register or log in a customer with Google' })
  @ApiDataResponse(200, AuthTokenResponseDto)
  @ApiErrorResponse(400, {
    cases: {
      validation: validationExample({ idToken: ['REQUIRED'] }),
      termsRequired: {
        code: 'TERMS_ACCEPTANCE_REQUIRED',
        message: 'Accept the terms before creating an account',
      },
    },
  })
  @ApiErrorResponse(401, {
    cases: {
      invalidGoogleToken: {
        code: 'INVALID_GOOGLE_TOKEN',
        message: 'Invalid Google ID token',
      },
    },
  })
  @ApiErrorResponse(409, {
    cases: {
      linkRequired: {
        code: 'ACCOUNT_LINK_REQUIRED',
        message: 'Sign in with your password, then link Google to this account',
      },
    },
  })
  @ApiErrorResponse(503, {
    description: 'Google OAuth client ID is not configured',
    cases: {
      googleNotConfigured: {
        code: 'GOOGLE_AUTH_NOT_CONFIGURED',
        message: 'Internal Server Error',
      },
    },
  })
  googleLogin(@Body() input: GoogleAuthDto) {
    return this.auth.googleLogin(input);
  }

  @Post('google/link')
  @AuthRateLimit('linkGoogle')
  @HttpCode(HttpStatus.NO_CONTENT)
  @UseGuards(AccessGuard)
  @Roles(UserRole.CUSTOMER)
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Link Google to a customer account' })
  @ApiNoContentResponse()
  @ApiErrorResponse(400, {
    cases: { validation: validationExample({ idToken: ['REQUIRED'] }) },
  })
  @ApiErrorResponse(401, {
    cases: {
      missingToken: {
        code: 'UNAUTHORIZED',
        message: 'Authentication required',
      },
      invalidToken: { code: 'UNAUTHORIZED', message: 'Invalid access token' },
      invalidGoogleToken: {
        code: 'INVALID_GOOGLE_TOKEN',
        message: 'Invalid Google ID token',
      },
    },
  })
  @ApiErrorResponse(403)
  @ApiErrorResponse(409, {
    cases: {
      emailMismatch: {
        code: 'GOOGLE_EMAIL_MISMATCH',
        message: 'Google email must match your account email',
      },
      alreadyLinked: {
        code: 'CONFLICT',
        message: 'Google account is already linked',
      },
    },
  })
  linkGoogle(@CurrentUser() user: AuthUser, @Body() input: LinkGoogleDto) {
    return this.auth.linkGoogle(user.id, input.idToken);
  }

  @Post('refresh')
  @AuthRateLimit('refresh')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Rotate a refresh token' })
  @ApiDataResponse(200, AuthTokenResponseDto)
  @ApiErrorResponse(400, {
    cases: { validation: validationExample({ refreshToken: ['REQUIRED'] }) },
  })
  @ApiErrorResponse(401, {
    description: 'Invalid refresh token',
    cases: {
      invalidRefreshToken: {
        code: 'UNAUTHORIZED',
        message: 'Invalid refresh token',
      },
    },
  })
  refresh(@Body() input: RefreshTokenDto) {
    return this.auth.refresh(input.refreshToken);
  }

  @Post('logout')
  @AuthRateLimit('logout')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: 'Revoke a refresh token' })
  @ApiNoContentResponse()
  @ApiErrorResponse(400, {
    cases: { validation: validationExample({ refreshToken: ['REQUIRED'] }) },
  })
  logout(@Body() input: RefreshTokenDto) {
    return this.auth.logout(input.refreshToken);
  }

  @Get('me')
  @UseGuards(AccessGuard)
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Get the current account' })
  @ApiDataResponse(200, AuthUserResponseDto)
  @ApiErrorResponse(401, { description: 'Missing or invalid access token' })
  me(@CurrentUser() user: AuthUser) {
    return user;
  }
}
