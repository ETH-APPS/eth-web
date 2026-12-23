import type { Prisma } from '../generated/prisma/client.js';
import type { AuthUser } from './auth-user.js';

export const authUserInclude = {
  permissionGrants: {
    select: { permission: true },
    orderBy: { permission: 'asc' as const },
  },
  authorProfile: true,
} satisfies Prisma.UserInclude;

export type UserWithAuthContext = Prisma.UserGetPayload<{
  include: typeof authUserInclude;
}>;

export function toAuthUser(user: UserWithAuthContext): AuthUser {
  return {
    id: user.id,
    email: user.email,
    firstName: user.firstName,
    lastName: user.lastName,
    avatarUrl: user.avatarUrl,
    role: user.role,
    permissions: user.permissionGrants.map((grant) => grant.permission),
    authorProfile: user.authorProfile
      ? {
          slug: user.authorProfile.slug,
          jobTitle: user.authorProfile.jobTitle,
          bio: user.authorProfile.bio,
          linkedinUrl: user.authorProfile.linkedinUrl,
        }
      : null,
  };
}
