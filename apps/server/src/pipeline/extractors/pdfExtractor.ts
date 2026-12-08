import { extractText } from 'unpdf';
import { AppError } from '../../lib/errors.js';
import type { ExtractedDoc, ExtractedSection, Extractor } from './types.js';

/**
 * Extracts per-page text from searchable PDF documents using unpdf.
 */
export class PdfExtractor implements Extractor {
  supports(mime: string): boolean {
    return mime === 'application/pdf';
  }

  async extract(buf: Buffer): Promise<ExtractedDoc> {
    let pages: string[];
    try {
      const result = await extractText(new Uint8Array(buf), { mergePages: false });
      pages = Array.isArray(result.text) ? result.text : [String(result.text)];
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      const name = err instanceof Error ? err.name : '';
      if (/password|encrypted/i.test(name) || /password|encrypted/i.test(message)) {
        throw new AppError(
          'PASSWORD_PROTECTED',
          'PDF is password-protected or encrypted and cannot be read',
          422,
        );
      }
      throw new AppError(
        'CORRUPT_OR_UNREADABLE',
        'PDF file is corrupt or unreadable',
        422,
      );
    }

    const sections: ExtractedSection[] = [];
    for (let i = 0; i < pages.length; i += 1) {
      const text = (pages[i] ?? '').replace(/\r\n/g, '\n').trim();
      if (text.length > 0) {
        sections.push({
          page: i + 1,
          rowRef: null,
          text,
        });
      }
    }

    const fullText = sections.map((s) => s.text).join('\n\n');
    if (fullText.trim().length === 0) {
      throw new AppError(
        'EMPTY_DOCUMENT',
        'PDF contains no extractable text (empty or scanned without OCR)',
        422,
      );
    }

    return {
      sections,
      fullText,
      charCount: fullText.length,
    };
  }
}
