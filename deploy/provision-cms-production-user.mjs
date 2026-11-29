import fs from 'node:fs';
import { PrismaService } from '/app/dist/database/prisma.service.js';

const [emailInput, firstNameInput, lastNameInput = ''] = process.argv.slice(1);
const email = emailInput?.trim().toLowerCase();
const firstName = firstNameInput?.trim();
const lastName = lastNameInput.trim();
const password = fs.readFileSync(0, 'utf8');
const base = 'http://127.0.0.1:3001';
const stop = message => Object.assign(new Error(message), { safe: true });
const prisma = new PrismaService();
const refreshTokens = [];
async function api(path, body, token) {
  const response = await fetch(base + path, {
    method: body ? 'POST' : 'GET',
    headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
    ...(body ? { body: JSON.stringify(body) } : {}),
    signal: AbortSignal.timeout(15000),
  });
  if (!response.ok) throw stop(`${path}: HTTP ${response.status}`);
  return (await response.json()).data;
}
try {
  if (!email || !firstName) throw stop('Email dan nama depan wajib diisi');
  if (new URL(process.env.DATABASE_URL).pathname !== '/eth_apps_production') throw stop('Database harus production');
  if (process.env.LOG_HTTP_BODY !== 'false') throw stop('LOG_HTTP_BODY harus false');
  if (password.length < 8 || password.length > 128) throw stop('Password harus 8-128 karakter');
  await prisma.$connect();
  const existing = await prisma.user.findUnique({ where: { email }, select: { id: true } });
  const auth = await api(existing ? '/auth/login' : '/auth/register', existing
    ? { email, password }
    : { email, password, firstName, lastName, acceptedTerms: true });
  refreshTokens.push(auth.refreshToken);
  if (auth.user?.email !== email || !auth.user?.id || !auth.accessToken || !auth.refreshToken) throw stop('Respons autentikasi tidak sesuai');
  const userId = auth.user.id;
  await prisma.$transaction(async tx => {
    await tx.userPermissionGrant.upsert({
      where: { userId_permission: { userId, permission: 'CMS_ACCESS' } },
      update: {}, create: { userId, permission: 'CMS_ACCESS' },
    });
    await tx.authorProfile.upsert({
      where: { userId }, update: {},
      create: { userId, slug: `author-${userId}`, jobTitle: 'Admin CMS', bio: 'Pengelola konten ETH Cargo.', linkedinUrl: '' },
    });
  });
  const verified = existing ? auth : await api('/auth/login', { email, password });
  if (!existing) refreshTokens.push(verified.refreshToken);
  if (!verified.accessToken || !verified.refreshToken) throw stop('Respons login tidak sesuai');
  const me = await api('/auth/me', null, verified.accessToken);
  if (!me.permissions?.includes('CMS_ACCESS') || !me.authorProfile) throw stop('Permission/profile belum sesuai');
  await api('/cms/banners', null, verified.accessToken);
  console.log(JSON.stringify({ email: me.email, name: `${me.firstName} ${me.lastName ?? ''}`.trim(), permissions: me.permissions, authorSlug: me.authorProfile.slug, loginApi: 'OK', cmsAccess: 'OK' }, null, 2));
} catch (error) {
  console.error('STOP:', error.safe ? error.message : (error.code || error.name || 'Provisioning gagal'));
  process.exitCode = 1;
} finally {
  for (const refreshToken of new Set(refreshTokens.filter(Boolean))) {
    try {
      const response = await fetch(base + '/auth/logout', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ refreshToken }), signal: AbortSignal.timeout(10000) });
      if (!response.ok) throw new Error();
    } catch { console.error('Sesi verifikasi belum berhasil ditutup'); process.exitCode = 1; }
  }
  await prisma.$disconnect();
}
