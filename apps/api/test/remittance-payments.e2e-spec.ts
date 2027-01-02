import { randomUUID } from 'node:crypto';
import { Logger, type INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import sharp from 'sharp';
import request from 'supertest';
import { AppModule } from '../src/app.module.js';
import { hashPassword } from '../src/auth/password.js';
import { PrismaService } from '../src/database/prisma.service.js';
import { configureLogging } from '../src/logging/configure-logging.js';
import { createLogging } from '../src/logging/logger.js';
import { MAX_IMAGE_BYTES } from '../src/media/validate-image.js';
import { setupApiDocs } from '../src/openapi/setup-api-docs.js';
import { RemittanceProofStorage } from '../src/remittance-payments/remittance-proof-storage.js';
import { RemittanceClock } from '../src/remittance-requests/remittance-bill.js';

const requests = '/remittance/requests';
const issuedAt = new Date('2026-12-29T00:00:00.000Z');
const expiresAt = new Date('2026-12-30T00:00:00.000Z');
const beforeDeadline = new Date(expiresAt.getTime() - 1);
const snapshot = {
  bankName: 'Synthetic Bank',
  accountNumber: '00001234',
  accountHolderName: 'Synthetic Company',
};

describe('Remittance payment proof API', () => {
  let app: INestApplication;
  let db: PrismaService;
  let base: string;
  let providerId: string;
  let billId: string;
  let requestId: string;
  let accountId: string;
  let otherAccountId: string;
  let png: Buffer;
  let jpeg: Buffer;
  let webp: Buffer;
  const users: string[] = [];
  const tokens: string[] = [];
  const logs: string[] = [];
  const objects = new Map<string, Buffer>();
  const clock = { now: vi.fn(() => beforeDeadline) };
  const put = async (key: string, body: Buffer) => {
    objects.set(key, body);
  };
  const remove = async (key: string) => {
    objects.delete(key);
  };
  const storage = {
    put: vi.fn(put),
    remove: vi.fn(remove),
    read: vi.fn(async (key: string) => {
      const object = objects.get(key);
      if (!object) throw new Error('missing fixture');
      return object;
    }),
  };
  const http = () => request(base);
  const payments = () => `/remittance/bills/${billId}/payments`;
  const documents = () => `${requests}/${requestId}/documents`;
  const attach = (
    post: request.Test,
    bytes: Buffer,
    name = 'original-private-name.png',
    type = 'image/png',
  ) => post.attach('proofs', bytes, { filename: name, contentType: type });
  const post = (
    key: string | null = randomUUID(),
    actor = 0,
    account = accountId,
    targetBillId = billId,
  ) => {
    const upload = http().post(`/remittance/bills/${targetBillId}/payments`);
    if (actor >= 0) upload.auth(tokens[actor], { type: 'bearer' });
    if (key !== null) upload.set('Idempotency-Key', key);
    return upload.field('paymentBankAccountId', account);
  };
  const get = (path: string, actor = 0) => {
    const call = http().get(path);
    return actor < 0 ? call : call.auth(tokens[actor], { type: 'bearer' });
  };
  const counts = () =>
    Promise.all([
      db.remittancePayment.count({ where: { billId } }),
      db.remittancePaymentProof.count({ where: { payment: { billId } } }),
      db.remittanceActivityLog.count({
        where: { requestId, action: 'PAYMENT_PROOF_SUBMITTED' },
      }),
      db.remittanceIdempotency.count({
        where: { scope: `payment-submit:${billId}` },
      }),
    ]);
  const review = (
    id: string,
    action: 'verify' | 'reject',
    input: object,
    key: string | null = randomUUID(),
    actor = 2,
  ) => {
    const call = http().post(`/crm/remittance/payments/${id}/${action}`);
    if (actor >= 0) call.auth(tokens[actor], { type: 'bearer' });
    if (key !== null) call.set('Idempotency-Key', key);
    return call.send(input);
  };
  const firstSubmission = { expectedVersion: 1, submissionNo: 1 };
  const verify = (
    id: string,
    verifiedAmountIdr: string,
    key?: string,
    actor?: number,
  ) =>
    review(id, 'verify', { ...firstSubmission, verifiedAmountIdr }, key, actor);
  const reject = (id: string) =>
    review(id, 'reject', {
      ...firstSubmission,
      reason: '  Bukti belum cocok  ',
    });
  const afterInitial = new Date(expiresAt.getTime() + 1000);
  const nextDeadline = new Date(afterInitial.getTime() + 24 * 60 * 60 * 1000);
  const detail = async (actor = 0) =>
    (
      await get(
        `${actor === 2 ? '/crm' : ''}${requests}/${requestId}`,
        actor,
      ).expect(200)
    ).body.data;
  const submit = async (key?: string, account?: string) =>
    (await attach(post(key, 0, account), png).expect(201)).body.data;
  const readScopes = [
    [requests, 0],
    [`/crm${requests}`, 2],
  ] as const;

  const createApprovedRequest = (createdAt: Date) =>
    db.remittanceRequest.create({
      data: {
        createdAt,
        reference: randomUUID(),
        customerId: users[0],
        providerId,
        recipientData: {
          fullName: 'Private fixture',
          accountIdentifier: 'fixture',
          phone: '123',
          provider: { id: providerId },
        },
        status: 'APPROVED',
        receiveAmountCny: '10',
        estimatedRate: '20',
        estimatedRateSourceAt: issuedAt,
        estimatedRateVersion: 'fixture',
        adminFeeCny: '50',
        estimatedTotalPayableIdr: '1200',
        confirmedRate: '20',
        bills: {
          create: {
            billNumber: randomUUID(),
            recipientSnapshot: { fullName: 'Private fixture' },
            receiveAmountCny: '10',
            confirmedRate: '20',
            adminFeeCny: '50',
            totalPayableIdr: '1200',
            issuedById: users[2],
            issuedAt,
            expiresAt,
          },
        },
      },
      include: { bills: true },
    });

  beforeAll(async () => {
    if (
      !new URL(process.env.DATABASE_URL ?? 'about:blank').pathname.endsWith(
        '_test',
      )
    )
      throw new Error('Requires a dedicated *_test database');
    const module = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(RemittanceProofStorage)
      .useValue(storage)
      .overrideProvider(RemittanceClock)
      .useValue(clock)
      .compile();
    app = module.createNestApplication({ bufferLogs: true });
    await configureLogging(
      app,
      createLogging(
        { LOG_FORMAT: 'json', LOG_LEVEL: 'debug', LOG_HTTP_BODY: 'true' },
        {
          write: (line) => {
            logs.push(line);
          },
        },
      ),
    );
    setupApiDocs(app);
    await app.listen(0, '127.0.0.1');
    base = await app.getUrl();
    db = app.get(PrismaService);
    const password = 'synthetic-payment-fixture-password';
    const passwordHash = await hashPassword(password);
    for (let i = 0; i < 5; i++) {
      const user = await db.user.create({
        data: {
          email: `${randomUUID()}@example.test`,
          firstName: 'Fixture',
          passwordHash,
          role: i < 2 ? 'CUSTOMER' : 'STAFF',
          ...((i === 2 || i === 4) && {
            permissionGrants: { create: { permission: 'CRM_ACCESS' } },
          }),
        },
      });
      users.push(user.id);
      const login = await http()
        .post('/auth/login')
        .send({ email: user.email, password })
        .expect(200);
      tokens.push(login.body.data.accessToken);
    }
    providerId = (
      await db.remittanceProvider.create({
        data: { code: randomUUID(), name: 'Fixture', category: 'BANK' },
      })
    ).id;
    const image = sharp({
      create: { width: 16, height: 16, channels: 3, background: '#fa55a0' },
    });
    [png, jpeg, webp] = await Promise.all([
      image.clone().png().toBuffer(),
      image.clone().jpeg().toBuffer(),
      image.clone().webp().toBuffer(),
    ]);
  });

  beforeEach(async () => {
    vi.stubEnv('SPACES_REMITTANCE_PREFIX', 'remittance/development');
    clock.now.mockReturnValue(beforeDeadline);
    storage.put.mockClear();
    storage.read.mockClear();
    storage.remove.mockClear();
    objects.clear();
    logs.length = 0;
    accountId = (await db.paymentBankAccount.create({ data: snapshot })).id;
    otherAccountId = (
      await db.paymentBankAccount.create({
        data: { ...snapshot, accountNumber: '00005555' },
      })
    ).id;
    const row = await createApprovedRequest(issuedAt);
    billId = row.bills[0].id;
    requestId = row.id;
  });

  afterEach(async () => {
    vi.restoreAllMocks();
    vi.unstubAllEnvs();
    await db.remittanceIdempotency.deleteMany({
      where: { actorId: { in: users } },
    });
    await db.remittanceActivityLog.deleteMany({ where: { requestId } });
    await db.remittanceRefundProof.deleteMany({
      where: { refund: { bill: { requestId } } },
    });
    await db.remittanceRefund.deleteMany({ where: { bill: { requestId } } });
    await db.remittancePayoutProof.deleteMany({
      where: { payoutAttempt: { requestId } },
    });
    await db.remittancePayoutAttempt.deleteMany({ where: { requestId } });
    await db.remittancePaymentProof.deleteMany({
      where: { payment: { bill: { requestId } } },
    });
    await db.remittancePayment.deleteMany({ where: { bill: { requestId } } });
    await db.remittanceBill.deleteMany({ where: { requestId } });
    await db.remittanceRequest.deleteMany({ where: { id: requestId } });
    await db.paymentBankAccount.deleteMany({
      where: { id: { in: [accountId, otherAccountId] } },
    });
  });

  afterAll(async () => {
    try {
      if (!db) return;
      await db.refreshSession.deleteMany({ where: { userId: { in: users } } });
      await db.user.deleteMany({ where: { id: { in: users } } });
      if (providerId)
        await db.remittanceProvider.delete({ where: { id: providerId } });
    } finally {
      await app?.close();
    }
  });

  it('submits a pending Payment with snapshot and private metadata, without changing the Bill or verifying funds', async () => {
    const beforeBill = await db.remittanceBill.findUnique({
      where: { id: billId },
    });
    const beforeRequest = await db.remittanceRequest.findUnique({
      where: { id: requestId },
    });
    await get('/remittance/payment-bank-accounts').expect(200);
    expect((await get(documents()).expect(200)).body.data).toEqual([]);
    expect(await counts()).toEqual([0, 0, 0, 0]);
    logs.length = 0;
    const {
      body: { data },
    } = await attach(post(), png)
      .expect(201)
      .expect('cache-control', 'no-store');
    expect(await detail()).toMatchObject({
      status: 'APPROVED',
      customerStatus: 'WAITING_PAYMENT_REVIEW',
      bill: { status: 'AWAITING_PAYMENT' },
    });
    expect(data).toMatchObject({
      billId,
      paymentBankAccountId: accountId,
      bankAccountSnapshot: snapshot,
      status: 'PENDING_REVIEW',
      receivedAt: beforeDeadline.toISOString(),
    });
    expect(data.proofs).toHaveLength(1);
    expect(data.proofs[0]).toMatchObject({
      direction: 'CUSTOMER_TO_COMPANY',
      paymentId: data.id,
      mimeType: 'image/png',
      sizeBytes: png.length,
      submissionNo: 1,
    });
    expect(data.proofs[0]).not.toHaveProperty('storageKey');
    expect(data.proofs[0]).not.toHaveProperty('originalFilename');
    const row = await db.remittancePayment.findUniqueOrThrow({
      where: { id: data.id },
      include: { proofs: true },
    });
    expect(row).toMatchObject({
      verifiedAmountIdr: null,
      reviewedById: null,
      reviewedAt: null,
      rejectionReason: null,
      createdAt: beforeDeadline,
    });
    expect(row.proofs[0]).toMatchObject({
      uploadedById: users[0],
      uploadedAt: beforeDeadline,
      storageKey: /^remittance\/development\/payment-proofs\/[\da-f-]+$/,
    });
    expect(
      await db.remittanceBill.findUnique({ where: { id: billId } }),
    ).toEqual(beforeBill);
    expect(
      await db.remittanceRequest.findUnique({ where: { id: requestId } }),
    ).toEqual(beforeRequest);
    expect(await counts()).toEqual([1, 1, 1, 1]);
    const activity = await db.remittanceActivityLog.findFirstOrThrow({
      where: { requestId },
    });
    expect(activity.metadata).toMatchObject({
      paymentId: row.id,
      proofCount: 1,
      submissionNo: 1,
    });
    expect(logs.join('')).not.toContain(snapshot.accountNumber);
    expect(logs.join('')).not.toContain('original-private-name');
  });

  it('lists and downloads only for owner/CRM, with safe raw headers and no storage reads on denied access', async () => {
    await attach(post(null), png).expect(400);
    await attach(post(randomUUID(), -1), png).expect(401);
    await attach(post(randomUUID(), 1), png).expect(404);
    await attach(post(randomUUID(), 2), png).expect(403);
    expect(storage.put).not.toHaveBeenCalled();
    const submitted = (await attach(post(), png).expect(201)).body.data;
    const [currentKey] = objects.keys();
    const legacyKey = currentKey.replace('remittance/development/', '');
    objects.set(legacyKey, png);
    objects.delete(currentKey);
    await db.remittancePaymentProof.update({
      where: { id: submitted.proofs[0].id },
      data: { storageKey: legacyKey },
    });
    vi.stubEnv('SPACES_REMITTANCE_PREFIX', 'remittance/staging');
    const path = submitted.proofs[0].contentPath;
    for (const [actor, status] of [
      [-1, 401],
      [1, 404],
      [3, 403],
    ]) {
      await get(documents(), actor).expect(status);
      await get(path, actor).expect(status).expect('cache-control', 'no-store');
    }
    await get(
      `/remittance/documents/payment-proof/${randomUUID()}/content`,
    ).expect(404);
    expect(storage.read).not.toHaveBeenCalled();
    for (const actor of [0, 2]) {
      expect(
        (
          await get(documents(), actor)
            .expect(200)
            .expect('cache-control', 'no-store')
        ).body.data,
      ).toEqual(
        submitted.proofs.map((proof: object) => ({
          ...proof,
          reviewStatus: 'PENDING_REVIEW',
        })),
      );
      const content = await get(path, actor)
        .expect(200)
        .expect('cache-control', 'no-store')
        .expect('content-type', 'image/png')
        .expect('x-content-type-options', 'nosniff')
        .expect(
          'content-disposition',
          'attachment; filename="payment-proof.png"',
        );
      expect(content.body).toEqual(png);
      expect(storage.read).toHaveBeenLastCalledWith(legacyKey, png.length);
    }
  });

  it('accepts five images and exactly 5 MiB; rejects count, size, MIME spoof, damage and extra fields', async () => {
    await post().expect(400);
    await attach(post(), Buffer.alloc(0)).expect(400);
    let six = post();
    for (let i = 0; i < 6; i++) six = attach(six, png);
    await six.expect(400);
    await attach(post(), Buffer.alloc(MAX_IMAGE_BYTES + 1)).expect(413);
    await attach(post(), jpeg).expect(400);
    await attach(post(), Buffer.from('not an image')).expect(400);
    await attach(post(), png.subarray(0, png.length - 20)).expect(400);
    await attach(post(), png, 'file.gif', 'image/gif').expect(400);
    await attach(post().field('verifiedAmountIdr', '1200'), png).expect(400);
    await attach(post().field('paymentBankAccountId', accountId), png).expect(
      400,
    );
    await http()
      .post(payments())
      .auth(tokens[0], { type: 'bearer' })
      .set('Idempotency-Key', randomUUID())
      .send({ paymentBankAccountId: accountId })
      .expect(415);
    expect(await counts()).toEqual([0, 0, 0, 0]);
    expect(storage.put).not.toHaveBeenCalled();
    const fullSize = Buffer.concat([
      png,
      Buffer.alloc(MAX_IMAGE_BYTES - png.length),
    ]);
    let five = attach(post(), fullSize);
    five = attach(five, jpeg, 'proof.jpeg', 'image/jpeg');
    five = attach(five, webp, 'proof.webp', 'image/webp');
    const res = await attach(attach(five, png), png).expect(201);
    expect(res.body.data.proofs).toHaveLength(5);
    expect(
      res.body.data.proofs.map(
        (proof: { sizeBytes: number }) => proof.sizeBytes,
      ),
    ).toContain(MAX_IMAGE_BYTES);
    expect(await counts()).toEqual([1, 5, 1, 1]);
  });

  it('rejects unapproved Bills and missing or inactive destinations', async () => {
    await db.remittanceRequest.update({
      where: { id: requestId },
      data: { status: 'PENDING_REVIEW' },
    });
    await attach(post(), png).expect(409);
    await db.remittanceRequest.update({
      where: { id: requestId },
      data: { status: 'APPROVED' },
    });
    await attach(post(randomUUID(), 0, randomUUID()), png).expect(400);
    await db.paymentBankAccount.update({
      where: { id: accountId },
      data: { isActive: false },
    });
    await attach(post(), png).expect(400);
    expect(await counts()).toEqual([0, 0, 0, 0]);
    expect(storage.put).not.toHaveBeenCalled();
  });

  it.each([
    undefined,
    '',
    'remittance/../staging',
    'remittance/./staging',
    'remittance//staging',
    '/remittance/staging',
    'remittance/staging/',
    'remittance/%2e%2e',
    'remittance\\staging',
    'a'.repeat(973),
  ])(
    'rejects invalid proof prefix %s without writing files or receipts',
    async (prefix) => {
      vi.stubEnv('SPACES_REMITTANCE_PREFIX', prefix);
      await attach(post(), png).expect(503);
      expect(storage.put).not.toHaveBeenCalled();
      expect(storage.remove).not.toHaveBeenCalled();
      expect(await counts()).toEqual([0, 0, 0, 0]);
    },
  );

  it('replays the immutable result after deadline and master changes and conflicts on changed ordered bytes or account', async () => {
    const key = randomUUID();
    const original = await attach(
      attach(post(key), png),
      webp,
      'one.webp',
      'image/webp',
    ).expect(201);
    const second = await attach(post(), png).expect(201);
    expect(second.body.data.id).not.toBe(original.body.data.id);
    clock.now.mockReturnValue(expiresAt);
    await db.paymentBankAccount.update({
      where: { id: accountId },
      data: { accountNumber: '999', isActive: false },
    });
    vi.stubEnv('SPACES_REMITTANCE_PREFIX', 'remittance/staging');
    const replay = await attach(
      attach(post(key), png, 'renamed.png'),
      webp,
      'other.webp',
      'image/webp',
    ).expect(201);
    expect(replay.body.data).toEqual(original.body.data);
    const conflict = await attach(
      attach(post(key), webp, 'one.webp', 'image/webp'),
      png,
    ).expect(409);
    expect(conflict.body.error.code).toBe('REMITTANCE_IDEMPOTENCY_CONFLICT');
    await attach(
      attach(post(key, 0, randomUUID()), png),
      webp,
      'one.webp',
      'image/webp',
    ).expect(409);
    expect(await counts()).toEqual([2, 3, 2, 2]);
    expect(storage.put).toHaveBeenCalledTimes(3);
    expect(storage.remove).not.toHaveBeenCalled();
  });

  it('serializes concurrent same-key finalizations and removes only the loser’s files', async () => {
    let release!: () => void;
    const barrier = new Promise<void>((resolve) => {
      release = resolve;
    });
    storage.put.mockImplementation(async (key, body) => {
      await put(key, body);
      if (objects.size === 2) release();
      await barrier;
    });
    try {
      const key = randomUUID();
      const [first, retry] = await Promise.all([
        attach(post(key), png).timeout(4000).expect(201),
        attach(post(key), png).timeout(4000).expect(201),
      ]);
      expect(first.body.data).toEqual(retry.body.data);
      expect(await counts()).toEqual([1, 1, 1, 1]);
      const proof = await db.remittancePaymentProof.findFirstOrThrow({
        where: { payment: { billId } },
      });
      expect([...objects.keys()]).toEqual([proof.storageKey]);
      expect(storage.remove).toHaveBeenCalledTimes(1);
      expect(storage.remove).not.toHaveBeenCalledWith(proof.storageKey);
    } finally {
      release();
      storage.put.mockImplementation(put);
    }
  });

  it('cleans attempted objects on partial PUT and reports a failed cleanup without creating DB rows', async () => {
    const errorLog = vi.spyOn(Logger.prototype, 'error');
    storage.put
      .mockImplementationOnce(put)
      .mockImplementationOnce(async (key, bytes) => {
        await put(key, bytes);
        throw new Error('synthetic provider failure after PUT');
      });
    storage.remove.mockRejectedValueOnce(
      new Error('synthetic cleanup failure'),
    );
    const key = randomUUID();
    await attach(attach(post(key), png), png).expect(503);
    expect(await counts()).toEqual([0, 0, 0, 0]);
    expect(storage.remove).toHaveBeenCalledTimes(2);
    expect(errorLog).toHaveBeenCalledWith(
      expect.objectContaining({
        event: 'payment_proof_cleanup_failed',
        storageKey: expect.any(String),
      }),
    );
    const orphan = [...objects.keys()][0];
    expect(orphan).toBeDefined();
    await attach(post(key), png).expect(201);
    expect(await counts()).toEqual([1, 1, 1, 1]);
    expect(objects.size).toBe(2);
  });

  it('rolls back Payment/proof/log/idempotency and removes new files on a definite DB failure', async () => {
    await attach(post(), png).expect(201);
    const [winner] = objects.keys();
    const constraint = `phase6_fixture_${randomUUID().replaceAll('-', '')}`;
    // An isolated random-name constraint makes the final idempotency insert fail.
    const key = randomUUID();
    await db.$executeRawUnsafe(
      `ALTER TABLE "RemittanceIdempotency" ADD CONSTRAINT ${constraint} CHECK (key <> '${key}')`,
    );
    try {
      await attach(post(key), png).expect(500);
      expect(await counts()).toEqual([1, 1, 1, 1]);
      expect([...objects.keys()]).toEqual([winner]);
      expect(storage.remove).not.toHaveBeenCalledWith(winner);
    } finally {
      await db.$executeRawUnsafe(
        `ALTER TABLE "RemittanceIdempotency" DROP CONSTRAINT ${constraint}`,
      );
    }
    await attach(post(key), png).expect(201);
    expect(await counts()).toEqual([2, 2, 2, 2]);
  });

  it('retains committed files when the commit result is lost and replays after retry', async () => {
    const errorLog = vi.spyOn(Logger.prototype, 'error');
    const realTransaction = db.$transaction.bind(db);
    vi.spyOn(db, '$transaction').mockImplementationOnce(
      async (work, options) => {
        await realTransaction(work, options);
        throw new Error('synthetic lost commit response');
      },
    );
    const key = randomUUID();
    await attach(post(key), png).expect(500);
    expect(await counts()).toEqual([1, 1, 1, 1]);
    expect(objects.size).toBe(1);
    expect(storage.remove).not.toHaveBeenCalled();
    expect(errorLog).toHaveBeenCalledWith(
      expect.objectContaining({
        event: 'payment_proof_commit_uncertain',
        storageKeys: [...objects.keys()],
      }),
    );
    const result = await attach(post(key), png).expect(201);
    await get(result.body.data.proofs[0].contentPath).expect(200);
    expect(storage.put).toHaveBeenCalledTimes(1);
  });

  it('rechecks destination at finalization and cleans uploads if destination was deactivated', async () => {
    storage.put.mockImplementationOnce(async (key, body) => {
      await put(key, body);
      await db.paymentBankAccount.update({
        where: { id: accountId },
        data: { isActive: false },
      });
    });
    await attach(post(), png).expect(400);
    expect(objects.size).toBe(0);
    expect(await counts()).toEqual([0, 0, 0, 0]);
  });

  it('uses an exclusive deadline and keeps on-time proof WAITING_PAYMENT_REVIEW after expiry', async () => {
    clock.now.mockReturnValue(expiresAt);
    await attach(post(), png).expect(409);
    expect(storage.put).not.toHaveBeenCalled();
    expect(
      (await get(`${requests}/${requestId}`).expect(200)).body.data
        .customerStatus,
    ).toBe('EXPIRED');
    clock.now.mockReturnValue(beforeDeadline);
    storage.put.mockImplementationOnce(async (key, body) => {
      await put(key, body);
      clock.now.mockReturnValue(new Date(expiresAt.getTime() + 1000));
    });
    const result = await attach(post(), png).expect(201);
    expect(result.body.data.receivedAt).toBe(beforeDeadline.toISOString());
    await attach(post(), png).expect(409);
    for (const [path, actor] of readScopes) {
      const detail = await get(`${path}/${requestId}`, actor).expect(200);
      expect(detail.body.data).toMatchObject({
        status: 'APPROVED',
        customerStatus: 'WAITING_PAYMENT_REVIEW',
        bill: { status: 'AWAITING_PAYMENT' },
      });
      for (const filter of [
        '',
        '?customerStatus=WAITING_PAYMENT_REVIEW',
        '?customerStatus=PROCESSING',
        '?customerStatus=EXPIRED',
        '?customerStatus=WAITING_PAYMENT',
      ]) {
        const list = await get(`${path}${filter}`, actor).expect(200);
        const entry = list.body.data.items.find(
          (item: { id: string }) => item.id === requestId,
        );
        if (filter === '' || filter.includes('WAITING_PAYMENT_REVIEW'))
          expect(entry.customerStatus).toBe('WAITING_PAYMENT_REVIEW');
        else expect(entry).toBeUndefined();
      }
    }
    await get(`${requests}/${requestId}`, 1).expect(404);
    expect(
      (
        await get(
          `${requests}?customerStatus=WAITING_PAYMENT_REVIEW`,
          1,
        ).expect(200)
      ).body.data,
    ).toMatchObject({ items: [], pagination: { total: 0, totalPages: 0 } });
  });

  it('paginates matching customer and CRM items for pending proof versus paid Bills', async () => {
    const first = await submit();
    const second = await submit();
    await reject(first.id).expect(200);
    expect(await detail()).toMatchObject({
      customerStatus: 'WAITING_PAYMENT_REVIEW',
      bill: {
        payments: expect.arrayContaining([
          expect.objectContaining({ id: first.id, status: 'REJECTED' }),
          expect.objectContaining({ id: second.id, status: 'PENDING_REVIEW' }),
        ]),
      },
    });
    const extraIds: string[] = [];
    try {
      const waiting = await createApprovedRequest(
        new Date(issuedAt.getTime() + 1),
      );
      extraIds.push(waiting.id);
      await attach(
        post(undefined, 0, accountId, waiting.bills[0].id),
        png,
      ).expect(201);
      const paidIds = [];
      for (const offset of [3, 2]) {
        const paid = await createApprovedRequest(
          new Date(issuedAt.getTime() + offset),
        );
        extraIds.push(paid.id);
        paidIds.push(paid.id);
        const proof = (
          await attach(
            post(undefined, 0, accountId, paid.bills[0].id),
            png,
          ).expect(201)
        ).body.data;
        await verify(proof.id, '1200').expect(200);
      }
      for (const [path, actor] of readScopes) {
        for (const [customerStatus, ids] of [
          ['WAITING_PAYMENT_REVIEW', [waiting.id, requestId]],
          ['PROCESSING', paidIds],
        ] as const) {
          for (const page of [1, 2, 3]) {
            const id = ids[page - 1];
            const { body } = await get(path, actor)
              .query({
                customerStatus,
                status: 'APPROVED',
                createdFrom: issuedAt.toISOString(),
                createdBefore: new Date(issuedAt.getTime() + 4).toISOString(),
                ...(actor === 2 ? { customerId: users[0], providerId } : {}),
                page,
                limit: 1,
              })
              .expect(200);
            expect(body.data.pagination).toEqual({
              page,
              limit: 1,
              total: 2,
              totalPages: 2,
            });
            expect(body.data.items).toEqual(
              id ? [expect.objectContaining({ id, customerStatus })] : [],
            );
            if (id) {
              const response = await get(`${path}/${id}`, actor).expect(200);
              expect(response.body.data.customerStatus).toBe(customerStatus);
            }
          }
        }
      }
    } finally {
      await db.remittanceActivityLog.deleteMany({
        where: { requestId: { in: extraIds } },
      });
      await db.remittancePaymentProof.deleteMany({
        where: { payment: { bill: { requestId: { in: extraIds } } } },
      });
      await db.remittancePayment.deleteMany({
        where: { bill: { requestId: { in: extraIds } } },
      });
      await db.remittanceBill.deleteMany({
        where: { requestId: { in: extraIds } },
      });
      await db.remittanceRequest.deleteMany({
        where: { id: { in: extraIds } },
      });
    }
  });

  describe('CRM payment review', () => {
    it('validates actual amount, reason, revision and permission before any decision', async () => {
      const { id } = await submit();
      const input = { ...firstSubmission, verifiedAmountIdr: '1200' };
      for (const [actor, status] of [
        [-1, 401],
        [0, 403],
        [3, 403],
      ])
        await review(id, 'verify', input, randomUUID(), actor).expect(status);
      await review(id, 'verify', input, null).expect(400);
      for (const amount of [
        undefined,
        1200,
        '0',
        '-2',
        '1.25',
        '1e3',
        '1200\n',
        '1000000000000000000000000',
      ])
        await review(id, 'verify', {
          ...firstSubmission,
          verifiedAmountIdr: amount,
        }).expect(400);
      for (const reason of [undefined, '  ', 'a'.repeat(501)])
        await review(id, 'reject', { ...firstSubmission, reason }).expect(400);
      await review(id, 'verify', {
        verifiedAmountIdr: '1200',
        submissionNo: 1,
      }).expect(400);
      await review(id, 'verify', {
        verifiedAmountIdr: '1200',
        expectedVersion: 1,
      }).expect(400);
      await review(id, 'verify', { ...input, expectedVersion: 2 }).expect(409);
      await review(id, 'verify', { ...input, submissionNo: 2 }).expect(409);
      expect((await detail()).bill.payments[0]).toMatchObject({
        status: 'PENDING_REVIEW',
        version: 1,
        verifiedAmountIdr: null,
      });
      expect(
        await db.remittanceActivityLog.count({ where: { requestId } }),
      ).toBe(1);
    });

    it('credits an underpayment and accepts a different-account top-up after the original deadline', async () => {
      const first = await submit();
      expect((await detail(2)).bill.payments[0].availableActions).toEqual([
        'VERIFY_PAYMENT',
        'REJECT_PAYMENT',
      ]);
      clock.now.mockReturnValue(afterInitial);
      const partial = (
        await verify(first.id, '800')
          .expect(200)
          .expect('cache-control', 'no-store')
      ).body.data;
      expect(partial).toMatchObject({
        status: 'VERIFIED',
        version: 2,
        reviewedById: users[2],
        reviewedAt: afterInitial.toISOString(),
        topUpDueAt: nextDeadline.toISOString(),
        paymentSummary: {
          verifiedTotalIdr: '800',
          remainingIdr: '400',
          overpaidIdr: '0',
        },
      });
      expect(await detail()).toMatchObject({
        customerStatus: 'NEEDS_ACTION',
        availableActions: ['SUBMIT_PAYMENT'],
        bill: {
          status: 'AWAITING_PAYMENT',
          expiresAt: expiresAt.toISOString(),
          paymentDueAt: nextDeadline.toISOString(),
        },
      });
      clock.now.mockReturnValue(nextDeadline);
      await attach(post(), png).expect(409);
      expect((await detail()).customerStatus).toBe('NEEDS_ACTION');
      expect((await detail()).availableActions).not.toContain('SUBMIT_PAYMENT');
      clock.now.mockReturnValue(new Date(nextDeadline.getTime() - 1));
      const key = randomUUID();
      const topUp = await submit(key, otherAccountId);
      expect(topUp).toMatchObject({
        billId,
        paymentBankAccountId: otherAccountId,
      });
      clock.now.mockReturnValue(nextDeadline);
      expect((await detail()).customerStatus).toBe('WAITING_PAYMENT_REVIEW');
      const result = (await verify(topUp.id, '450').expect(200)).body.data;
      expect(result.paymentSummary).toEqual({
        verifiedTotalIdr: '1250',
        remainingIdr: '0',
        overpaidIdr: '50',
      });
      const row = await detail(2);
      expect(row).toMatchObject({
        status: 'APPROVED',
        customerStatus: 'PROCESSING',
        bill: {
          id: billId,
          status: 'PAID',
          paymentDueAt: null,
          topUpDueAt: null,
          receiveAmountCny: '10.00',
          adminFeeCny: '50.00',
          totalPayableIdr: '1200',
          paymentSummary: result.paymentSummary,
        },
      });
      expect(row.activities).toContainEqual(
        expect.objectContaining({
          action: 'PAYMENT_VERIFIED',
          actorId: users[2],
          metadata: expect.objectContaining({
            paymentId: topUp.id,
            submissionNo: 1,
            verifiedAmountIdr: '450',
          }),
        }),
      );
      await attach(post(), png).expect(409);
      expect(await submit(key, otherAccountId)).toEqual(topUp);
    });

    it('keeps a valid top-up receipt when a second underpayment extends the window during storage PUT', async () => {
      const first = await submit();
      const second = await submit();
      const receipt = new Date(afterInitial.getTime() + 1000);
      const extendedAt = new Date(receipt.getTime() + 1000);
      const key = randomUUID();
      clock.now.mockReturnValue(afterInitial);
      await verify(first.id, '800').expect(200);

      clock.now.mockReturnValue(receipt);
      storage.put.mockImplementationOnce(async (storageKey, bytes) => {
        await put(storageKey, bytes);
        clock.now.mockReturnValue(extendedAt);
        const { body } = await verify(second.id, '100').expect(200);
        expect(body.data.topUpDueAt).toBe(
          new Date(nextDeadline.getTime() + 2000).toISOString(),
        );
      });
      const topUp = await submit(key);
      expect(topUp).toMatchObject({
        status: 'PENDING_REVIEW',
        receivedAt: receipt.toISOString(),
      });
      expect(await submit(key)).toEqual(topUp);
      expect(await counts()).toEqual([3, 3, 3, 3]);
      expect(storage.put).toHaveBeenCalledTimes(3);
      expect(storage.remove).not.toHaveBeenCalled();
      expect(await detail()).toMatchObject({
        bill: {
          paymentSummary: { verifiedTotalIdr: '900', remainingIdr: '300' },
          payments: expect.arrayContaining([
            expect.objectContaining({ id: topUp.id, status: 'PENDING_REVIEW' }),
          ]),
        },
      });
    });

    it('rejects receipt times in the gap before a top-up window opens and exactly at its deadline', async () => {
      const first = await submit();
      const gap = new Date(expiresAt.getTime() + 500);
      clock.now.mockReturnValue(gap);
      await attach(post(), png).expect(409);

      clock.now.mockReturnValue(afterInitial);
      await verify(first.id, '800').expect(200);
      clock.now.mockReturnValue(nextDeadline);
      // Model an already timestamped receipt whose Bill is read after review.
      clock.now.mockReturnValueOnce(gap);
      await attach(post(), png).expect(409);
      await attach(post(), png).expect(409);
      expect(await counts()).toEqual([1, 1, 1, 1]);
      expect(storage.put).toHaveBeenCalledTimes(1);
    });

    it('rejects a new transfer if the Bill becomes paid during PUT and cleans only its new proof', async () => {
      const firstKey = randomUUID();
      const first = await submit(firstKey);
      const [existingKey] = objects.keys();
      storage.put.mockImplementationOnce(async (storageKey, bytes) => {
        await put(storageKey, bytes);
        await verify(first.id, '1200').expect(200);
      });
      const response = await attach(post(), png).expect(409);
      expect(response.body.error.message).toBe('Bill is not accepting payment');
      expect(await counts()).toEqual([1, 1, 1, 1]);
      expect([...objects.keys()]).toEqual([existingKey]);
      expect(storage.remove).toHaveBeenCalledTimes(1);
      expect(storage.remove).not.toHaveBeenCalledWith(existingKey);
      expect(await submit(firstKey)).toEqual(first);
      expect(storage.put).toHaveBeenCalledTimes(2);
      expect((await detail()).bill.status).toBe('PAID');
    });

    it('records a reject window without crediting funds or enabling replacement as a new transfer', async () => {
      const first = await submit();
      clock.now.mockReturnValue(afterInitial);
      const result = (await reject(first.id).expect(200)).body.data;
      expect(result).toMatchObject({
        status: 'REJECTED',
        version: 2,
        rejectionReason: 'Bukti belum cocok',
        reviewedById: users[2],
        reviewedAt: afterInitial.toISOString(),
        resubmissionDueAt: nextDeadline.toISOString(),
        topUpDueAt: null,
        verifiedAmountIdr: null,
        paymentSummary: {
          verifiedTotalIdr: '0',
          remainingIdr: '1200',
          overpaidIdr: '0',
        },
      });
      await attach(post(), png).expect(409);
      clock.now.mockReturnValue(nextDeadline);
      for (const [prefix, actor] of [
        [requests, 0],
        [`/crm${requests}`, 2],
      ] as const) {
        expect(await detail(actor)).toMatchObject({
          customerStatus: 'NEEDS_ACTION',
          bill: {
            resubmissionDueAt: nextDeadline.toISOString(),
            paymentDueAt: expiresAt.toISOString(),
            status: 'AWAITING_PAYMENT',
          },
        });
        for (const filter of [
          'NEEDS_ACTION',
          'WAITING_PAYMENT_REVIEW',
          'PROCESSING',
          'WAITING_PAYMENT',
          'EXPIRED',
        ]) {
          const { body } = await get(
            `${prefix}?customerStatus=${filter}`,
            actor,
          ).expect(200);
          expect(
            body.data.items.some(
              (item: { id: string }) => item.id === requestId,
            ),
          ).toBe(filter === 'NEEDS_ACTION');
        }
      }
      const doc = (await get(documents()).expect(200)).body.data[0];
      expect(doc).toMatchObject({ reviewStatus: 'REJECTED', submissionNo: 1 });
      expect(doc).not.toHaveProperty('storageKey');
      await get(doc.contentPath, 1).expect(404);
      await get(doc.contentPath, 2).expect(200);
    });

    it('serializes competing decisions and replays a same-key concurrent verification without double credit', async () => {
      const first = await submit();
      const second = await submit();
      const key = randomUUID();
      const responses = await Promise.all([
        verify(first.id, '1200', key),
        verify(first.id, '1200', key),
        review(
          first.id,
          'reject',
          { ...firstSubmission, reason: 'Different decision' },
          randomUUID(),
          4,
        ),
      ]);
      const accepted = responses[0].status === 200;
      expect(responses.map(({ status }) => status)).toEqual(
        accepted ? [200, 200, 409] : [409, 409, 200],
      );
      const { bill, activities } = await detail(2);
      expect(activities).toHaveLength(3);
      expect(bill.paymentSummary.verifiedTotalIdr).toBe(
        accepted ? '1200' : '0',
      );
      if (accepted)
        expect(responses[1].body.data).toEqual(responses[0].body.data);

      const nextKey = randomUUID();
      const replayed = await Promise.all([
        verify(second.id, '1200', nextKey).expect(200),
        verify(second.id, '1200', nextKey).expect(200),
      ]);
      expect(replayed[0].body.data).toEqual(replayed[1].body.data);
      expect(
        (await verify(second.id, '1200', nextKey).expect(200)).body.data,
      ).toEqual(replayed[0].body.data);
      const conflict = await verify(second.id, '1201', nextKey).expect(409);
      expect(conflict.body.error.code).toBe('REMITTANCE_IDEMPOTENCY_CONFLICT');
    });

    it('serializes two different credits; a later pending reject cannot undo PAID', async () => {
      const [first, second, third, fourth] = await Promise.all([
        submit(),
        submit(),
        submit(),
        submit(),
      ]);
      const credited = await Promise.all([
        verify(first.id, '800').expect(200),
        verify(second.id, '500', undefined, 4).expect(200),
      ]);
      expect(
        new Set(credited.map((entry) => entry.body.data.billStatus)),
      ).toEqual(new Set(['AWAITING_PAYMENT', 'PAID']));
      const result = (await reject(third.id).expect(200)).body.data;
      expect(result).toMatchObject({
        billStatus: 'PAID',
        resubmissionDueAt: null,
        topUpDueAt: null,
        paymentSummary: {
          verifiedTotalIdr: '1300',
          remainingIdr: '0',
          overpaidIdr: '100',
        },
      });
      expect(await detail()).toMatchObject({
        customerStatus: 'PROCESSING',
        bill: {
          status: 'PAID',
          paymentSummary: result.paymentSummary,
          payments: expect.arrayContaining([
            expect.objectContaining({
              id: fourth.id,
              status: 'PENDING_REVIEW',
            }),
          ]),
        },
      });
      for (const [path, actor] of readScopes) {
        const { reference } = await detail(actor);
        for (const status of ['PROCESSING', 'WAITING_PAYMENT_REVIEW']) {
          const { body } = await get(path, actor)
            .query({ customerStatus: status, reference, limit: 1 })
            .expect(200);
          expect(body.data.pagination.total).toBe(
            Number(status === 'PROCESSING'),
          );
          expect(body.data.items).toEqual(
            status === 'PROCESSING'
              ? [
                  expect.objectContaining({
                    id: requestId,
                    customerStatus: status,
                  }),
                ]
              : [],
          );
        }
      }
      expect(
        (await verify(fourth.id, '75').expect(200)).body.data,
      ).toMatchObject({
        billStatus: 'PAID',
        paymentSummary: {
          verifiedTotalIdr: '1375',
          remainingIdr: '0',
          overpaidIdr: '175',
        },
      });
      for (const status of ['PROCESSING', 'NEEDS_ACTION', 'EXPIRED']) {
        const { body } = await get(
          `${requests}?customerStatus=${status}`,
        ).expect(200);
        expect(
          body.data.items.some((item: { id: string }) => item.id === requestId),
        ).toBe(status === 'PROCESSING');
      }
    });

    it('keeps exact decimal credit and fails aggregate overflow before any mutation', async () => {
      const first = await submit();
      const second = await submit();
      const max = '999999999999999999999999';
      await verify(first.id, max).expect(200);
      const result = await verify(second.id, '1').expect(409);
      expect(result.body.error.code).toBe('REMITTANCE_VERIFIED_TOTAL_OVERFLOW');
      expect(await detail()).toMatchObject({
        bill: {
          status: 'PAID',
          paymentSummary: {
            verifiedTotalIdr: max,
            remainingIdr: '0',
            overpaidIdr: '999999999999999999998799',
          },
          payments: expect.arrayContaining([
            expect.objectContaining({
              id: second.id,
              version: 1,
              status: 'PENDING_REVIEW',
            }),
          ]),
        },
      });
    });

    it('rolls back review, Bill and idempotency if writing the audit fails', async () => {
      const { id } = await submit();
      const before = await db.remittanceBill.findUnique({
        where: { id: billId },
      });
      const key = randomUUID();
      const constraint = `phase7_fixture_${randomUUID().replaceAll('-', '')}`;
      await db.$executeRawUnsafe(
        `ALTER TABLE "RemittanceActivityLog" ADD CONSTRAINT ${constraint} CHECK (action <> 'PAYMENT_VERIFIED')`,
      );
      try {
        await verify(id, '1200', key).expect(500);
        expect(
          await db.remittanceBill.findUnique({ where: { id: billId } }),
        ).toEqual(before);
        expect(
          await db.remittancePayment.findUnique({ where: { id } }),
        ).toMatchObject({
          status: 'PENDING_REVIEW',
          version: 1,
          verifiedAmountIdr: null,
        });
        expect(await db.remittanceIdempotency.count({ where: { key } })).toBe(
          0,
        );
        expect(
          await db.remittanceActivityLog.count({ where: { requestId } }),
        ).toBe(1);
      } finally {
        await db.$executeRawUnsafe(
          `ALTER TABLE "RemittanceActivityLog" DROP CONSTRAINT ${constraint}`,
        );
      }
      await verify(id, '1200', key).expect(200);
    });

    it('uses the decision for each proof submission, not the latest Payment decision', async () => {
      const { id } = await submit();
      await reject(id).expect(200);
      // Future-format fixture only: Phase 7 exposes no replacement mutation.
      await db.remittancePayment.update({
        where: { id },
        data: {
          status: 'PENDING_REVIEW',
          rejectionReason: null,
          version: { increment: 1 },
          proofs: {
            create: {
              submissionNo: 2,
              storageKey: randomUUID(),
              mimeType: 'image/png',
              sizeBytes: 1,
              uploadedAt: beforeDeadline,
              uploadedById: users[0],
            },
          },
        },
      });
      await review(id, 'verify', {
        expectedVersion: 3,
        submissionNo: 1,
        verifiedAmountIdr: '1200',
      }).expect(409);
      expect((await detail()).customerStatus).toBe('WAITING_PAYMENT_REVIEW');
      await review(id, 'verify', {
        expectedVersion: 3,
        submissionNo: 2,
        verifiedAmountIdr: '1200',
      }).expect(200);
      const { body } = await get(documents()).expect(200);
      expect(body.data).toEqual(
        expect.arrayContaining([
          expect.objectContaining({
            submissionNo: 1,
            reviewStatus: 'REJECTED',
          }),
          expect.objectContaining({
            submissionNo: 2,
            reviewStatus: 'VERIFIED',
          }),
        ]),
      );
    });
  });

  describe('Phase 8 payment lifecycle', () => {
    const rejectedAt = new Date(expiresAt.getTime() + 1000);
    const due = rejectedAt.getTime() + 86_400_000;
    const replace = (
      id: string,
      key: string = randomUUID(),
      actor = 0,
      version = '2',
      submission = '1',
    ) =>
      attach(
        http()
          .post(`/remittance/payments/${id}/resubmit-proof`)
          .auth(tokens[actor], { type: 'bearer' })
          .set('Idempotency-Key', key)
          .field('expectedVersion', version)
          .field('submissionNo', submission),
        png,
      );
    const action = (
      path: string,
      body: object,
      actor = 0,
      key: string = randomUUID(),
    ) =>
      http()
        .post(path)
        .auth(tokens[actor], { type: 'bearer' })
        .set('Idempotency-Key', key)
        .send(body);
    const reopen = (body: object, actor = 2, key?: string) =>
      action(
        `/crm/remittance/bills/${billId}/reopen-proof-upload`,
        body,
        actor,
        key,
      );
    const cancel = (key?: string) =>
      action(
        `${requests}/${requestId}/cancel`,
        { expectedVersion: 1, confirmedNoTransfer: true },
        0,
        key,
      );
    const reopenRequest = (actor = 0, key?: string) =>
      action(
        `${requests}/${requestId}/reopen-review`,
        { expectedVersion: 1 },
        actor,
        key,
      );
    const correction = () =>
      action(
        `/crm${requests}/${requestId}/reopen-review`,
        {
          expectedVersion: 1,
          confirmedNoTransfer: true,
          reason: 'Reconfirm price',
        },
        2,
      );
    const replacement = (paymentId: string, expectedVersion = 2) => ({
      paymentId,
      expectedVersion,
      mode: 'REPLACEMENT',
      reason: 'Proof retry requested',
    });
    const rejectOne = async () => {
      const first = await submit();
      clock.now.mockReturnValue(rejectedAt);
      await reject(first.id).expect(200);
      return first;
    };

    it.each([undefined, 'false'] as const)(
      'replaces a rejected submission and retains its private proof history with obsolete lifecycle flag %s',
      async (flagValue) => {
        vi.stubEnv('REMITTANCE_PAYMENT_LIFECYCLE_ENABLED', flagValue);
        const first = await rejectOne();
        const key = randomUUID();
        const before = await db.remittanceBill.findUniqueOrThrow({
          where: { id: billId },
        });
        await replace(first.id, key, 1).expect(404);
        await replace(first.id, key, 2).expect(403);
        await replace(first.id, key, 0, '2.0').expect(400);
        await replace(first.id, key, 0, '1').expect(409);
        await db.paymentBankAccount.update({
          where: { id: accountId },
          data: { isActive: false },
        });
        clock.now.mockReturnValue(new Date(due - 1));
        expect((await detail()).bill.payments[0]).toMatchObject({
          replacementDueAt: new Date(due).toISOString(),
          availableActions: ['RESUBMIT_PROOF'],
        });
        const result = (await replace(first.id, key).expect(201)).body.data;
        expect(result).toMatchObject({
          id: first.id,
          billId,
          paymentBankAccountId: accountId,
          bankAccountSnapshot: snapshot,
          status: 'PENDING_REVIEW',
          submissionNo: 2,
          version: 3,
        });
        expect(
          await db.remittanceBill.findUniqueOrThrow({ where: { id: billId } }),
        ).toEqual(before);
        expect((await detail()).bill).toMatchObject({
          payments: [
            {
              status: 'PENDING_REVIEW',
              reviewedAt: null,
              rejectionReason: null,
            },
          ],
          paymentSummary: { verifiedTotalIdr: '0' },
        });
        await review(first.id, 'verify', {
          expectedVersion: 3,
          submissionNo: 1,
          verifiedAmountIdr: '1200',
        }).expect(409);
        clock.now.mockReturnValue(new Date(due + 1));
        expect((await detail()).customerStatus).toBe('WAITING_PAYMENT_REVIEW');
        const verified = (
          await review(first.id, 'verify', {
            expectedVersion: 3,
            submissionNo: 2,
            verifiedAmountIdr: '1200',
          }).expect(200)
        ).body.data;
        expect(verified).toMatchObject({
          billStatus: 'PAID',
          paymentSummary: { verifiedTotalIdr: '1200' },
        });
        expect((await replace(first.id, key).expect(201)).body.data).toEqual(
          result,
        );
        await replace(first.id, key, 0, '3').expect(409);
        const docs = (await get(documents()).expect(200)).body.data;
        expect(docs).toMatchObject([
          { submissionNo: 1, reviewStatus: 'REJECTED' },
          { submissionNo: 2, reviewStatus: 'VERIFIED' },
        ]);
        await get(docs[0].contentPath).expect(200);
        await get(docs[0].contentPath, 1).expect(404);
        expect(objects.size).toBe(2);
        expect((await counts()).slice(0, 2)).toEqual([1, 2]);
      },
    );

    it('keeps replacement targeted, checks both endpoints of the window and rejects receipts in the gap', async () => {
      const first = await rejectOne();
      const second = await (async () => {
        clock.now.mockReturnValue(beforeDeadline);
        const row = await submit();
        clock.now.mockReturnValue(rejectedAt);
        await reject(row.id).expect(200);
        return row;
      })();
      for (const time of [due, due + 1]) {
        clock.now.mockReturnValue(new Date(time));
        await replace(first.id).expect(409);
      }
      const now = new Date(due + 1000);
      clock.now.mockReturnValue(now);
      await reopen(replacement(first.id, 3), 3).expect(403);
      await reopen({
        ...replacement(first.id, 3),
        paymentId: undefined,
      }).expect(400);
      await reopen({
        expectedVersion: 3,
        mode: 'TOP_UP',
        reason: 'Not underpaid',
      }).expect(409);
      const key = randomUUID();
      const reopened = (
        await reopen(replacement(first.id, 3), 2, key).expect(200)
      ).body.data;
      expect(reopened).toMatchObject({
        openedAt: now.toISOString(),
        dueAt: new Date(now.getTime() + 86_400_000).toISOString(),
        version: 4,
      });
      expect(
        (await reopen(replacement(first.id, 3), 2, key).expect(200)).body.data,
      ).toEqual(reopened);
      expect((await detail()).bill.payments).toEqual(
        expect.arrayContaining([
          expect.objectContaining({
            id: first.id,
            status: 'REJECTED',
            version: 2,
            availableActions: ['RESUBMIT_PROOF'],
          }),
          expect.objectContaining({
            id: second.id,
            status: 'REJECTED',
            availableActions: [],
          }),
        ]),
      );
      clock.now.mockReturnValueOnce(new Date(due + 999));
      await replace(first.id).expect(409);
      await replace(second.id).expect(409);
      await attach(post(), png).expect(409);
      await replace(first.id).expect(201);
    });

    it('preserves a valid replacement receipt when CS extends its window in the middle of PUT', async () => {
      const { id } = await rejectOne();
      const receipt = new Date(due - 1);
      clock.now.mockReturnValue(receipt);
      storage.put.mockImplementationOnce(async (key, bytes) => {
        await put(key, bytes);
        clock.now.mockReturnValue(new Date(due + 1000));
        await reopen(replacement(id)).expect(200);
      });
      const result = (await replace(id).expect(201)).body.data;
      expect(result.receivedAt).toBe(receipt.toISOString());
      expect(objects.size).toBe(2);
    });

    it('reopens top-up only after verified underpayment, without reviving a replacement window', async () => {
      const first = await submit();
      const rejected = await rejectOne();
      await verify(first.id, '800').expect(200);
      const now = new Date(due + 1000);
      clock.now.mockReturnValue(now);
      const input = {
        expectedVersion: 3,
        mode: 'TOP_UP',
        reason: 'Send the shortfall',
      };
      await reopen({ ...input, paymentId: rejected.id }).expect(400);
      await reopen(input).expect(200);
      clock.now.mockReturnValueOnce(new Date(due + 500));
      await attach(post(), png).expect(409);
      await replace(rejected.id).expect(409);
      const topUp = await submit();
      await verify(topUp.id, '400').expect(200);
      await reopen({ ...input, expectedVersion: 5 }).expect(409);
      expect((await detail()).bill.paymentSummary.verifiedTotalIdr).toBe(
        '1200',
      );
    });

    it.each([true, false])(
      'commits one concurrent replacement (same key: %s) and cleans any losing files',
      async (sameKey) => {
        const { id } = await rejectOne();
        let arrived = 0;
        let release!: () => void;
        const gate = new Promise<void>((resolve) => {
          release = resolve;
        });
        const store = async (key: string, bytes: Buffer) => {
          await put(key, bytes);
          if (++arrived === 2) release();
          await gate;
        };
        storage.put.mockImplementationOnce(store).mockImplementationOnce(store);
        const key = randomUUID();
        const results = await Promise.all([
          replace(id, key),
          replace(id, sameKey ? key : randomUUID()),
        ]);
        expect(results.map((res) => res.status).sort((a, b) => a - b)).toEqual(
          sameKey ? [201, 201] : [201, 409],
        );
        if (sameKey) expect(results[0].body.data).toEqual(results[1].body.data);
        expect(storage.remove).toHaveBeenCalledTimes(1);
        expect(objects.size).toBe(2);
        expect((await counts()).slice(0, 2)).toEqual([1, 2]);
        expect(
          await db.remittanceActivityLog.count({
            where: { requestId, action: 'PAYMENT_PROOF_RESUBMITTED' },
          }),
        ).toBe(1);
      },
    );

    it('cleans only new files on storage failure, database rollback, and PAID during PUT', async () => {
      const settlement = await submit();
      const { id } = await rejectOne();
      const keys = [...objects.keys()];
      storage.put.mockImplementationOnce(async (key, bytes) => {
        await put(key, bytes);
        throw new Error('synthetic PUT failure');
      });
      await replace(id).expect(503);
      const constraint = `phase8_fixture_${randomUUID().replaceAll('-', '')}`;
      await db.$executeRawUnsafe(
        `ALTER TABLE "RemittanceActivityLog" ADD CONSTRAINT ${constraint} CHECK (action <> 'PAYMENT_PROOF_RESUBMITTED')`,
      );
      try {
        await replace(id).expect(500);
      } finally {
        await db.$executeRawUnsafe(
          `ALTER TABLE "RemittanceActivityLog" DROP CONSTRAINT ${constraint}`,
        );
      }
      storage.put.mockImplementationOnce(async (key, bytes) => {
        await put(key, bytes);
        await verify(settlement.id, '1200').expect(200);
      });
      await replace(id).expect(409);
      expect([...objects.keys()]).toEqual(keys);
      expect(storage.remove).toHaveBeenCalledTimes(3);
      expect(
        await db.remittancePayment.findUnique({ where: { id } }),
      ).toMatchObject({ status: 'REJECTED', version: 2 });
      expect((await counts()).slice(0, 2)).toEqual([2, 2]);
    });

    it('expires an empty Bill and issues only one new live Bill with optional CS repricing', async () => {
      const before = await detail();
      await reopenRequest().expect(409);
      clock.now.mockReturnValue(expiresAt);
      await reopenRequest(1).expect(404);
      const key = randomUUID();
      const reopenResult = await Promise.all([
        reopenRequest(0, key),
        reopenRequest(0, key),
        action(
          `/crm${requests}/${requestId}/approve`,
          { expectedVersion: 1 },
          2,
        ),
      ]);
      expect(reopenResult.map((res) => res.status)).toEqual([200, 200, 409]);
      expect(reopenResult[0].body.data).toMatchObject({
        id: requestId,
        reference: before.reference,
        status: 'PENDING_REVIEW',
        customerStatus: 'PENDING_REVIEW',
        bill: null,
        historicalBills: [
          { id: billId, status: 'EXPIRED', confirmedRate: '20.00' },
        ],
      });
      expect(reopenResult[1].body.data).toEqual(reopenResult[0].body.data);
      const receiptWhere = {
        actorId_scope_key: {
          actorId: users[0],
          scope: `request-expired:${requestId}`,
          key,
        },
      };
      const receipt = await db.remittanceIdempotency.findUniqueOrThrow({
        where: receiptWhere,
      });
      expect(receipt.response).toEqual(reopenResult[0].body.data);
      expect(await db.remittanceBill.count({ where: { requestId } })).toBe(1);
      expect(
        await db.remittanceRequest.findUniqueOrThrow({
          where: { id: requestId },
        }),
      ).toMatchObject({ confirmedRate: null, version: 2 });
      await http()
        .patch(`/crm${requests}/${requestId}`)
        .auth(tokens[2], { type: 'bearer' })
        .send({ expectedVersion: 2, confirmedRate: '30' })
        .expect(200);
      const approves = await Promise.all(
        [2, 4].map((actor) =>
          action(
            `/crm${requests}/${requestId}/approve`,
            { expectedVersion: 3 },
            actor,
          ),
        ),
      );
      expect(approves.map((res) => res.status).sort((a, b) => a - b)).toEqual([
        200, 409,
      ]);
      const after = await detail();
      expect(after.bill).toMatchObject({
        confirmedRate: '30.00',
        totalPayableIdr: '1800',
        expiresAt: new Date(expiresAt.getTime() + 86_400_000).toISOString(),
      });
      expect(after.bill.billNumber).not.toBe(before.bill.billNumber);
      expect(after.historicalBills[0]).toMatchObject({
        billNumber: before.bill.billNumber,
        totalPayableIdr: '1200',
        recipientSnapshot: before.bill.recipientSnapshot,
      });
      // Historical data imported with proof must not affect the new live Bill.
      const storageKey = randomUUID();
      await put(storageKey, png);
      await db.remittancePayment.create({
        data: {
          billId,
          paymentBankAccountId: accountId,
          bankAccountSnapshot: snapshot,
          proofs: {
            create: {
              submissionNo: 1,
              storageKey,
              mimeType: 'image/png',
              sizeBytes: png.length,
              uploadedAt: beforeDeadline,
              uploadedById: users[0],
            },
          },
        },
      });
      for (const [path, actor] of readScopes) {
        expect(await detail(actor)).toMatchObject({
          customerStatus: 'WAITING_PAYMENT',
          bill: { id: after.bill.id, payments: [] },
          historicalBills: [
            {
              id: billId,
              payments: [expect.objectContaining({ status: 'PENDING_REVIEW' })],
            },
          ],
        });
        for (const customerStatus of ['WAITING_PAYMENT_REVIEW', 'PROCESSING']) {
          const { body } = await get(path, actor)
            .query({ reference: before.reference, customerStatus })
            .expect(200);
          expect(body.data).toMatchObject({
            items: [],
            pagination: { total: 0 },
          });
        }
      }
      await attach(post(), png).expect(409);
      expect((await reopenRequest(0, key).expect(200)).body.data).toEqual(
        receipt.response,
      );
      expect(
        await db.remittanceIdempotency.findUniqueOrThrow({
          where: receiptWhere,
        }),
      ).toEqual(receipt);
      for (const [prefix, actor] of [
        ['', 0],
        ['/crm', 2],
      ] as const) {
        const { body } = await get(
          `${prefix}${requests}?customerStatus=WAITING_PAYMENT`,
          actor,
        ).expect(200);
        expect(body.data.items).toEqual(
          expect.arrayContaining([
            expect.objectContaining({
              id: requestId,
              bill: expect.objectContaining({ id: after.bill.id }),
            }),
          ]),
        );
      }
      const live = await db.remittanceBill.findUniqueOrThrow({
        where: { id: after.bill.id },
      });
      await expect(
        db.remittanceBill.create({
          data: {
            ...live,
            id: randomUUID(),
            billNumber: randomUUID(),
            recipientSnapshot: { fullName: 'Synthetic duplicate' },
          },
        }),
      ).rejects.toMatchObject({ code: 'P2002' });
    });

    it.each(['PENDING_REVIEW', 'REJECTED', 'VERIFIED'] as const)(
      'blocks no-transfer cancellation and reopen when proof is %s',
      async (status) => {
        const { id } = await submit();
        if (status === 'REJECTED') await reject(id).expect(200);
        if (status === 'VERIFIED') await verify(id, '800').expect(200);
        clock.now.mockReturnValue(new Date(due + 1));
        await cancel().expect(409);
        await correction().expect(409);
        await reopenRequest().expect(409);
        expect((await detail()).status).toBe('APPROVED');
      },
    );

    it.each(['cancel', 'correction', 'expired'] as const)(
      'rejects and cleans an upload that loses the Bill lock to %s',
      async (mode) => {
        const key = randomUUID();
        const change = () =>
          mode === 'cancel'
            ? cancel(key)
            : mode === 'correction'
              ? correction()
              : reopenRequest(0, key);
        await action(`${requests}/${requestId}/cancel`, {
          expectedVersion: 1,
          confirmedNoTransfer: false,
        }).expect(400);
        await action(
          `${requests}/${requestId}/cancel`,
          { expectedVersion: 1, confirmedNoTransfer: true },
          1,
        ).expect(404);
        storage.put.mockImplementationOnce(async (storageKey, bytes) => {
          await put(storageKey, bytes);
          clock.now.mockReturnValue(expiresAt);
          await change().expect(200);
        });
        await attach(post(), png).expect(409);
        expect(objects.size).toBe(0);
        expect(await counts()).toEqual([0, 0, 0, 0]);
        expect(await detail()).toMatchObject({
          status: mode === 'cancel' ? 'CANCELLED' : 'PENDING_REVIEW',
          historicalBills: [
            {
              id: billId,
              status: mode === 'expired' ? 'EXPIRED' : 'CANCELLED',
            },
          ],
        });
        if (mode === 'cancel') await change().expect(200);
      },
    );
  });

  describe('Phase 9 manual payout', () => {
    const call = (
      path: string,
      body: object,
      key: string = randomUUID(),
      actor = 2,
    ) =>
      http()
        .post(path)
        .auth(tokens[actor], { type: 'bearer' })
        .set('Idempotency-Key', key)
        .send(body);
    const start = (expectedVersion = 2, key?: string, actor = 2) =>
      call(
        `/crm/remittance/bills/${billId}/payout-attempts`,
        { expectedVersion },
        key,
        actor,
      );
    const attemptPath = (id: string, operation: string) =>
      `/crm/remittance/payout-attempts/${id}/${operation}`;
    const multipart = (
      id: string,
      version = 1,
      key: string = randomUUID(),
      ref = 'TX-SYNTHETIC',
      actor = 2,
    ) =>
      http()
        .post(attemptPath(id, 'succeed'))
        .auth(tokens[actor], { type: 'bearer' })
        .set('Idempotency-Key', key)
        .field('expectedVersion', String(version))
        .field('transferReference', ref);
    const succeed = (id: string, version = 1, key?: string, ref?: string) =>
      attach(multipart(id, version, key, ref), png);
    const resolve = (
      id: string,
      operation: 'fail' | 'mark-unknown',
      version = 1,
      key?: string,
      actor = 2,
    ) =>
      call(
        attemptPath(id, operation),
        {
          expectedVersion: version,
          reason: 'Synthetic reconciliation',
          ...(operation === 'fail' ? { confirmedFailed: true } : {}),
        },
        key,
        actor,
      );
    const paid = async () => {
      const payment = await submit();
      await verify(payment.id, '1200').expect(200);
      return payment;
    };
    const begin = async () => (await start().expect(201)).body.data;
    const blockedRequestActions = async () => {
      await call(
        `${requests}/${requestId}/cancel`,
        { expectedVersion: 1, confirmedNoTransfer: true },
        undefined,
        0,
      ).expect(409);
      await call(
        `${requests}/${requestId}/reopen-review`,
        { expectedVersion: 1 },
        undefined,
        0,
      ).expect(409);
      await call(`/crm${requests}/${requestId}/reopen-review`, {
        expectedVersion: 1,
        confirmedNoTransfer: true,
        reason: 'Cannot reissue',
      }).expect(409);
    };

    it('requires an approved paid live Bill with verified funds and uses the final snapshot', async () => {
      await start(1).expect(409);
      await start(1, undefined, 0).expect(403);
      await db.remittanceBill.update({
        where: { id: billId },
        data: { status: 'PAID' },
      });
      await start(1).expect(409);
      await db.remittanceBill.update({
        where: { id: billId },
        data: { status: 'AWAITING_PAYMENT' },
      });
      await paid();
      expect(
        await db.remittancePayoutAttempt.count({ where: { billId } }),
      ).toBe(0);
      const original = (await detail()).bill.recipientSnapshot;
      const service = await db.remittanceService.create({
        data: {
          customerId: users[0],
          providerId,
          fullName: 'Original master',
          accountIdentifier: '123',
          phone: '123',
        },
      });
      try {
        await db.remittanceRequest.update({
          where: { id: requestId },
          data: { serviceId: service.id, status: 'PENDING_REVIEW' },
        });
        await start().expect(409);
        await db.remittanceRequest.update({
          where: { id: requestId },
          data: { status: 'APPROVED' },
        });
        await db.remittanceBill.update({
          where: { id: billId },
          data: { status: 'EXPIRED' },
        });
        await start().expect(409);
        await db.remittanceBill.update({
          where: { id: billId },
          data: { status: 'PAID' },
        });
        await db.remittanceService.update({
          where: { id: service.id },
          data: { fullName: 'Changed master', accountIdentifier: '9999' },
        });
        const provider = await db.remittanceProvider.findUniqueOrThrow({
          where: { id: providerId },
        });
        await db.remittanceProvider.update({
          where: { id: providerId },
          data: { name: 'Changed provider' },
        });
        try {
          expect(await begin()).toMatchObject({
            recipientSnapshot: original,
            receiveAmountCny: '10.00',
            status: 'PROCESSING',
            processedById: users[2],
            attemptNo: 1,
          });
        } finally {
          await db.remittanceProvider.update({
            where: { id: providerId },
            data: { name: provider.name },
          });
        }
      } finally {
        await db.remittanceService.delete({ where: { id: service.id } });
      }
      expect((await detail()).customerStatus).toBe('PROCESSING');
    });

    it('keeps a single attempt for concurrent starts and replays the winning receipt', async () => {
      await paid();
      const key = randomUUID();
      const otherKey = randomUUID();
      const responses = await Promise.all([
        start(2, key),
        start(2, key),
        start(2, otherKey, 4),
      ]);
      expect(responses[0].status).toBe(responses[1].status);
      expect(
        [responses[0].status, responses[2].status].sort((a, b) => a - b),
      ).toEqual([201, 409]);
      expect(
        await db.remittancePayoutAttempt.count({ where: { billId } }),
      ).toBe(1);
      const winner = responses[0].status === 201 ? responses[0] : responses[2];
      expect((await detail(2)).availableActions).not.toContain('START_PAYOUT');
      await blockedRequestActions();
      const [winningKey, actor] =
        winner === responses[0] ? [key, 2] : [otherKey, 4];
      expect((await start(2, winningKey, actor).expect(201)).body.data).toEqual(
        winner.body.data,
      );
      await start(3, winningKey, actor).expect(409);
      await start(3).expect(409);
    });

    it('requires confirmed failure, blocks retry while unknown and permits retry after reconciliation', async () => {
      await paid();
      const first = await begin();
      await call(attemptPath(first.id, 'fail'), {
        expectedVersion: 1,
        reason: 'Timeout',
      }).expect(400);
      const key = randomUUID();
      const unknown = (
        await resolve(first.id, 'mark-unknown', 1, key).expect(200)
      ).body.data;
      expect(unknown).toMatchObject({
        status: 'UNKNOWN',
        completedAt: null,
        version: 2,
      });
      expect(
        (await resolve(first.id, 'mark-unknown', 1, key).expect(200)).body.data,
      ).toEqual(unknown);
      await start(3).expect(409);
      await blockedRequestActions();
      await resolve(first.id, 'fail', 1).expect(409);
      await resolve(first.id, 'fail', 2).expect(200);
      expect((await detail()).customerStatus).toBe('PROCESSING');
      expect((await detail(2)).availableActions).toContain('START_PAYOUT');
      const retry = (await start(3).expect(201)).body.data;
      expect(retry).toMatchObject({
        attemptNo: 2,
        billId,
        receiveAmountCny: '10.00',
      });
      expect((await detail()).bill.paymentSummary.verifiedTotalIdr).toBe(
        '1200',
      );
      expect(
        (await detail(2)).bill.payoutAttempts.map(
          ({ status }: { status: string }) => status,
        ),
      ).toEqual(['PROCESSING', 'FAILED']);
    });

    it('records success only after valid proof and keeps status, privacy, and late payment review consistent', async () => {
      const extra = await submit();
      await paid();
      const { id } = await begin();
      await resolve(id, 'mark-unknown').expect(200);
      await multipart(id, 2).expect(400);
      await attach(multipart(id, 2, undefined, ' '), png).expect(400);
      await attach(multipart(id, 2), Buffer.from('invalid')).expect(400);
      await attach(multipart(id, 2), Buffer.alloc(MAX_IMAGE_BYTES + 1)).expect(
        413,
      );
      await attach(multipart(id, 2, undefined, 'TX', 0), png).expect(403);
      expect((await detail()).customerStatus).toBe('PROCESSING');
      const key = randomUUID();
      const upload = () =>
        attach(
          attach(multipart(id, 2, key), png),
          jpeg,
          'fixture.jpeg',
          'image/jpeg',
        );
      const success = (await upload().expect(200)).body.data;
      expect(storage.put).toHaveBeenLastCalledWith(
        expect.stringMatching(
          /^remittance\/development\/payout-proofs\/[\da-f-]+$/,
        ),
        jpeg,
        'image/jpeg',
      );
      expect(success).toMatchObject({
        id,
        status: 'SUCCEEDED',
        transferReference: 'TX-SYNTHETIC',
        completedAt: beforeDeadline.toISOString(),
        version: 3,
        availableActions: [],
      });
      expect(success.proofs).toHaveLength(2);
      expect((await detail(2)).bill.payments).toEqual(
        expect.arrayContaining([
          expect.objectContaining({
            id: extra.id,
            availableActions: ['VERIFY_PAYMENT', 'REJECT_PAYMENT'],
          }),
        ]),
      );
      await verify(extra.id, '100').expect(200);
      const current = await detail();
      expect(current).toMatchObject({
        status: 'APPROVED',
        customerStatus: 'SUCCESS',
        availableActions: ['RECREATE_REMIT'],
        recreateRemit: { inputCurrency: 'CNY', inputAmount: '10.00' },
        bill: { status: 'PAID', paymentSummary: { verifiedTotalIdr: '1300' } },
      });
      await blockedRequestActions();
      await start(3).expect(409);
      await resolve(id, 'fail', 3).expect(409);
      for (const [prefix, actor] of [
        ['', 0],
        ['/crm', 2],
      ] as const) {
        for (const status of ['SUCCESS', 'PROCESSING']) {
          const { body } = await get(
            `${prefix}${requests}?customerStatus=${status}&reference=${current.reference}`,
            actor,
          ).expect(200);
          expect(body.data.pagination.total).toBe(status === 'SUCCESS' ? 1 : 0);
        }
      }
      const documentsResult = (await get(documents()).expect(200)).body.data;
      expect(documentsResult).toHaveLength(4);
      expect(documentsResult).toEqual(
        expect.arrayContaining([
          expect.objectContaining({
            direction: 'CUSTOMER_TO_COMPANY',
            reviewStatus: 'VERIFIED',
          }),
          expect.objectContaining({
            direction: 'COMPANY_TO_RECIPIENT',
            payoutAttemptId: id,
            attemptStatus: 'SUCCEEDED',
          }),
        ]),
      );
      await get(documents(), 1).expect(404);
      const path = success.proofs[0].contentPath;
      await get(path).expect(200).expect('cache-control', 'no-store');
      await get(path, 2).expect(200);
      await get(path, 1).expect(404);
      await get(path, 3).expect(403);
      expect(JSON.stringify(documentsResult)).not.toContain('storageKey');
      expect((await upload().expect(200)).body.data).toEqual(success);
      await succeed(id, 2, key, 'CHANGED').expect(409);
      await attach(
        attach(multipart(id, 2, key), png),
        webp,
        'fixture.webp',
        'image/webp',
      ).expect(409);
      expect((await detail()).customerStatus).toBe('SUCCESS');
    });

    it.each([true, false])(
      'serializes concurrent succeed calls (same key: %s)',
      async (sameKey) => {
        await paid();
        const { id } = await begin();
        let uploads = 0;
        let release!: () => void;
        const barrier = new Promise<void>((resolve) => {
          release = resolve;
        });
        const save = async (key: string, bytes: Buffer) => {
          await put(key, bytes);
          if (++uploads === 2) release();
          await barrier;
        };
        storage.put.mockImplementationOnce(save).mockImplementationOnce(save);
        const key = randomUUID();
        const results = await Promise.all([
          succeed(id, 1, key),
          succeed(id, 1, sameKey ? key : randomUUID()),
        ]);
        expect(
          results.map(({ status }) => status).sort((a, b) => a - b),
        ).toEqual(sameKey ? [200, 200] : [200, 409]);
        if (sameKey) expect(results[0].body.data).toEqual(results[1].body.data);
        expect(storage.remove).toHaveBeenCalledTimes(1);
        expect(objects.size).toBe(2);
        expect(
          await db.remittancePayoutProof.count({
            where: { payoutAttemptId: id },
          }),
        ).toBe(1);
      },
    );

    it.each(['fail', 'mark-unknown'] as const)(
      'rejects stale succeed when %s wins during PUT',
      async (operation) => {
        await paid();
        const { id } = await begin();
        const original = [...objects.keys()];
        storage.put.mockImplementationOnce(async (key, bytes) => {
          await put(key, bytes);
          await resolve(id, operation).expect(200);
          await resolve(
            id,
            operation === 'fail' ? 'mark-unknown' : 'fail',
            1,
            undefined,
            4,
          ).expect(409);
        });
        await succeed(id).expect(409);
        expect([...objects.keys()]).toEqual(original);
        expect((await detail()).customerStatus).toBe('PROCESSING');
        expect(
          await db.remittancePayoutProof.count({
            where: { payoutAttemptId: id },
          }),
        ).toBe(0);
      },
    );

    it('cleans failed PUT and audit rollback but preserves a committed proof after a lost response', async () => {
      await paid();
      const { id } = await begin();
      const original = [...objects.keys()];
      storage.put.mockImplementationOnce(async (key, bytes) => {
        await put(key, bytes);
        throw new Error('synthetic storage failure');
      });
      await succeed(id).expect(503);
      const constraint = `phase9_fixture_${randomUUID().replaceAll('-', '')}`;
      await db.$executeRawUnsafe(
        `ALTER TABLE "RemittanceActivityLog" ADD CONSTRAINT ${constraint} CHECK (action <> 'PAYOUT_SUCCEEDED')`,
      );
      const key = randomUUID();
      try {
        await succeed(id, 1, key).expect(500);
      } finally {
        await db.$executeRawUnsafe(
          `ALTER TABLE "RemittanceActivityLog" DROP CONSTRAINT ${constraint}`,
        );
      }
      expect([...objects.keys()]).toEqual(original);
      expect(
        await db.remittancePayoutProof.count({
          where: { payoutAttemptId: id },
        }),
      ).toBe(0);
      expect(await db.remittanceIdempotency.count({ where: { key } })).toBe(0);
      expect((await detail()).customerStatus).toBe('PROCESSING');
      const transact = db.$transaction.bind(db);
      vi.spyOn(db, '$transaction').mockImplementationOnce(
        async (work, options) => {
          await transact(work, options);
          throw new Error('synthetic lost commit response');
        },
      );
      await succeed(id, 1, key).expect(500);
      expect(objects.size).toBe(2);
      const saved = (await succeed(id, 1, key).expect(200)).body.data;
      await get(saved.proofs[0].contentPath).expect(200);
      expect(storage.remove).toHaveBeenCalledTimes(2);
      expect((await detail()).customerStatus).toBe('SUCCESS');
    });
  });

  describe('Phase 10 refund and CS handling', () => {
    const path = (action: string) =>
      `/crm/remittance/bills/${billId}/${action}`;
    const cancel = (key: string = randomUUID(), actor = 2) =>
      http()
        .post(`/crm${requests}/${requestId}/cancel`)
        .auth(tokens[actor], { type: 'bearer' })
        .set('Idempotency-Key', key)
        .send({
          expectedVersion: 1,
          reason: 'Customer confirmed cancellation',
        });
    const start = (version: number) =>
      http()
        .post(path('payout-attempts'))
        .auth(tokens[2], { type: 'bearer' })
        .set('Idempotency-Key', randomUUID())
        .send({ expectedVersion: version });
    const version = async () => (await detail(2)).bill.version as number;
    const paid = async (amount = '1400') => {
      const p = await submit();
      await verify(p.id, amount).expect(200);
      return p;
    };
    const form = (
      action: string,
      fields: Record<string, string>,
      actor = 2,
      key: string | null = randomUUID(),
    ) => {
      const call = http()
        .post(path(action))
        .auth(tokens[actor], { type: 'bearer' });
      if (key) call.set('Idempotency-Key', key);
      for (const [name, value] of Object.entries(fields))
        call.field(name, value);
      return call;
    };
    const refundForm = (
      v: number,
      amount: string,
      ref = 'REF-001',
      key?: string | null,
      actor = 2,
    ) =>
      form(
        'refunds',
        {
          ...snapshot,
          accountNumber: '0000987',
          expectedVersion: String(v),
          amountIdr: amount,
          refundReference: ref,
          reason: 'Verified refund',
        },
        actor,
        key,
      );
    const refund = (
      v: number,
      amount: string,
      ref?: string,
      key?: string,
      actor = 2,
    ) => attach(refundForm(v, amount, ref, key, actor), png);
    const decision = (id: string, action: string) =>
      http()
        .post(`/crm/remittance/payout-attempts/${id}/${action}`)
        .auth(tokens[2], { type: 'bearer' })
        .set('Idempotency-Key', randomUUID());

    it('records partial overpayment refunds without changing Success; protects proofs and replays the original receipt', async () => {
      await paid();
      const { id } = (await start(await version()).expect(201)).body.data;
      await attach(
        decision(id, 'succeed')
          .field('expectedVersion', '1')
          .field('transferReference', 'TX-001'),
        png,
      ).expect(200);
      const key = randomUUID();
      const v = await version();
      expect((await detail(2)).availableActions).toContain('RECORD_REFUND');
      vi.stubEnv('SPACES_REMITTANCE_PREFIX', 'remittance/staging');
      const first = (await refund(v, '80', 'R1', key).expect(201)).body.data;
      expect(storage.put).toHaveBeenLastCalledWith(
        expect.stringMatching(
          /^remittance\/staging\/refund-proofs\/[\da-f-]+$/,
        ),
        png,
        'image/png',
      );
      expect(first).toMatchObject({
        amountIdr: '80',
        processedById: users[2],
        refundedAt: beforeDeadline.toISOString(),
        destinationAccountSnapshot: { accountNumber: '0000987' },
        refundSummary: {
          dueIdr: '200',
          refundedIdr: '80',
          remainingIdr: '120',
        },
      });
      await refund(first.billVersion, '121', 'R2').expect(409);
      await refund(first.billVersion, '10', 'R1').expect(409);
      await refund(first.billVersion, '120', 'R2').expect(201);
      expect(await detail()).toMatchObject({
        customerStatus: 'SUCCESS',
        bill: {
          status: 'PAID',
          totalPayableIdr: '1200',
          receiveAmountCny: '10.00',
          refundSummary: {
            dueIdr: '200',
            refundedIdr: '200',
            remainingIdr: '0',
          },
          refunds: [
            expect.objectContaining({ processedById: null }),
            expect.objectContaining({ processedById: null }),
          ],
        },
      });
      expect((await detail(2)).availableActions).not.toContain('RECORD_REFUND');
      const { contentPath } = first.proofs[0];
      await get(contentPath).expect(200).expect('cache-control', 'no-store');
      await get(contentPath, 2).expect(200);
      await get(contentPath, 1).expect(404);
      await get(contentPath, 3).expect(403);
      const docs = (await get(documents()).expect(200)).body.data;
      expect(
        new Set(docs.map(({ direction }: { direction: string }) => direction)),
      ).toEqual(
        new Set([
          'CUSTOMER_TO_COMPANY',
          'COMPANY_TO_RECIPIENT',
          'COMPANY_TO_CUSTOMER_REFUND',
        ]),
      );
      expect(JSON.stringify(docs)).not.toContain('storageKey');
      expect(logs.join('\n')).not.toContain('0000987');
      expect((await refund(v, '80', 'R1', key).expect(201)).body.data).toEqual(
        first,
      );
      await refund(v, '81', 'R1', key).expect(409);
      await attach(
        refundForm(v, '80', 'R1', key),
        jpeg,
        'fixture.jpg',
        'image/jpeg',
      ).expect(409);
    });

    it.each([undefined, 'false'] as const)(
      'refunds all verified funds and reviews late evidence with obsolete refund flag %s',
      async (flagValue) => {
        vi.stubEnv('REMITTANCE_REFUND_ENABLED', flagValue);
        const extra = await submit();
        const rejected = await submit();
        await paid('1200');
        const key = randomUUID();
        await cancel(undefined, 0).expect(403);
        await http()
          .post(`/crm${requests}/${requestId}/cancel`)
          .auth(tokens[2], { type: 'bearer' })
          .send({ expectedVersion: 1, reason: 'Missing key' })
          .expect(409)
          .expect(({ body }) =>
            expect(body.error.code).toBe('REMITTANCE_REQUEST_NOT_PENDING'),
          );
        const result = (await cancel(key).expect(200)).body.data;
        expect(result).toMatchObject({
          customerStatus: 'CANCELLED',
          bill: {
            status: 'PAID',
            refundSummary: {
              dueIdr: '1200',
              refundedIdr: '0',
              remainingIdr: '1200',
            },
          },
        });
        await start(await version()).expect(409);
        await refund(await version(), '1200').expect(201);
        expect((await cancel(key).expect(200)).body.data).toEqual(result);
        expect((await detail(2)).bill.payments).toContainEqual(
          expect.objectContaining({
            id: extra.id,
            availableActions: ['VERIFY_PAYMENT', 'REJECT_PAYMENT'],
          }),
        );
        await verify(extra.id, '75').expect(200);
        await reject(rejected.id).expect(200);
        expect(await detail()).toMatchObject({
          customerStatus: 'CANCELLED',
          bill: {
            status: 'PAID',
            topUpDueAt: null,
            refundSummary: {
              dueIdr: '1275',
              refundedIdr: '1200',
              remainingIdr: '75',
            },
          },
        });
        await refund(await version(), '75', 'R-LATE').expect(201);
      },
    );

    it('closes an unpaid Bill and verifies pending payment without reviving it', async () => {
      const post = await submit();
      expect((await cancel().expect(200)).body.data.customerStatus).toBe(
        'CANCELLED',
      );
      expect(await detail(2)).toMatchObject({
        customerStatus: 'CANCELLED',
        bill: {
          payments: [
            expect.objectContaining({ id: post.id, status: 'PENDING_REVIEW' }),
          ],
        },
      });
      expect((await detail()).customerStatus).toBe('CANCELLED');
      await verify(post.id, '1300').expect(200);
      expect(await detail()).toMatchObject({
        customerStatus: 'CANCELLED',
        bill: {
          status: 'CANCELLED',
          paymentDueAt: null,
          refundSummary: { dueIdr: '1300', remainingIdr: '1300' },
        },
      });
      await refund(await version(), '1300').expect(201);
      expect(await db.remittanceBill.count({ where: { requestId } })).toBe(1);
    });

    it.each(['PROCESSING', 'UNKNOWN', 'SUCCEEDED'])(
      'blocks cancellation with a %s payout',
      async (state) => {
        await paid();
        const { id } = (await start(await version()).expect(201)).body.data;
        if (state === 'UNKNOWN')
          await decision(id, 'mark-unknown')
            .send({ expectedVersion: 1, reason: 'Awaiting bank' })
            .expect(200);
        if (state === 'SUCCEEDED')
          await attach(
            decision(id, 'succeed')
              .field('expectedVersion', '1')
              .field('transferReference', 'TX'),
            png,
          ).expect(200);
        await cancel().expect(409);
        expect((await detail(2)).availableActions).not.toContain(
          'CANCEL_REQUEST',
        );
      },
    );

    it('validates refund fields, size, content, amount range and CRM permissions', async () => {
      await paid();
      const v = await version();
      await refundForm(v, '10').expect(400);
      await attach(refundForm(v, '10', '  '), png).expect(400);
      await attach(refundForm(v, '10', 'REF', null), png).expect(400);
      await attach(refundForm(v, '10'), Buffer.from('invalid')).expect(400);
      await attach(
        refundForm(v, '10'),
        Buffer.alloc(MAX_IMAGE_BYTES + 1),
      ).expect(413);
      for (const amount of ['0', '1.05', '-1', '1e2', '1'.repeat(25)])
        await refund(v, amount).expect(400);
      await refund(v, '10', undefined, undefined, 0).expect(403);
      await refund(v, '10', undefined, undefined, 3).expect(403);
      await attach(
        form('refunds', {
          ...snapshot,
          bankName: ' ',
          expectedVersion: String(v),
          amountIdr: '10',
          reason: 'A',
          refundReference: 'REF',
        }),
        png,
      ).expect(400);
      expect(await db.remittanceRefund.count({ where: { billId } })).toBe(0);
    });

    it('serializes refund vs refund, refund vs review, and refund vs payout start without losing proof', async () => {
      const extra = await submit();
      await paid();
      const v = await version();
      let pending = 0;
      let release!: () => void;
      const barrier = new Promise<void>((resolve) => {
        release = resolve;
      });
      const save = async (key: string, bytes: Buffer) => {
        await put(key, bytes);
        if (++pending === 2) release();
        await barrier;
      };
      storage.put.mockImplementationOnce(save).mockImplementationOnce(save);
      const results = await Promise.all([
        refund(v, '150', 'R1'),
        refund(v, '150', 'R2', undefined, 4),
      ]);
      expect(results.map(({ status }) => status).sort((a, b) => a - b)).toEqual(
        [201, 409],
      );
      const after = await version();
      storage.put.mockImplementationOnce(async (key, bytes) => {
        await put(key, bytes);
        await verify(extra.id, '50').expect(200);
      });
      await refund(after, '50', 'R3').expect(409);
      const next = await version();
      storage.put.mockImplementationOnce(async (key, bytes) => {
        await put(key, bytes);
        await start(next).expect(201);
      });
      await refund(next, '50', 'R3').expect(409);
      expect((await detail()).bill.refundSummary).toEqual({
        dueIdr: '250',
        refundedIdr: '150',
        remainingIdr: '100',
      });
      expect(objects.size).toBe(3);
    });

    it('rejects stale refund across cancellation, then calculates the full balance', async () => {
      await paid();
      const v = await version();
      storage.put.mockImplementationOnce(async (key, bytes) => {
        await put(key, bytes);
        await cancel().expect(200);
      });
      await refund(v, '100').expect(409);
      await start(v).expect(409);
      await refund(await version(), '1400').expect(201);
      expect(objects.size).toBe(2);
    });

    it('serializes cancellation against payout start and Payment verification', async () => {
      const extra = await submit();
      await paid();
      const v = await version();
      const [cancelled, started, verified] = await Promise.all([
        cancel(),
        start(v),
        verify(extra.id, '25'),
      ]);
      expect(verified.status).toBe(200);
      if (started.status === 201) expect(cancelled.status).toBe(409);
      else {
        expect(started.status).toBe(409);
        expect(cancelled.status).toBe(200);
      }
      const current = await detail();
      expect(current.bill.status).toBe('PAID');
      expect(current.bill.refundSummary.dueIdr).toBe(
        cancelled.status === 200 ? '1425' : '225',
      );
    });

    it('rolls back failed audit, cleans new uploads, and preserves a committed refund on uncertain COMMIT', async () => {
      await paid();
      const v = await version();
      const original = [...objects.keys()];
      storage.put.mockImplementationOnce(async (key, bytes) => {
        await put(key, bytes);
        throw new Error('synthetic storage timeout');
      });
      await refund(v, '20').expect(503);
      const constraint = `refund_fixture_${randomUUID().replaceAll('-', '')}`;
      await db.$executeRawUnsafe(
        `ALTER TABLE "RemittanceActivityLog" ADD CONSTRAINT ${constraint} CHECK (action <> 'REFUND_RECORDED')`,
      );
      const key = randomUUID();
      try {
        await refund(v, '20', 'REF', key).expect(500);
      } finally {
        await db.$executeRawUnsafe(
          `ALTER TABLE "RemittanceActivityLog" DROP CONSTRAINT ${constraint}`,
        );
      }
      expect([...objects.keys()]).toEqual(original);
      expect(await version()).toBe(v);
      expect(await db.remittanceIdempotency.count({ where: { key } })).toBe(0);
      expect(await db.remittanceRefund.count({ where: { billId } })).toBe(0);
      const transact = db.$transaction.bind(db);
      vi.spyOn(db, '$transaction').mockImplementationOnce(
        async (work, options) => {
          await transact(work, options);
          throw new Error('lost commit response');
        },
      );
      await refund(v, '20', 'REF', key).expect(500);
      const replay = (await refund(v, '20', 'REF', key).expect(201)).body.data;
      await get(replay.proofs[0].contentPath).expect(200);
      expect(objects.size).toBe(2);
    });

    it('records actual inactive-account and late proofs without changing customer gates or old snapshots', async () => {
      const prior = await submit();
      const record = (
        v: number,
        account: string,
        actual = snapshot,
        actor = 2,
      ) =>
        attach(
          form(
            'payments',
            {
              ...actual,
              expectedVersion: String(v),
              paymentBankAccountId: account,
              reason: 'Reconciled destination from proof',
            },
            actor,
          ),
          png,
        );
      await record(1, accountId).expect(409);
      await record(1, accountId, snapshot, 0).expect(403);
      await db.paymentBankAccount.update({
        where: { id: accountId },
        data: { isActive: false, accountHolderName: 'Updated master name' },
      });
      await attach(post(), png).expect(400);
      await record(1, accountId, {
        ...snapshot,
        accountNumber: 'wrong',
      }).expect(400);
      const first = (await record(1, accountId).expect(201)).body.data;
      expect(first).toMatchObject({
        status: 'PENDING_REVIEW',
        billId,
        bankAccountSnapshot: snapshot,
        billVersion: 2,
      });
      expect(
        (
          await db.remittancePayment.findUniqueOrThrow({
            where: { id: prior.id },
          })
        ).bankAccountSnapshot,
      ).toEqual(snapshot);
      clock.now.mockReturnValue(afterInitial);
      await attach(post(undefined, 0, otherAccountId), png).expect(409);
      const late = (
        await record(2, otherAccountId, {
          ...snapshot,
          accountNumber: '00005555',
        }).expect(201)
      ).body.data;
      expect((await detail()).bill.paymentSummary.verifiedTotalIdr).toBe('0');
      expect(
        await db.remittanceActivityLog.count({
          where: { requestId, action: 'PAYMENT_PROOF_RECORDED_BY_CRM' },
        }),
      ).toBe(2);
      await verify(late.id, '1200').expect(200);
      await db.remittanceBill.update({
        where: { id: billId },
        data: { status: 'EXPIRED' },
      });
      await record(
        await db.remittanceBill
          .findUniqueOrThrow({ where: { id: billId } })
          .then((x) => x.version),
        accountId,
      ).expect(409);
    });
  });

  it('documents multipart, review and raw content in OpenAPI', async () => {
    const { body } = await get('/docs-json', -1).expect(200);
    for (const decision of ['verify', 'reject']) {
      const route =
        body.paths[`/crm/remittance/payments/{id}/${decision}`].post;
      expect(route.parameters).toContainEqual(
        expect.objectContaining({ name: 'Idempotency-Key', required: true }),
      );
      expect(route.responses['200']).toBeDefined();
    }
    const submit = body.paths['/remittance/bills/{id}/payments'].post;
    expect(
      submit.requestBody.content['multipart/form-data'].schema,
    ).toMatchObject({
      required: ['paymentBankAccountId', 'proofs'],
      properties: { proofs: { minItems: 1, maxItems: 5 } },
    });
    expect(submit.parameters).toContainEqual(
      expect.objectContaining({ name: 'Idempotency-Key', required: true }),
    );
    const replace = body.paths['/remittance/payments/{id}/resubmit-proof'].post;
    expect(
      replace.requestBody.content['multipart/form-data'].schema,
    ).toMatchObject({
      required: ['expectedVersion', 'submissionNo', 'proofs'],
      properties: { proofs: { minItems: 1, maxItems: 5 } },
    });
    for (const path of [
      '/crm/remittance/bills/{id}/reopen-proof-upload',
      '/crm/remittance/requests/{id}/reopen-review',
      '/remittance/requests/{id}/reopen-review',
      '/remittance/requests/{id}/cancel',
    ]) {
      expect(body.paths[path].post.parameters).toContainEqual(
        expect.objectContaining({ name: 'Idempotency-Key', required: true }),
      );
      expect(body.paths[path].post.responses['200']).toBeDefined();
    }
    for (const [path, status] of [
      ['/crm/remittance/bills/{id}/payout-attempts', '201'],
      ['/crm/remittance/payout-attempts/{id}/succeed', '200'],
      ['/crm/remittance/payout-attempts/{id}/fail', '200'],
      ['/crm/remittance/payout-attempts/{id}/mark-unknown', '200'],
    ]) {
      const route = body.paths[path].post;
      expect(route.parameters).toContainEqual(
        expect.objectContaining({ name: 'Idempotency-Key', required: true }),
      );
      expect(route.responses[status]).toBeDefined();
    }
    expect(
      body.paths['/crm/remittance/payout-attempts/{id}/succeed'].post
        .requestBody.content['multipart/form-data'].schema,
    ).toMatchObject({
      required: ['expectedVersion', 'transferReference', 'proofs'],
      properties: { proofs: { minItems: 1, maxItems: 5 } },
    });
    expect(
      body.paths['/remittance/requests/{id}/documents'].get.responses['200']
        .content['application/json'].schema.properties.data.items.oneOf,
    ).toHaveLength(3);
    for (const action of ['refunds', 'payments']) {
      const op = body.paths[`/crm/remittance/bills/{id}/${action}`].post;
      expect(op.parameters).toContainEqual(
        expect.objectContaining({ name: 'Idempotency-Key', required: true }),
      );
      expect(
        op.requestBody.content['multipart/form-data'].schema.required,
      ).toContain('proofs');
      expect(op.responses['201']).toBeDefined();
    }
    expect(
      body.paths['/remittance/documents/refund-proof/{id}/content'].get
        .responses['200'].content['image/png'].schema.format,
    ).toBe('binary');
    expect(
      body.paths['/remittance/documents/payout-proof/{id}/content'].get
        .responses['200'].content['image/png'].schema.format,
    ).toBe('binary');
    expect(
      body.paths['/remittance/documents/payment-proof/{id}/content'].get
        .responses['200'].content['image/png'].schema.format,
    ).toBe('binary');
  });
});
