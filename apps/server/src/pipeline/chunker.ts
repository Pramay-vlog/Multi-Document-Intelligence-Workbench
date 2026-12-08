import type { ChunkRecord } from '@workbench/shared';
import type { ExtractedSection } from './extractors/types.js';

export interface ChunkerOptions {
  chunkSize?: number;
  overlap?: number;
}

const DEFAULT_CHUNK_SIZE = 2500;
const DEFAULT_OVERLAP = 200;

function formatChunkId(
  documentId: string,
  page: number | null,
  rowRef: number | null,
  idx: number,
): string {
  if (rowRef !== null) {
    return `${documentId}#r${rowRef}#c${idx}`;
  }
  return `${documentId}#p${page ?? 1}#c${idx}`;
}

/**
 * Splits extracted document sections into overlapping chunks (~2,500 chars, 200 char overlap)
 * while preserving page numbers, CSV row numbers, and character offsets.
 */
export function chunkDocument(
  documentId: string,
  sections: ExtractedSection[],
  options: ChunkerOptions = {},
): ChunkRecord[] {
  const chunkSize = options.chunkSize ?? DEFAULT_CHUNK_SIZE;
  const overlap = Math.min(options.overlap ?? DEFAULT_OVERLAP, Math.floor(chunkSize / 2));

  const chunks: ChunkRecord[] = [];
  let globalOffset = 0;
  let chunkIdx = 0;

  // Group consecutive row-based sections (CSV) into ~chunkSize blocks to keep tabular context intact.
  const isTabular = sections.length > 0 && sections.every((s) => s.rowRef !== null);

  if (isTabular) {
    let bufferLines: string[] = [];
    let bufferStartOffset = 0;
    let bufferFirstRow: number | null = null;
    let bufferLen = 0;

    const flushBuffer = (): void => {
      if (bufferLines.length === 0) return;
      const joined = bufferLines.join('\n');
      chunks.push({
        id: formatChunkId(documentId, null, bufferFirstRow, chunkIdx),
        documentId,
        idx: chunkIdx,
        page: null,
        rowRef: bufferFirstRow,
        text: joined,
        charStart: bufferStartOffset,
        charEnd: bufferStartOffset + joined.length,
      });
      chunkIdx += 1;
    };

    for (const section of sections) {
      const line = section.text;
      if (line.length > chunkSize) {
        flushBuffer();
        bufferLines = [];
        bufferLen = 0;
        bufferFirstRow = null;

        let pos = 0;
        while (pos < line.length) {
          const end = Math.min(pos + chunkSize, line.length);
          const slice = line.slice(pos, end);
          chunks.push({
            id: formatChunkId(documentId, null, section.rowRef, chunkIdx),
            documentId,
            idx: chunkIdx,
            page: null,
            rowRef: section.rowRef,
            text: slice,
            charStart: globalOffset + pos,
            charEnd: globalOffset + end,
          });
          chunkIdx += 1;
          if (end >= line.length) break;
          pos = Math.max(pos + 1, end - overlap);
        }
        globalOffset += line.length + 1;
        continue;
      }

      const addedLen = bufferLines.length === 0 ? line.length : line.length + 1;
      if (bufferLines.length > 0 && bufferLen + addedLen > chunkSize) {
        flushBuffer();
        const prevLine = bufferLines[bufferLines.length - 1];
        const carry = prevLine && prevLine.length <= overlap ? [prevLine] : [];
        bufferLines = carry;
        bufferFirstRow = section.rowRef;
        bufferStartOffset = globalOffset - (carry[0] ? carry[0].length + 1 : 0);
        bufferLen = carry[0] ? carry[0].length : 0;
      }

      if (bufferLines.length === 0) {
        bufferFirstRow = section.rowRef;
        bufferStartOffset = globalOffset;
      }
      bufferLines.push(line);
      bufferLen = bufferLines.join('\n').length;
      globalOffset += line.length + 1;
    }

    flushBuffer();
    return chunks;
  }

  for (const section of sections) {
    const text = section.text;
    if (text.length === 0) {
      continue;
    }

    let pos = 0;
    while (pos < text.length) {
      const end = Math.min(pos + chunkSize, text.length);
      const slice = text.slice(pos, end);
      chunks.push({
        id: formatChunkId(documentId, section.page, section.rowRef, chunkIdx),
        documentId,
        idx: chunkIdx,
        page: section.page,
        rowRef: section.rowRef,
        text: slice,
        charStart: globalOffset + pos,
        charEnd: globalOffset + end,
      });
      chunkIdx += 1;
      if (end >= text.length) break;
      pos = Math.max(pos + 1, end - overlap);
    }
    globalOffset += text.length + 2;
  }

  return chunks;
}
