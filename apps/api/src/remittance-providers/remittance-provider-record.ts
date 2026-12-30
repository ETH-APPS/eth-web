import type { Prisma } from '../generated/prisma/client.js';
import type {
  RemittanceProvider,
  RemittanceRecipientMethod,
} from '../generated/prisma/client.js';
import type { SpacesStorage } from '../media/spaces-storage.js';

export const providerIdentitySelect = {
  id: true,
  code: true,
  name: true,
  category: true,
} as const;

export const savedProviderSelect = {
  ...providerIdentitySelect,
  isActive: true,
  supportedRecipientMethods: true,
  logoStorageKey: true,
} satisfies Prisma.RemittanceProviderSelect;

export async function lockProviderForSelection(
  db: Prisma.TransactionClient,
  id: string,
) {
  // CRM UPDATEs conflict with this row lock, including changes to the methods.
  const [provider] = await db.$queryRaw<
    Pick<
      RemittanceProvider,
      | keyof typeof providerIdentitySelect
      | 'isActive'
      | 'supportedRecipientMethods'
    >[]
  >`
    SELECT id, code, name, category, "isActive", "supportedRecipientMethods"::text[] AS "supportedRecipientMethods"
    FROM "RemittanceProvider" WHERE id = ${id}::uuid FOR SHARE`;
  return provider;
}

export type ProviderMethods = readonly RemittanceRecipientMethod[];

export function providerResponse<T extends { logoStorageKey: string | null }>(
  storage: SpacesStorage,
  { logoStorageKey, ...record }: T,
) {
  return {
    ...record,
    logoUrl: logoStorageKey ? storage.publicUrl(logoStorageKey) : null,
  };
}
