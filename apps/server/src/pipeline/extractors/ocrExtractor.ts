import { AppError } from '../../lib/errors.js';
import type { ExtractedDoc, Extractor } from './types.js';

/**
 * Stub extractor for scanned/image documents; OCR is intentionally not enabled.
 */
export class OcrExtractorStub implements Extractor {
  supports(mime: string): boolean {
    return mime.startsWith('image/');
  }

  async extract(_buf: Buffer): Promise<ExtractedDoc> {
    throw new AppError(
      'OCR_NOT_ENABLED',
      'OCR is not enabled for image or scanned documents',
      422,
    );
  }
}
