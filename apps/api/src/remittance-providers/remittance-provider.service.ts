import {
  ConflictException,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import { PrismaService } from '../database/prisma.service.js';
import { Prisma } from '../generated/prisma/client.js';
import { fieldValidationException } from '../http/validation-exception.js';
import { SpacesStorage } from '../media/spaces-storage.js';
import { validateImage } from '../media/validate-image.js';
import {
  providerResponse,
  savedProviderSelect,
} from './remittance-provider-record.js';
import type {
  CreateRemittanceProviderDto,
  UpdateRemittanceProviderDto,
} from './remittance-provider.dto.js';

const providerSelect = {
  ...savedProviderSelect,
  sortOrder: true,
  createdAt: true,
  updatedAt: true,
} satisfies Prisma.RemittanceProviderSelect;

function logoPrefix() {
  const prefix = process.env.SPACES_REMITTANCE_LOGO_PREFIX?.trim().replace(
    /^\/+|\/+$/g,
    '',
  );
  const privatePrefix = process.env.SPACES_REMITTANCE_PREFIX?.trim().replace(
    /^\/+|\/+$/g,
    '',
  );
  if (
    !prefix ||
    !/^remittance-provider-logos\/[a-zA-Z0-9_-]+$/.test(prefix) ||
    (privatePrefix &&
      (prefix === privatePrefix ||
        prefix.startsWith(`${privatePrefix}/`) ||
        privatePrefix.startsWith(`${prefix}/`)))
  ) {
    throw new Error(
      'SPACES_REMITTANCE_LOGO_PREFIX must be an environment-specific public logo prefix, separate from private remittance storage',
    );
  }
  return prefix;
}

function isAnimatedPng(buffer: Buffer) {
  // libvips can decode just the default frame of APNG. Check chunk headers too.
  for (let offset = 8; offset + 12 <= buffer.length;) {
    if (buffer.toString('ascii', offset + 4, offset + 8) === 'acTL')
      return true;
    offset += 12 + buffer.readUInt32BE(offset);
  }
  return false;
}

@Injectable()
export class RemittanceProviderService {
  private readonly logger = new Logger(RemittanceProviderService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly storage: SpacesStorage,
  ) {}

  async list(activeOnly: boolean) {
    return (
      await this.prisma.remittanceProvider.findMany({
        where: activeOnly ? { isActive: true } : {},
        orderBy: [{ sortOrder: 'asc' }, { code: 'asc' }],
        select: providerSelect,
      })
    ).map((provider) => providerResponse(this.storage, provider));
  }

  async create(data: CreateRemittanceProviderDto) {
    try {
      return providerResponse(
        this.storage,
        await this.prisma.remittanceProvider.create({
          data,
          select: providerSelect,
        }),
      );
    } catch (error) {
      if (
        error instanceof Prisma.PrismaClientKnownRequestError &&
        error.code === 'P2002'
      ) {
        throw new ConflictException(
          'Remittance provider code is already in use',
        );
      }
      throw error;
    }
  }

  async update(id: string, data: UpdateRemittanceProviderDto) {
    try {
      return providerResponse(
        this.storage,
        await this.prisma.$transaction(async (db) => {
          if (data.supportedRecipientMethods?.length === 0) {
            const [current] = await db.$queryRaw<{ legacy: boolean }[]>`
            SELECT cardinality("supportedRecipientMethods") = 0 AS legacy
            FROM "RemittanceProvider" WHERE id = ${id}::uuid FOR UPDATE`;
            if (!current)
              throw new NotFoundException('Remittance provider not found');
            if (!current.legacy)
              throw fieldValidationException({
                supportedRecipientMethods: ['CANNOT_CLEAR_TYPED_METHODS'],
              });
          }
          return db.remittanceProvider.update({
            where: { id },
            data: {
              name: data.name,
              category: data.category,
              isActive: data.isActive,
              sortOrder: data.sortOrder,
              supportedRecipientMethods: data.supportedRecipientMethods,
            },
            select: providerSelect,
          });
        }),
      );
    } catch (error) {
      if (
        error instanceof Prisma.PrismaClientKnownRequestError &&
        error.code === 'P2025'
      ) {
        throw new NotFoundException('Remittance provider not found');
      }
      throw error;
    }
  }

  async replaceLogo(id: string, file: Express.Multer.File | undefined) {
    id = id.toLowerCase();
    const image = await validateImage(file, 'logo', { strictStill: true });
    if (
      image.extension === 'jpg' ||
      (image.extension === 'png' && isAnimatedPng(image.file.buffer))
    )
      throw fieldValidationException({ logo: ['UNSUPPORTED_FORMAT'] });
    if (
      !(await this.prisma.remittanceProvider.findUnique({
        where: { id },
        select: { id: true },
      }))
    )
      throw new NotFoundException('Remittance provider not found');

    const prefix = `${logoPrefix()}/${id}/`;
    const key = `${prefix}${randomUUID()}.${image.extension}`;
    const logoUrl = this.storage.publicUrl(key);
    let readyToCommit = false;
    let replacement;
    try {
      await this.storage.put(key, image.file.buffer, image.mimeType);
      replacement = await this.prisma.$transaction(async (db) => {
        const [current] = await db.$queryRaw<
          { logoStorageKey: string | null }[]
        >`
          SELECT "logoStorageKey" FROM "RemittanceProvider" WHERE id = ${id}::uuid FOR UPDATE`;
        if (!current)
          throw new NotFoundException('Remittance provider not found');
        const { logoStorageKey: _, ...provider } =
          await db.remittanceProvider.update({
            where: { id },
            data: { logoStorageKey: key },
            select: providerSelect,
          });
        readyToCommit = true;
        return {
          previousKey: current.logoStorageKey,
          provider: { ...provider, logoUrl },
        };
      });
    } catch (error) {
      // If the callback completed, COMMIT could have succeeded despite the error.
      // Retain both objects rather than guessing which key is now referenced.
      if (!readyToCommit) await this.discardLogo(prefix, key);
      else
        this.logger.warn(
          'Provider logo replacement commit not confirmed; retaining both objects',
        );
      throw error;
    }
    // Each key is single-use and cannot be reinstated by any provider API.
    if (replacement.previousKey)
      await this.discardLogo(prefix, replacement.previousKey);
    return replacement.provider;
  }

  private async discardLogo(prefix: string, key: string) {
    if (!key.startsWith(prefix)) {
      this.logger.warn(
        'Skipped provider logo cleanup outside the current provider prefix',
      );
      return;
    }
    try {
      await this.storage.remove(key);
    } catch {
      this.logger.warn('Provider logo cleanup failed');
    }
  }
}
