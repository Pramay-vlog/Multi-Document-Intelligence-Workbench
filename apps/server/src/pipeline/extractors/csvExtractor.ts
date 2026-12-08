import { parse as parseCsv } from 'csv-parse/sync';
import { AppError } from '../../lib/errors.js';
import type { ExtractedDoc, ExtractedSection, Extractor } from './types.js';

/**
 * Extracts CSV rows as structured "col: value" lines while preserving 1-based row numbers.
 */
export class CsvExtractor implements Extractor {
  supports(mime: string): boolean {
    return mime === 'text/csv';
  }

  async extract(buf: Buffer): Promise<ExtractedDoc> {
    let records: Array<Record<string, string>>;
    try {
      const raw = buf.toString('utf-8').replace(/^\uFEFF/, '');
      records = parseCsv(raw, {
        columns: true,
        skip_empty_lines: true,
        trim: true,
        relax_column_count: true,
      }) as Array<Record<string, string>>;
    } catch {
      throw new AppError('CORRUPT_OR_UNREADABLE', 'CSV file could not be parsed', 422);
    }

    if (records.length === 0) {
      throw new AppError('EMPTY_DOCUMENT', 'CSV document has no data rows', 422);
    }

    const sections: ExtractedSection[] = records.map((row, index) => {
      const rowNum = index + 1;
      const formatted = Object.entries(row)
        .map(([col, val]) => `${col}: ${val}`)
        .join(' | ');
      return {
        page: null,
        rowRef: rowNum,
        text: `Row ${rowNum}: ${formatted}`,
      };
    });

    const fullText = sections.map((s) => s.text).join('\n');
    return {
      sections,
      fullText,
      charCount: fullText.length,
    };
  }
}
