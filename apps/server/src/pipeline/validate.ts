import path from 'node:path';
import { fileTypeFromBuffer } from 'file-type';
import { AppError } from '../lib/errors.js';

export type SupportedMime = 'application/pdf' | 'text/plain' | 'text/csv';

export interface ValidatedFile {
  sanitizedName: string;
  extension: string;
  mime: SupportedMime;
  sizeBytes: number;
}

const ALLOWED_TEXT_EXTENSIONS = new Set(['.txt', '.csv']);
const IMAGE_EXTENSIONS = new Set(['.png', '.jpg', '.jpeg', '.webp', '.tif', '.tiff', '.bmp', '.gif']);

/**
 * Sanitises a user-supplied filename for safe display and prevents path traversal.
 */
export function sanitizeFilename(rawName: string): string {
  const normalized = rawName.replace(/\\/g, '/');
  const base = path.posix.basename(normalized);
  const withoutControl = Array.from(base)
    .filter((ch) => {
      const code = ch.charCodeAt(0);
      return code >= 0x20 && code !== 0x7f;
    })
    .join('');
  const cleaned = withoutControl.replace(/[<>:"/\\|?*]/g, '_').trim();
  if (!cleaned || cleaned === '.' || cleaned === '..') {
    return 'document';
  }
  return cleaned.slice(0, 180);
}

/**
 * Checks whether a buffer looks like valid UTF-8 text without binary control bytes.
 */
function isPlausibleTextBuffer(buf: Buffer): boolean {
  if (buf.includes(0x00)) {
    return false;
  }
  const sample = buf.subarray(0, Math.min(buf.byteLength, 8192));
  let suspicious = 0;
  for (const byte of sample) {
    if (byte < 0x20 && byte !== 0x09 && byte !== 0x0a && byte !== 0x0d) {
      suspicious += 1;
    }
  }
  if (sample.byteLength > 0 && suspicious / sample.byteLength > 0.05) {
    return false;
  }
  try {
    const decoder = new TextDecoder('utf-8', { fatal: true });
    decoder.decode(buf);
    return true;
  } catch {
    return false;
  }
}

/**
 * Validates size, extension allow-list, and magic-byte signature for an uploaded buffer.
 */
export async function validateUploadedFile(
  originalName: string,
  buffer: Buffer,
  maxFileBytes: number,
): Promise<ValidatedFile> {
  const sanitizedName = sanitizeFilename(originalName);
  const ext = path.extname(sanitizedName).toLowerCase();

  if (buffer.byteLength > maxFileBytes) {
    throw new AppError(
      'FILE_TOO_LARGE',
      `File exceeds maximum size limit of ${Math.round(maxFileBytes / (1024 * 1024))} MB`,
      413,
    );
  }

  if (buffer.byteLength === 0) {
    throw new AppError('EMPTY_DOCUMENT', 'Uploaded file is empty (0 bytes)', 422);
  }

  let sniffed;
  try {
    sniffed = await fileTypeFromBuffer(buffer);
  } catch {
    sniffed = undefined;
  }

  if (IMAGE_EXTENSIONS.has(ext) || (sniffed && sniffed.mime.startsWith('image/'))) {
    throw new AppError(
      'OCR_NOT_ENABLED',
      'OCR is not enabled for image or scanned files. Please upload searchable PDF, TXT, or CSV.',
      422,
    );
  }

  if (ext === '.pdf') {
    if (!sniffed || sniffed.mime !== 'application/pdf') {
      throw new AppError(
        'UNSUPPORTED_TYPE',
        'File has .pdf extension but failed PDF magic-byte verification',
        415,
      );
    }
    return {
      sanitizedName,
      extension: ext,
      mime: 'application/pdf',
      sizeBytes: buffer.byteLength,
    };
  }

  if (ALLOWED_TEXT_EXTENSIONS.has(ext)) {
    if (sniffed) {
      throw new AppError(
        'UNSUPPORTED_TYPE',
        `File extension ${ext} does not match detected binary type (${sniffed.mime})`,
        415,
      );
    }
    if (!isPlausibleTextBuffer(buffer)) {
      throw new AppError(
        'UNSUPPORTED_TYPE',
        `File extension ${ext} contains binary or non-UTF-8 data`,
        415,
      );
    }
    return {
      sanitizedName,
      extension: ext,
      mime: ext === '.csv' ? 'text/csv' : 'text/plain',
      sizeBytes: buffer.byteLength,
    };
  }

  throw new AppError(
    'UNSUPPORTED_TYPE',
    `Unsupported file extension "${ext || '(none)'}". Allowed types: .pdf, .txt, .csv`,
    415,
  );
}
