import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { MONOREPO_ROOT } from '../config.js';
import { AppError } from '../lib/errors.js';
import { sanitizeFilename, validateUploadedFile } from './validate.js';

describe('validateUploadedFile', () => {
  const maxBytes = 1024 * 1024; // 1 MB for test

  it('rejects .pdf files with wrong magic bytes', async () => {
    const fakePdf = Buffer.from('This is plain text disguised as a PDF', 'utf-8');
    await expect(validateUploadedFile('fake.pdf', fakePdf, maxBytes)).rejects.toMatchObject({
      code: 'UNSUPPORTED_TYPE',
    });
  });

  it('rejects oversized files with FILE_TOO_LARGE', async () => {
    const tooLarge = Buffer.alloc(maxBytes + 10, 'a');
    await expect(validateUploadedFile('big.txt', tooLarge, maxBytes)).rejects.toMatchObject({
      code: 'FILE_TOO_LARGE',
    });
  });

  it('rejects renamed .exe binary disguised as .txt with UNSUPPORTED_TYPE', async () => {
    const sampleExePath = path.resolve(MONOREPO_ROOT, 'samples', 'unsupported_sample.exe.txt');
    const buffer = fs.readFileSync(sampleExePath);
    await expect(
      validateUploadedFile('unsupported_sample.exe.txt', buffer, maxBytes),
    ).rejects.toMatchObject({
      code: 'UNSUPPORTED_TYPE',
    });
  });

  it('rejects image files with OCR_NOT_ENABLED', async () => {
    const pngHeader = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00]);
    try {
      await validateUploadedFile('scan.png', pngHeader, maxBytes);
      expect.unreachable('Should have rejected image upload');
    } catch (err) {
      expect(err).toBeInstanceOf(AppError);
      expect((err as AppError).code).toBe('OCR_NOT_ENABLED');
    }
  });

  it('sanitises path traversal filenames', () => {
    expect(sanitizeFilename('../../etc/passwd.txt')).toBe('passwd.txt');
    expect(sanitizeFilename('C:\\temp\\..\\secret<doc>.pdf')).toBe('secret_doc_.pdf');
  });
});
