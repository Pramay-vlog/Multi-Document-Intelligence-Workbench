import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { parse as parseCsv } from 'csv-parse/sync';
import { extractText } from 'unpdf';
import { generateSamples } from './generateSamples.js';
import { loadConfig } from '../config.js';
import { logger } from '../lib/logger.js';
import { openDatabase } from './connection.js';
import { runMigrations } from './migrate.js';
import { WorkbenchRepository } from './repositories.js';

const __filename = fileURLToPath(import.meta.url);

interface SeedFileSpec {
  filename: string;
  mime: string;
}

const VALID_SAMPLE_FILES: SeedFileSpec[] = [
  { filename: 'loan_application_form.pdf', mime: 'application/pdf' },
  { filename: 'audited_financials_summary.txt', mime: 'text/plain' },
  { filename: 'bank_statement_summary.csv', mime: 'text/csv' },
  { filename: 'business_licence.pdf', mime: 'application/pdf' },
];

async function extractSeedText(
  filePath: string,
  mime: string,
): Promise<Array<{ page: number | null; rowRef: number | null; text: string }>> {
  const buf = fs.readFileSync(filePath);
  if (mime === 'application/pdf') {
    const result = await extractText(new Uint8Array(buf), { mergePages: false });
    const pages = Array.isArray(result.text) ? result.text : [String(result.text)];
    return pages.map((pageText, index) => ({
      page: index + 1,
      rowRef: null,
      text: pageText.trim(),
    }));
  }
  if (mime === 'text/csv') {
    const records = parseCsv(buf.toString('utf-8'), {
      columns: true,
      skip_empty_lines: true,
      trim: true,
    }) as Array<Record<string, string>>;
    const lines = records.map((row, index) => {
      const pairs = Object.entries(row)
        .map(([col, val]) => `${col}: ${val}`)
        .join(' | ');
      return `Row ${index + 1}: ${pairs}`;
    });
    return [{ page: null, rowRef: 1, text: lines.join('\n') }];
  }
  return [{ page: null, rowRef: null, text: buf.toString('utf-8').trim() }];
}

/**
 * Seeds the SQLite database with the valid synthetic sample documents.
 */
export async function seedDatabase(): Promise<void> {
  const config = loadConfig();
  await generateSamples(config.samplesDir);
  fs.mkdirSync(config.uploadDir, { recursive: true });

  const db = openDatabase(config.databasePath);
  try {
    runMigrations(db);
    const repo = new WorkbenchRepository(db);
    const existing = repo.listDocuments();
    const existingNames = new Set(existing.map((doc) => doc.originalName));

    let seededCount = 0;
    for (let i = 0; i < VALID_SAMPLE_FILES.length; i += 1) {
      const spec = VALID_SAMPLE_FILES[i];
      if (!spec || existingNames.has(spec.filename)) {
        continue;
      }

      const sourcePath = path.join(config.samplesDir, spec.filename);
      const buffer = fs.readFileSync(sourcePath);
      const sha256 = crypto.createHash('sha256').update(buffer).digest('hex');
      const id = `doc-${crypto.randomUUID()}`;
      const ext = path.extname(spec.filename);
      const storedName = `${crypto.randomUUID()}${ext}`;
      fs.copyFileSync(sourcePath, path.join(config.uploadDir, storedName));

      const sections = await extractSeedText(sourcePath, spec.mime);
      const totalChars = sections.reduce((sum, sec) => sum + sec.text.length, 0);

      repo.insertDocument({
        id,
        originalName: spec.filename,
        storedName,
        mime: spec.mime,
        sizeBytes: buffer.byteLength,
        sha256,
        status: 'parsed',
        errorCode: null,
        errorMessage: null,
        charCount: totalChars,
        createdAt: new Date(Date.now() + i).toISOString(),
      });

      const docTag = id.slice(0, 8);
      const chunks = sections.map((sec, idx) => ({
        id: `${docTag}#p${sec.page ?? 1}#c${idx}`,
        documentId: id,
        idx,
        page: sec.page,
        rowRef: sec.rowRef,
        text: sec.text,
        charStart: 0,
        charEnd: sec.text.length,
      }));
      repo.insertChunks(chunks);
      seededCount += 1;
    }

    logger.info({ seededCount }, 'Database seed complete');
  } finally {
    db.close();
  }
}

const isCli =
  process.argv[1] !== undefined && path.resolve(process.argv[1]) === path.resolve(__filename);

if (isCli) {
  seedDatabase().catch((err) => {
    logger.error({ err }, 'Database seed failed');
    process.exitCode = 1;
  });
}
