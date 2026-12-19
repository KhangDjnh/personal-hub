import { Hono, type Context } from 'hono';
import type { VaultEntry, VaultEntryInput } from '../../shared/types.ts';
import type { AppVariables, Env } from '../types.ts';
import { requireAuth } from '../middleware/auth.ts';
import { decryptAesGcm, encryptAesGcm } from '../services/crypto.ts';
import { GoogleDriveProvider } from '../services/storage/gdrive.ts';
import { StorageError } from '../services/storage/types.ts';

interface VaultDocument {
  version: 1;
  updatedAt: string | null;
  entries: VaultEntry[];
}

export const vaultRoutes = new Hono<{ Bindings: Env; Variables: AppVariables }>();

vaultRoutes.use('*', requireAuth);

function requireVaultKey(env: Env): string {
  const key = env.VAULT_ENCRYPTION_KEY?.trim();
  if (!key || key.length < 16 || key.startsWith('thay_bang_')) {
    throw new StorageError(
      500,
      'Server chưa cấu hình VAULT_ENCRYPTION_KEY để mã hóa kho mật khẩu.'
    );
  }
  return key;
}

function parseEntryInput(body: unknown): VaultEntryInput {
  if (!body || typeof body !== 'object') {
    throw new StorageError(400, 'Dữ liệu mục mật khẩu không hợp lệ.');
  }
  const raw = body as Record<string, unknown>;
  const appOrUrl = typeof raw.appOrUrl === 'string' ? raw.appOrUrl.trim() : '';
  const accountName = typeof raw.accountName === 'string' ? raw.accountName.trim() : '';
  const username = typeof raw.username === 'string' ? raw.username.trim() : '';
  const password = typeof raw.password === 'string' ? raw.password : '';
  const secretKey = typeof raw.secretKey === 'string' ? raw.secretKey.trim() : '';

  if (!appOrUrl) {
    throw new StorageError(400, 'Vui lòng nhập URL trang web hoặc tên ứng dụng.');
  }
  if (!username && !accountName) {
    throw new StorageError(400, 'Vui lòng nhập tên tài khoản hoặc username đăng nhập.');
  }
  if (
    appOrUrl.length > 500 ||
    accountName.length > 200 ||
    username.length > 300 ||
    password.length > 1000 ||
    secretKey.length > 1000
  ) {
    throw new StorageError(400, 'Độ dài dữ liệu vượt quá giới hạn cho phép.');
  }

  return { appOrUrl, accountName, username, password, secretKey };
}

async function loadVault(env: Env): Promise<VaultDocument> {
  const key = requireVaultKey(env);
  const storage = new GoogleDriveProvider(env);
  const encrypted = await storage.readVaultFile();
  if (!encrypted) {
    return { version: 1, updatedAt: null, entries: [] };
  }

  let plaintext: string;
  try {
    plaintext = await decryptAesGcm(encrypted, key);
  } catch {
    throw new StorageError(
      500,
      'Không thể giải mã kho mật khẩu. Kiểm tra lại VAULT_ENCRYPTION_KEY.'
    );
  }

  try {
    const parsed = JSON.parse(plaintext) as Partial<VaultDocument>;
    return {
      version: 1,
      updatedAt: typeof parsed.updatedAt === 'string' ? parsed.updatedAt : null,
      entries: Array.isArray(parsed.entries) ? parsed.entries : [],
    };
  } catch {
    throw new StorageError(500, 'Cấu trúc dữ liệu kho mật khẩu bị hỏng.');
  }
}

async function saveVault(env: Env, doc: VaultDocument): Promise<void> {
  const key = requireVaultKey(env);
  const storage = new GoogleDriveProvider(env);
  const encrypted = await encryptAesGcm(JSON.stringify(doc), key);
  await storage.writeVaultFile(encrypted);
}

function handleVaultError(
  c: Context<{ Bindings: Env; Variables: AppVariables }>,
  error: unknown
) {
  if (error instanceof StorageError) {
    return c.json(
      { error: error.message },
      error.status as 400 | 401 | 403 | 404 | 413 | 500 | 502
    );
  }
  console.error('Unexpected vault error:', error);
  return c.json({ error: 'Đã xảy ra lỗi khi xử lý kho mật khẩu.' }, 500);
}

vaultRoutes.get('/', async (c) => {
  try {
    const doc = await loadVault(c.env);
    c.header('Cache-Control', 'private, no-store');
    return c.json({ entries: doc.entries, updatedAt: doc.updatedAt });
  } catch (err) {
    return handleVaultError(c, err);
  }
});

vaultRoutes.post('/', async (c) => {
  try {
    const input = parseEntryInput(await c.req.json());
    const doc = await loadVault(c.env);
    const now = new Date().toISOString();

    const entry: VaultEntry = {
      id: crypto.randomUUID(),
      ...input,
      createdAt: now,
      updatedAt: now,
    };

    doc.entries.unshift(entry);
    doc.updatedAt = now;
    await saveVault(c.env, doc);

    c.header('Cache-Control', 'private, no-store');
    return c.json(entry, 201);
  } catch (err) {
    return handleVaultError(c, err);
  }
});

vaultRoutes.put('/:id', async (c) => {
  try {
    const entryId = c.req.param('id');
    const input = parseEntryInput(await c.req.json());
    const doc = await loadVault(c.env);
    const idx = doc.entries.findIndex((item) => item.id === entryId);
    if (idx === -1) {
      return c.json({ error: 'Không tìm thấy mục mật khẩu.' }, 404);
    }

    const now = new Date().toISOString();
    const updated: VaultEntry = {
      ...doc.entries[idx],
      ...input,
      updatedAt: now,
    };
    doc.entries[idx] = updated;
    doc.updatedAt = now;
    await saveVault(c.env, doc);

    c.header('Cache-Control', 'private, no-store');
    return c.json(updated);
  } catch (err) {
    return handleVaultError(c, err);
  }
});

vaultRoutes.delete('/:id', async (c) => {
  try {
    const entryId = c.req.param('id');
    const doc = await loadVault(c.env);
    const nextEntries = doc.entries.filter((item) => item.id !== entryId);
    if (nextEntries.length === doc.entries.length) {
      return c.json({ error: 'Không tìm thấy mục mật khẩu.' }, 404);
    }

    doc.entries = nextEntries;
    doc.updatedAt = new Date().toISOString();
    await saveVault(c.env, doc);

    return c.json({ ok: true });
  } catch (err) {
    return handleVaultError(c, err);
  }
});
