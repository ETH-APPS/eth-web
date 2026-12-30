import { applyDecorators, UseGuards } from '@nestjs/common';
import { ApiBearerAuth } from '@nestjs/swagger';
import { AccessGuard } from '../auth/auth.guard.js';
import { Permissions } from '../auth/permissions.decorator.js';
import { UserPermission } from '../generated/prisma/client.js';
import { ApiErrorResponse } from '../openapi/api-error-response.decorator.js';

export function RmbRateCmsAccess() {
  return applyDecorators(
    UseGuards(AccessGuard),
    Permissions(UserPermission.CMS_ACCESS),
    ApiBearerAuth(),
    ApiErrorResponse(401),
    ApiErrorResponse(403),
  );
}
