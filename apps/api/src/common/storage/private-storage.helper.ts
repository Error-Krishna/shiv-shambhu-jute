import { BadRequestException, NotFoundException } from '@nestjs/common';
import { createHash, randomUUID } from 'node:crypto';
import { promises as fs } from 'node:fs';
import * as path from 'node:path';

export interface UploadedBinaryFile {
  originalname: string;
  mimetype: string;
  size: number;
  buffer: Buffer;
}

const MAX_UPLOAD_BYTES = 5 * 1024 * 1024; // 5 MiB

export function resolvePrivateStorageRoot(): string {
  const configured = process.env.PRIVATE_STORAGE_DIR?.trim();
  if (configured) {
    return path.resolve(configured);
  }
  return path.resolve(process.cwd(), 'storage/private');
}

function assertSafeStorageKey(storageKey: string): string {
  const normalized = storageKey.replaceAll('\\', '/').replace(/^\/+/, '');
  if (!normalized || normalized.includes('..') || path.isAbsolute(storageKey)) {
    throw new BadRequestException({
      code: 'INVALID_STORAGE_KEY',
      message: 'Invalid attachment storage key',
    });
  }
  const root = resolvePrivateStorageRoot();
  const target = path.resolve(root, normalized);
  if (!target.startsWith(`${root}${path.sep}`)) {
    throw new BadRequestException({
      code: 'INVALID_STORAGE_KEY',
      message: 'Storage key escapes private storage root',
    });
  }
  return target;
}

export function detectAllowedReceiptMime(
  buffer: Buffer,
  declaredMime: string,
): {
  mimeType: 'application/pdf' | 'image/png' | 'image/jpeg';
  ext: 'pdf' | 'png' | 'jpg';
} {
  if (buffer.length >= 5 && buffer.subarray(0, 5).toString('ascii') === '%PDF-') {
    if (
      declaredMime &&
      declaredMime !== 'application/pdf' &&
      declaredMime !== 'application/octet-stream'
    ) {
      throw new BadRequestException({
        code: 'INVALID_ATTACHMENT_TYPE',
        message: 'Declared MIME type does not match PDF file header',
      });
    }
    return { mimeType: 'application/pdf', ext: 'pdf' };
  }

  if (
    buffer.length >= 8 &&
    buffer[0] === 0x89 &&
    buffer[1] === 0x50 &&
    buffer[2] === 0x4e &&
    buffer[3] === 0x47 &&
    buffer[4] === 0x0d &&
    buffer[5] === 0x0a &&
    buffer[6] === 0x1a &&
    buffer[7] === 0x0a
  ) {
    if (
      declaredMime &&
      declaredMime !== 'image/png' &&
      declaredMime !== 'application/octet-stream'
    ) {
      throw new BadRequestException({
        code: 'INVALID_ATTACHMENT_TYPE',
        message: 'Declared MIME type does not match PNG file header',
      });
    }
    return { mimeType: 'image/png', ext: 'png' };
  }

  if (buffer.length >= 3 && buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) {
    if (
      declaredMime &&
      declaredMime !== 'image/jpeg' &&
      declaredMime !== 'image/jpg' &&
      declaredMime !== 'application/octet-stream'
    ) {
      throw new BadRequestException({
        code: 'INVALID_ATTACHMENT_TYPE',
        message: 'Declared MIME type does not match JPEG file header',
      });
    }
    return { mimeType: 'image/jpeg', ext: 'jpg' };
  }

  throw new BadRequestException({
    code: 'UNSUPPORTED_ATTACHMENT_TYPE',
    message: 'Only PDF, PNG, and JPEG receipt attachments are permitted',
  });
}

export function sanitizeDisplayFilename(raw: string): string {
  const base = path.basename(raw || 'attachment').replace(/[^\w.\-() ]+/g, '_');
  return base.slice(0, 180) || 'attachment';
}

export function computeSha256(buffer: Buffer): string {
  return createHash('sha256').update(buffer).digest('hex');
}

export async function savePrivateReceipt(file: UploadedBinaryFile): Promise<{
  storageKey: string;
  originalName: string;
  mimeType: string;
}> {
  if (!file || !file.buffer || file.buffer.length === 0) {
    throw new BadRequestException({
      code: 'EMPTY_UPLOAD',
      message: 'Uploaded attachment file is empty',
    });
  }
  if (file.size > MAX_UPLOAD_BYTES || file.buffer.length > MAX_UPLOAD_BYTES) {
    throw new BadRequestException({
      code: 'FILE_TOO_LARGE',
      message: 'Attachment must not exceed 5 MB',
    });
  }

  const detected = detectAllowedReceiptMime(file.buffer, file.mimetype);
  const storageKey = `expenses/${randomUUID()}.${detected.ext}`;
  const fullPath = assertSafeStorageKey(storageKey);

  await fs.mkdir(path.dirname(fullPath), { recursive: true });
  await fs.writeFile(fullPath, file.buffer);

  return {
    storageKey,
    originalName: sanitizeDisplayFilename(file.originalname),
    mimeType: detected.mimeType,
  };
}

export async function savePrivateStatementFile(
  buffer: Buffer,
  ext: string,
): Promise<{ storageKey: string; sha256: string }> {
  if (buffer.length === 0) {
    throw new BadRequestException({
      code: 'EMPTY_UPLOAD',
      message: 'Uploaded statement file is empty',
    });
  }
  if (buffer.length > MAX_UPLOAD_BYTES) {
    throw new BadRequestException({
      code: 'FILE_TOO_LARGE',
      message: 'Bank statement file must not exceed 5 MB',
    });
  }
  const safeExt = ext.replace(/[^a-z0-9]/gi, '').toLowerCase() || 'bin';
  const storageKey = `bank-statements/${randomUUID()}.${safeExt}`;
  const fullPath = assertSafeStorageKey(storageKey);

  await fs.mkdir(path.dirname(fullPath), { recursive: true });
  await fs.writeFile(fullPath, buffer);

  return {
    storageKey,
    sha256: computeSha256(buffer),
  };
}

export async function readPrivateFile(storageKey: string): Promise<Buffer> {
  const fullPath = assertSafeStorageKey(storageKey);
  try {
    return await fs.readFile(fullPath);
  } catch {
    throw new NotFoundException({
      code: 'ATTACHMENT_FILE_MISSING',
      message: 'Stored attachment file could not be found',
    });
  }
}

export async function deletePrivateFileIfExists(
  storageKey: string | null | undefined,
): Promise<void> {
  if (!storageKey) return;
  try {
    const fullPath = assertSafeStorageKey(storageKey);
    await fs.unlink(fullPath);
  } catch {
    // Ignore missing/invalid prior file cleanup failure
  }
}
