import { randomUUID } from 'node:crypto';
import {
  Injectable,
  InternalServerErrorException,
  Logger,
  NotFoundException,
  ServiceUnavailableException,
} from '@nestjs/common';
import type { AuthUser } from '../auth/auth-user.js';
import { PrismaService } from '../database/prisma.service.js';
import { validateImage } from '../media/validate-image.js';
import {
  RemittanceProofStorage,
  remittanceStoragePrefix,
} from '../remittance-payments/remittance-proof-storage.js';
import { requireRecipientV2 } from './remittance-recipient.js';

@Injectable()
export class RemittanceRecipientQrService {
  private readonly logger = new Logger(RemittanceRecipientQrService.name);

  constructor(
    private readonly db: PrismaService,
    private readonly storage: RemittanceProofStorage,
  ) {}

  async upload(
    customerId: string,
    uploadedById: string,
    file: Express.Multer.File | undefined,
  ) {
    requireRecipientV2();
    if (
      !(await this.db.user.findUnique({
        where: { id: customerId, role: 'CUSTOMER' },
        select: { id: true },
      }))
    )
      throw new NotFoundException('Customer not found');
    const image = await validateImage(file, 'file', { strictStill: true });
    const id = randomUUID();
    let storageKey: string;
    try {
      storageKey = `${remittanceStoragePrefix()}/recipient-qrs/${id}`;
    } catch {
      throw new ServiceUnavailableException('Recipient QR storage unavailable');
    }
    try {
      await this.storage.put(storageKey, image.file.buffer, image.mimeType);
    } catch {
      await this.cleanup(storageKey);
      throw new ServiceUnavailableException('Recipient QR storage unavailable');
    }
    let commitPossible = false;
    try {
      const row = await this.db.$transaction(async (db) => {
        const [customer] = await db.$queryRaw<
          { id: string }[]
        >`SELECT id FROM "User" WHERE id = ${customerId}::uuid AND role = 'CUSTOMER' FOR SHARE`;
        if (!customer) throw new NotFoundException('Customer not found');
        const asset = await db.remittanceRecipientQr.create({
          data: {
            id,
            customerId,
            storageKey,
            uploadedById,
            mimeType: image.mimeType,
            sizeBytes: image.file.size,
          },
          select: { mimeType: true, sizeBytes: true, uploadedAt: true },
        });
        commitPossible = true;
        return asset;
      });
      return {
        qrAssetId: id,
        ...row,
        contentPath: `/remittance/recipient-qrs/${id}/content`,
      };
    } catch (error) {
      if (commitPossible)
        this.logger.error({
          event: 'recipient_qr_commit_uncertain',
          storageKey,
        });
      else await this.cleanup(storageKey);
      if (error instanceof NotFoundException) throw error;
      throw new InternalServerErrorException(
        'Recipient QR finalization failed',
      );
    }
  }

  async read(user: AuthUser, id: string) {
    const asset = await this.db.remittanceRecipientQr.findUnique({
      where: {
        id,
        ...(!user.permissions.includes('CRM_ACCESS') && {
          customerId: user.id,
        }),
      },
      select: { storageKey: true, mimeType: true, sizeBytes: true },
    });
    if (!asset) throw new NotFoundException('Recipient QR not found');
    try {
      const body = await this.storage.read(asset.storageKey, asset.sizeBytes);
      const extension =
        asset.mimeType === 'image/jpeg'
          ? 'jpg'
          : asset.mimeType === 'image/png'
            ? 'png'
            : 'webp';
      return { body, mimeType: asset.mimeType, extension };
    } catch {
      throw new ServiceUnavailableException('Recipient QR storage unavailable');
    }
  }

  private async cleanup(storageKey: string) {
    try {
      await this.storage.remove(storageKey);
    } catch {
      this.logger.error({ event: 'recipient_qr_cleanup_failed', storageKey });
    }
  }
}
