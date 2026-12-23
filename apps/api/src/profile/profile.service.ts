import {
  ConflictException,
  Injectable,
  Logger,
  NotFoundException,
  ServiceUnavailableException,
  UnauthorizedException,
} from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import type { AuthUser } from '../auth/auth-user.js';
import { authUserInclude, toAuthUser } from '../auth/auth-user.mapper.js';
import { PrismaService } from '../database/prisma.service.js';
import { Prisma } from '../generated/prisma/client.js';
import { fieldValidationException } from '../http/validation-exception.js';
import { SpacesStorage } from '../media/spaces-storage.js';
import { validateImage } from '../media/validate-image.js';
import type { UpdateProfileDto } from './dto/update-profile.dto.js';

@Injectable()
export class ProfileService {
  private readonly logger = new Logger(ProfileService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly storage: SpacesStorage,
  ) {}

  async resolveSlug(slug: string) {
    if (slug.length > 180 || !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(slug))
      throw new NotFoundException('Author not found');
    const profile = await this.prisma.authorProfile.findFirst({
      where: { OR: [{ slug }, { previousSlugs: { has: slug } }] },
      select: { slug: true },
    });
    if (!profile) throw new NotFoundException('Author not found');
    return profile;
  }

  async update(
    currentUser: AuthUser,
    input: UpdateProfileDto,
    avatar?: Express.Multer.File,
  ) {
    const authorChanged =
      input.authorProfile !== undefined &&
      Object.values(input.authorProfile).some((value) => value !== undefined);
    if (avatar && input.removeAvatar) {
      throw fieldValidationException({
        avatar: ['CONFLICTS_WITH_REMOVE_AVATAR'],
      });
    }
    if (
      input.firstName === undefined &&
      input.lastName === undefined &&
      !authorChanged &&
      !input.removeAvatar &&
      !avatar
    ) {
      throw fieldValidationException({ profile: ['NO_CHANGES'] });
    }
    if (authorChanged && !currentUser.authorProfile) {
      throw this.authorProfileRequired();
    }

    let uploaded: { objectKey: string; publicUrl: string } | undefined;
    if (avatar) {
      const image = await validateImage(avatar, 'avatar');
      let objectKey: string | undefined;
      try {
        objectKey = `${this.avatarPrefix()}/${currentUser.id}/${randomUUID()}.${image.extension}`;
        const publicUrl = this.storage.publicUrl(objectKey);
        await this.storage.put(objectKey, avatar.buffer, image.mimeType);
        uploaded = { objectKey, publicUrl };
      } catch {
        if (objectKey) await this.discardAvatar(currentUser.id, objectKey);
        throw new ServiceUnavailableException({
          code: 'AVATAR_STORAGE_UNAVAILABLE',
          message: 'Avatar storage is not available',
        });
      }
    }

    let saved;
    try {
      saved = await this.prisma.$transaction(async (db) => {
        if (input.authorProfile?.slug !== undefined) {
          // Current slugs and historical aliases share a namespace. Serialize
          // claims across accounts before locking the individual user row.
          await db.$queryRaw`SELECT pg_advisory_xact_lock(68542, 1)::text`;
        }
        // Serialize changes for this user so concurrent replacements each retire
        // the avatar they actually replace, without losing unrelated fields.
        const rows = await db.$queryRaw<{ id: string }[]>`
          SELECT id FROM "User" WHERE id = ${currentUser.id}::uuid FOR UPDATE`;
        if (!rows.length)
          throw new UnauthorizedException('Account is no longer available');
        const previous = await db.user.findUniqueOrThrow({
          where: { id: currentUser.id },
          select: {
            avatarObjectKey: true,
            authorProfile: { select: { userId: true, slug: true } },
          },
        });
        if (authorChanged && !previous.authorProfile)
          throw this.authorProfileRequired();

        const slug = input.authorProfile?.slug;
        const slugChanged =
          slug !== undefined && previous.authorProfile?.slug !== slug;
        if (slugChanged) {
          const claimed = await db.authorProfile.findFirst({
            where: { OR: [{ slug }, { previousSlugs: { has: slug } }] },
            select: { userId: true },
          });
          if (claimed) throw this.slugConflict();
        }

        const user = await db.user.update({
          where: { id: currentUser.id },
          data: {
            ...(input.firstName !== undefined
              ? { firstName: input.firstName }
              : {}),
            ...(input.lastName !== undefined
              ? { lastName: input.lastName || null }
              : {}),
            ...(uploaded
              ? {
                  avatarUrl: uploaded.publicUrl,
                  avatarObjectKey: uploaded.objectKey,
                }
              : {}),
            ...(input.removeAvatar
              ? { avatarUrl: null, avatarObjectKey: null }
              : {}),
            ...(authorChanged
              ? {
                  authorProfile: {
                    update: {
                      slug: input.authorProfile?.slug,
                      jobTitle: input.authorProfile?.jobTitle,
                      bio: input.authorProfile?.bio,
                      linkedinUrl: input.authorProfile?.linkedinUrl,
                      ...(slugChanged && previous.authorProfile
                        ? {
                            previousSlugs: {
                              push: previous.authorProfile.slug,
                            },
                          }
                        : {}),
                    },
                  },
                }
              : {}),
          },
          include: authUserInclude,
        });
        return {
          user: toAuthUser(user),
          previousKey: previous.avatarObjectKey,
        };
      });
    } catch (error) {
      if (uploaded)
        await this.discardAvatar(currentUser.id, uploaded.objectKey);
      if (
        input.authorProfile?.slug !== undefined &&
        error instanceof Prisma.PrismaClientKnownRequestError &&
        error.code === 'P2002'
      )
        throw this.slugConflict();
      throw error;
    }
    if ((uploaded || input.removeAvatar) && saved.previousKey) {
      await this.discardAvatar(currentUser.id, saved.previousKey);
    }
    return saved.user;
  }

  private authorProfileRequired() {
    return new ConflictException({
      code: 'AUTHOR_PROFILE_REQUIRED',
      message: 'Set up the author profile before editing author details',
    });
  }

  private slugConflict() {
    return new ConflictException({
      code: 'AUTHOR_SLUG_CONFLICT',
      message: 'This author slug is already used or reserved by an earlier URL',
      fields: { 'profile.authorProfile.slug': ['ALREADY_USED'] },
    });
  }

  private avatarPrefix(): string {
    const prefix = process.env.SPACES_AVATAR_PREFIX?.trim().replace(
      /^\/+|\/+$/g,
      '',
    );
    if (!prefix || prefix.includes('..') || !/^[a-zA-Z0-9/_-]+$/.test(prefix)) {
      throw new Error('SPACES_AVATAR_PREFIX is invalid');
    }
    return prefix;
  }

  private async discardAvatar(
    userId: string,
    objectKey: string,
  ): Promise<void> {
    try {
      if (!objectKey.startsWith(`${this.avatarPrefix()}/${userId}/`)) {
        this.logger.warn(
          'Skipped cleanup of an avatar outside the account prefix',
        );
        return;
      }
      await this.storage.remove(objectKey);
    } catch {
      // Committed profile changes remain successful. Cleanup can be retried by
      // an operator using the logged key; never derive a delete key from a URL.
      this.logger.error({ objectKey }, 'Failed to clean up an avatar object');
    }
  }
}
