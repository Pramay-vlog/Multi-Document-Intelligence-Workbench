import { AppError } from '../../lib/errors.js';
import { CsvExtractor } from './csvExtractor.js';
import { OcrExtractorStub } from './ocrExtractor.js';
import { PdfExtractor } from './pdfExtractor.js';
import { TextExtractor } from './textExtractor.js';
import type { ExtractedDoc, Extractor } from './types.js';

export type { ExtractedDoc, ExtractedSection, Extractor } from './types.js';

const EXTRACTORS: Extractor[] = [
  new PdfExtractor(),
  new CsvExtractor(),
  new TextExtractor(),
  new OcrExtractorStub(),
];

/**
 * Selects the appropriate format extractor for a validated MIME type.
 */
export function getExtractor(mime: string): Extractor {
  const extractor = EXTRACTORS.find((candidate) => candidate.supports(mime));
  if (!extractor) {
    throw new AppError('UNSUPPORTED_TYPE', `No extractor available for MIME type ${mime}`, 415);
  }
  return extractor;
}

/**
 * Extracts structured sections and normalized text for a validated file buffer.
 */
export async function extractDocumentContent(mime: string, buf: Buffer): Promise<ExtractedDoc> {
  const extractor = getExtractor(mime);
  return extractor.extract(buf);
}
