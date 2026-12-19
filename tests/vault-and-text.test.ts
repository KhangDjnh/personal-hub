import { afterEach, describe, expect, it, vi } from 'vitest';
import app from '../src/server/index.ts';
import {
  decryptAesGcm,
  encryptAesGcm,
  hashPassword,
  signJwt,
} from '../src/server/services/crypto.ts';
import { GoogleDriveProvider, VAULT_FILE_NAME } from '../src/server/services/storage/gdrive.ts';
import type { Env } from '../src/server/types.ts';
import {
  generateStrongPassword,
  generateTotp,
  parseTotpSecret,
} from '../src/client/utils/totp.ts';

const ROOT_ID = '17p6bKfYSoXevyRjzcH90COqLO0U1wURF';
const TEST_VAULT_KEY = '0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef';

async function makeEnv(): Promise<Env> {
  const pepper = 'test-pepper-vault-123456';
  const passwordHash = await hashPassword('secret-pass-123', pepper);
  return {
    AUTH_USERNAME: 'admin',
    AUTH_PEPPER: pepper,
    AUTH_PASSWORD_HASH: passwordHash,
    JWT_SECRET: 'jwt-secret-vault-tests-1234567890',
    VAULT_ENCRYPTION_KEY: TEST_VAULT_KEY,
    GOOGLE_CLIENT_ID: 'client-id',
    GOOGLE_CLIENT_SECRET: 'client-secret',
    GOOGLE_REFRESH_TOKEN: `refresh-${Math.random().toString(36).slice(2)}`,
    GDRIVE_ROOT_FOLDER_ID: ROOT_ID,
  };
}

describe('AES-256-GCM vault crypto', () => {
  it('encrypts and decrypts payloads with unique random IVs and rejects wrong keys or tampering', async () => {
    const plaintext = JSON.stringify({ entries: [{ username: 'khang', password: 'p@ss' }] });
    const enc1 = await encryptAesGcm(plaintext, TEST_VAULT_KEY);
    const enc2 = await encryptAesGcm(plaintext, TEST_VAULT_KEY);

    expect(enc1).not.toEqual(enc2);
    expect(enc1).not.toContain('p@ss');
    expect(await decryptAesGcm(enc1, TEST_VAULT_KEY)).toBe(plaintext);

    await expect(
      decryptAesGcm(enc1, 'ffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffff')
    ).rejects.toThrow();

    const parsed = JSON.parse(enc1) as { v: number; alg: string; iv: string; ct: string };
    parsed.ct = `${parsed.ct.slice(0, -2)}AA`;
    await expect(decryptAesGcm(JSON.stringify(parsed), TEST_VAULT_KEY)).rejects.toThrow();
  });
});

describe('TOTP & password generator helpers', () => {
  it('detects Base32 and otpauth TOTP secrets and computes RFC 6238 codes', async () => {
    // RFC 6238 SHA-1 test secret "12345678901234567890" -> Base32 GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ
    const rfcSecret = 'GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ';
    expect(parseTotpSecret(rfcSecret)).not.toBeNull();
    expect(parseTotpSecret('not-a-totp!')).toBeNull();

    const res = await generateTotp(rfcSecret, 59 * 1000);
    // For t=59s, RFC 6238 8-digit SHA-1 value is 94287082, so 6-digit is 287082
    expect(res?.code).toBe('287082');
    expect(res?.formattedCode).toBe('287 082');

    const uriRes = await generateTotp(
      `otpauth://totp/GitHub:khang?secret=${rfcSecret}&digits=6&period=30`,
      59 * 1000
    );
    expect(uriRes?.code).toBe('287082');
  });

  it('generates strong passwords matching requested length and character sets', () => {
    const pw = generateStrongPassword({
      length: 20,
      uppercase: true,
      lowercase: true,
      numbers: true,
      symbols: true,
    });
    expect(pw).toHaveLength(20);
    expect(/[A-Z]/.test(pw)).toBe(true);
    expect(/[a-z]/.test(pw)).toBe(true);
    expect(/[0-9]/.test(pw)).toBe(true);
    expect(/[^A-Za-z0-9]/.test(pw)).toBe(true);
  });
});

describe('Vault & Text Editor API routes', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('hides vault file from listFiles and blocks direct download/delete of vault file', async () => {
    const env = await makeEnv();

    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
      const url = String(input);
      if (url.includes('oauth2.googleapis.com/token')) {
        return new Response(JSON.stringify({ access_token: 'mock-tok', expires_in: 3600 }), {
          status: 200,
        });
      }
      if (url.includes(`/files/${ROOT_ID}?`)) {
        return new Response(
          JSON.stringify({
            id: ROOT_ID,
            name: 'Hub Root',
            mimeType: 'application/vnd.google-apps.folder',
            trashed: false,
          }),
          { status: 200 }
        );
      }
      if (url.includes('/files/vaultFileId123?')) {
        return new Response(
          JSON.stringify({
            id: 'vaultFileId123',
            name: VAULT_FILE_NAME,
            mimeType: 'application/json',
            parents: [ROOT_ID],
            trashed: false,
          }),
          { status: 200 }
        );
      }
      if (url.includes('/files?')) {
        return new Response(
          JSON.stringify({
            files: [
              {
                id: 'vaultFileId123',
                name: VAULT_FILE_NAME,
                mimeType: 'application/json',
                size: '256',
                modifiedTime: '2026-12-19T00:00:00Z',
                parents: [ROOT_ID],
              },
              {
                id: 'noteFile12345',
                name: 'notes.md',
                mimeType: 'text/markdown',
                size: '120',
                modifiedTime: '2026-12-19T00:00:00Z',
                parents: [ROOT_ID],
              },
            ],
          }),
          { status: 200 }
        );
      }
      return new Response('Not Found', { status: 404 });
    });

    const provider = new GoogleDriveProvider(env);
    const list = await provider.listFiles({});
    expect(list.files.map((f) => f.name)).toEqual(['notes.md']);

    await expect(provider.downloadFile('vaultFileId123', {})).rejects.toMatchObject({ status: 403 });
    await expect(provider.deleteFile('vaultFileId123')).rejects.toMatchObject({ status: 403 });
  });

  it('persists encrypted vault CRUD and supports reading/updating .md text content', async () => {
    const env = await makeEnv();
    const jwt = await signJwt('admin', env.JWT_SECRET, 3600);
    const cookieHeader = `hub_session=${jwt}`;

    let storedVaultCiphertext: string | null = null;
    let storedMdContent = '# Xin chào\n\nNội dung cũ';

    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
      const url = String(input);
      const method = init?.method ?? 'GET';

      if (url.includes('oauth2.googleapis.com/token')) {
        return new Response(JSON.stringify({ access_token: 'mock-tok', expires_in: 3600 }), {
          status: 200,
        });
      }

      // Vault file lookup
      if (url.includes('/files?') && url.includes(encodeURIComponent(VAULT_FILE_NAME))) {
        return new Response(
          JSON.stringify({
            files: storedVaultCiphertext ? [{ id: 'vaultFileId999', name: VAULT_FILE_NAME }] : [],
          }),
          { status: 200 }
        );
      }

      // Vault file create (multipart)
      if (url.includes('uploadType=multipart') && method === 'POST') {
        const bodyText = String(init?.body ?? '');
        const jsonPartMatch = bodyText.match(/\{"v":1,"alg":"AES-256-GCM"[\s\S]*?\}/);
        storedVaultCiphertext = jsonPartMatch ? jsonPartMatch[0] : '';
        return new Response(JSON.stringify({ id: 'vaultFileId999', name: VAULT_FILE_NAME }), {
          status: 200,
        });
      }

      // Vault file read
      if (url.includes('/files/vaultFileId999?alt=media')) {
        return new Response(storedVaultCiphertext ?? '', { status: 200 });
      }

      // Vault file update
      if (url.includes('/files/vaultFileId999?uploadType=media') && method === 'PATCH') {
        storedVaultCiphertext = String(init?.body ?? '');
        return new Response(JSON.stringify({ id: 'vaultFileId999' }), { status: 200 });
      }

      // Root folder metadata
      if (url.includes(`/files/${ROOT_ID}?`)) {
        return new Response(
          JSON.stringify({
            id: ROOT_ID,
            name: 'Hub Root',
            mimeType: 'application/vnd.google-apps.folder',
            trashed: false,
          }),
          { status: 200 }
        );
      }

      // Markdown file metadata
      if (url.includes('/files/mdFile123456?fields=')) {
        return new Response(
          JSON.stringify({
            id: 'mdFile123456',
            name: 'plan.md',
            mimeType: 'text/markdown',
            size: String(storedMdContent.length),
            modifiedTime: '2026-12-19T08:00:00Z',
            parents: [ROOT_ID],
            trashed: false,
          }),
          { status: 200 }
        );
      }

      // Markdown file read
      if (url.includes('/files/mdFile123456?alt=media')) {
        return new Response(storedMdContent, { status: 200 });
      }

      // Markdown file update
      if (url.includes('/files/mdFile123456?uploadType=media') && method === 'PATCH') {
        storedMdContent = String(init?.body ?? '');
        return new Response(
          JSON.stringify({
            id: 'mdFile123456',
            name: 'plan.md',
            mimeType: 'text/markdown',
            size: String(storedMdContent.length),
            modifiedTime: '2026-12-19T09:00:00Z',
            parents: [ROOT_ID],
          }),
          { status: 200 }
        );
      }

      return new Response('Not Found', { status: 404 });
    });

    // Unauthenticated vault call must return 401
    const unauth = await app.request('https://hub.example.com/api/vault', {}, env);
    expect(unauth.status).toBe(401);

    // Create vault entry
    const createRes = await app.request(
      'https://hub.example.com/api/vault',
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Cookie: cookieHeader },
        body: JSON.stringify({
          appOrUrl: 'https://github.com',
          accountName: 'GitHub Cá nhân',
          username: 'khang@example.com',
          password: 'MySuperPassword!99',
          secretKey: 'JBSWY3DPEHPK3PXP',
        }),
      },
      env
    );
    expect(createRes.status).toBe(201);
    const created = (await createRes.json()) as { id: string; username: string };
    expect(created.username).toBe('khang@example.com');
    expect(storedVaultCiphertext).not.toBeNull();
    expect(storedVaultCiphertext).not.toContain('MySuperPassword!99');

    // Read vault entries back
    const listRes = await app.request(
      'https://hub.example.com/api/vault',
      { headers: { Cookie: cookieHeader } },
      env
    );
    expect(listRes.status).toBe(200);
    const listed = (await listRes.json()) as { entries: Array<{ id: string; password: string }> };
    expect(listed.entries).toHaveLength(1);
    expect(listed.entries[0].password).toBe('MySuperPassword!99');

    // Delete vault entry
    const delRes = await app.request(
      `https://hub.example.com/api/vault/${created.id}`,
      { method: 'DELETE', headers: { Cookie: cookieHeader } },
      env
    );
    expect(delRes.status).toBe(200);

    // Read & update .md content
    const getTextRes = await app.request(
      'https://hub.example.com/api/files/mdFile123456/content',
      { headers: { Cookie: cookieHeader } },
      env
    );
    expect(getTextRes.status).toBe(200);
    expect((await getTextRes.json()) as { content: string }).toMatchObject({
      content: '# Xin chào\n\nNội dung cũ',
    });

    const putTextRes = await app.request(
      'https://hub.example.com/api/files/mdFile123456/content',
      {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json', Cookie: cookieHeader },
        body: JSON.stringify({ content: '# Xin chào\n\nNội dung mới đã lưu!' }),
      },
      env
    );
    expect(putTextRes.status).toBe(200);
    expect(storedMdContent).toBe('# Xin chào\n\nNội dung mới đã lưu!');
  });
});
