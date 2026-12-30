import { ServiceUnavailableException } from '@nestjs/common';
import type { Prisma } from '../generated/prisma/client.js';
import type { RemittanceRecipientMethod } from '../generated/prisma/enums.js';
import { fieldValidationException } from '../http/validation-exception.js';
import type { ProviderMethods } from '../remittance-providers/remittance-provider-record.js';

export const recipientV2Enabled = () =>
  process.env.REMITTANCE_RECIPIENT_V2_ENABLED === 'true';

export function requireRecipientV2() {
  if (!recipientV2Enabled())
    throw new ServiceUnavailableException({
      code: 'REMITTANCE_RECIPIENT_V2_DISABLED',
      message: 'Remittance recipient method writes are disabled',
    });
}

export const recipientFields = {
  accountIdentifier: true,
  fullName: true,
  phone: true,
  recipientMethod: true,
  bankName: true,
  accountNumber: true,
  qrAssetId: true,
} as const;

export type RecipientFields = {
  accountIdentifier: string | null;
  fullName: string | null;
  phone: string | null;
  recipientMethod: RemittanceRecipientMethod | null;
  bankName: string | null;
  accountNumber: string | null;
  qrAssetId: string | null;
};

const methodFields = {
  QR: ['qrAssetId'],
  PHONE: ['phone'],
  BANK_ACCOUNT: ['bankName', 'accountNumber'],
} as const;
const destinationFields = [
  'accountIdentifier',
  'phone',
  'bankName',
  'accountNumber',
  'qrAssetId',
] as const;

export function mergeRecipient(
  input: Partial<RecipientFields>,
  previous: Partial<RecipientFields>,
  providerChanged: boolean,
): RecipientFields {
  const recipientMethod =
    input.recipientMethod ??
    (providerChanged ? null : (previous.recipientMethod ?? null));
  const reset =
    providerChanged || recipientMethod !== (previous.recipientMethod ?? null);
  // Preserve legacy-to-legacy behavior; never inherit active destination fields across typed methods/providers.
  const base =
    reset && (recipientMethod || previous.recipientMethod) ? {} : previous;
  return {
    recipientMethod,
    fullName:
      input.fullName === undefined
        ? (previous.fullName ?? null)
        : input.fullName,
    accountIdentifier:
      input.accountIdentifier ?? base.accountIdentifier ?? null,
    phone: input.phone ?? base.phone ?? null,
    bankName: input.bankName ?? base.bankName ?? null,
    accountNumber: input.accountNumber ?? base.accountNumber ?? null,
    qrAssetId: (input.qrAssetId ?? base.qrAssetId)?.toLowerCase() ?? null,
  };
}

export async function validateRecipient(
  db: Prisma.TransactionClient,
  customerId: string,
  value: RecipientFields,
  options: {
    supportedMethods?: ProviderMethods;
    requireMethod?: boolean;
    approve?: boolean;
  } = {},
) {
  const fields: Record<string, string[]> = {};
  const method = value.recipientMethod;
  if (method) {
    if (options.supportedMethods && !options.supportedMethods.includes(method))
      fields.recipientMethod = ['UNSUPPORTED_METHOD'];
    const required: readonly (keyof RecipientFields)[] = methodFields[method];
    for (const key of ['fullName', ...required] as const)
      if (!value[key]?.trim()) fields[key] = ['REQUIRED'];
    for (const key of destinationFields)
      if (!required.includes(key) && value[key] !== null)
        fields[key] = ['NOT_ALLOWED'];
  } else {
    if (options.requireMethod && options.supportedMethods?.length)
      fields.recipientMethod = ['REQUIRED'];
    for (const key of [
      'accountIdentifier',
      'phone',
      ...(options.approve ? (['fullName'] as const) : []),
    ] as const)
      if (!value[key]?.trim()) fields[key] = ['REQUIRED'];
    for (const key of ['bankName', 'accountNumber', 'qrAssetId'] as const)
      if (value[key] !== null) fields[key] = ['NOT_ALLOWED'];
  }
  if (Object.keys(fields).length) throw fieldValidationException(fields);
  if (
    value.qrAssetId &&
    !(await db.remittanceRecipientQr.findUnique({
      where: { id_customerId: { id: value.qrAssetId, customerId } },
      select: { id: true },
    }))
  )
    throw fieldValidationException({ qrAssetId: ['INVALID_REFERENCE'] });
}

export function recipientSnapshot<T>(provider: T, value: RecipientFields) {
  if (value.recipientMethod)
    return {
      schemaVersion: 2 as const,
      provider,
      recipientMethod: value.recipientMethod,
      fullName: value.fullName,
      phone: value.phone,
      bankName: value.bankName,
      accountNumber: value.accountNumber,
      qrAssetId: value.qrAssetId,
    };
  return {
    provider,
    accountIdentifier: value.accountIdentifier,
    fullName: value.fullName,
    phone: value.phone,
  };
}
