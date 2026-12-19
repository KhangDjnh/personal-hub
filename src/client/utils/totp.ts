const BASE32_ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';

export interface ParsedTotp {
  secretBytes: Uint8Array;
  digits: number;
  period: number;
}

export interface TotpResult {
  code: string;
  formattedCode: string;
  remainingSeconds: number;
  period: number;
}

function decodeBase32(input: string): Uint8Array | null {
  const cleaned = input.replace(/[\s-]/g, '').replace(/=+$/g, '').toUpperCase();
  if (cleaned.length < 16 || !/^[A-Z2-7]+$/.test(cleaned)) {
    return null;
  }

  let bits = 0;
  let value = 0;
  const output: number[] = [];

  for (const ch of cleaned) {
    const idx = BASE32_ALPHABET.indexOf(ch);
    if (idx === -1) return null;
    value = (value << 5) | idx;
    bits += 5;
    if (bits >= 8) {
      output.push((value >>> (bits - 8)) & 0xff);
      bits -= 8;
    }
  }

  return output.length >= 10 ? new Uint8Array(output) : null;
}

export function parseTotpSecret(raw: string): ParsedTotp | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;

  if (/^otpauth:\/\/totp\//i.test(trimmed)) {
    try {
      const url = new URL(trimmed);
      const secret = url.searchParams.get('secret') ?? '';
      const bytes = decodeBase32(secret);
      if (!bytes) return null;
      const digits = Number.parseInt(url.searchParams.get('digits') ?? '6', 10);
      const period = Number.parseInt(url.searchParams.get('period') ?? '30', 10);
      return {
        secretBytes: bytes,
        digits: digits === 8 ? 8 : 6,
        period: Number.isFinite(period) && period >= 10 && period <= 120 ? period : 30,
      };
    } catch {
      return null;
    }
  }

  const bytes = decodeBase32(trimmed);
  if (!bytes) return null;
  return { secretBytes: bytes, digits: 6, period: 30 };
}

export async function generateTotp(raw: string, nowMs = Date.now()): Promise<TotpResult | null> {
  const parsed = parseTotpSecret(raw);
  if (!parsed) return null;

  const epochSec = Math.floor(nowMs / 1000);
  const counter = Math.floor(epochSec / parsed.period);
  const remainingSeconds = parsed.period - (epochSec % parsed.period);

  const counterBuf = new ArrayBuffer(8);
  const view = new DataView(counterBuf);
  view.setUint32(0, Math.floor(counter / 0x100000000), false);
  view.setUint32(4, counter >>> 0, false);

  const key = await crypto.subtle.importKey(
    'raw',
    parsed.secretBytes.buffer as ArrayBuffer,
    { name: 'HMAC', hash: 'SHA-1' },
    false,
    ['sign']
  );

  const hmac = new Uint8Array(await crypto.subtle.sign('HMAC', key, counterBuf));
  const offset = hmac[hmac.length - 1] & 0x0f;
  const binary =
    ((hmac[offset] & 0x7f) << 24) |
    ((hmac[offset + 1] & 0xff) << 16) |
    ((hmac[offset + 2] & 0xff) << 8) |
    (hmac[offset + 3] & 0xff);

  const otp = String(binary % 10 ** parsed.digits).padStart(parsed.digits, '0');
  const mid = Math.floor(otp.length / 2);
  return {
    code: otp,
    formattedCode: `${otp.slice(0, mid)} ${otp.slice(mid)}`,
    remainingSeconds,
    period: parsed.period,
  };
}

export interface PasswordGenOptions {
  length: number;
  uppercase: boolean;
  lowercase: boolean;
  numbers: boolean;
  symbols: boolean;
}

function randomInt(maxExclusive: number): number {
  const limit = Math.floor(0x100000000 / maxExclusive) * maxExclusive;
  const buf = new Uint32Array(1);
  let val = 0;
  do {
    crypto.getRandomValues(buf);
    val = buf[0];
  } while (val >= limit);
  return val % maxExclusive;
}

export function generateStrongPassword(options: PasswordGenOptions): string {
  const pools: string[] = [];
  if (options.uppercase) pools.push('ABCDEFGHJKLMNPQRSTUVWXYZ');
  if (options.lowercase) pools.push('abcdefghijkmnopqrstuvwxyz');
  if (options.numbers) pools.push('23456789');
  if (options.symbols) pools.push('!@#$%^&*()-_=+[]{}');

  if (pools.length === 0) {
    pools.push('abcdefghijkmnopqrstuvwxyz', '23456789');
  }

  const length = Math.max(8, Math.min(64, Math.floor(options.length)));
  const combined = pools.join('');
  const chars: string[] = [];

  for (const pool of pools) {
    if (chars.length < length) {
      chars.push(pool[randomInt(pool.length)]);
    }
  }
  while (chars.length < length) {
    chars.push(combined[randomInt(combined.length)]);
  }

  // Fisher-Yates shuffle
  for (let i = chars.length - 1; i > 0; i -= 1) {
    const j = randomInt(i + 1);
    const tmp = chars[i];
    chars[i] = chars[j];
    chars[j] = tmp;
  }

  return chars.join('');
}
