import { AppError } from '../../lib/errors.js';
import type { ExtractedDoc, Extractor } from './types.js';

/**
 * Extracts normalized UTF-8 text from plain text and markdown files.
 */
export class TextExtractor implements Extractor {
  supports(mime: string): boolean {
    return mime === 'text/plain' || mime === 'text/markdown';
  }

  async extract(buf: Buffer): Promise<ExtractedDoc> {
    const text = buf.toString('utf-8').replace(/^\uFEFF/, '').replace(/\r\n/g, '\n').trim();
    if (text.length === 0) {
      throw new AppError('EMPTY_DOCUMENT', 'Text document contains no readable content', 422);
    }
    return {
      sections: [{ page: null, rowRef: null, text }],
      fullText: text,
      charCount: text.length,
    };
  }
}
