import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadConfig } from '../config.js';
import { logger } from '../lib/logger.js';
import { DocumentService } from '../services/documentService.js';
import { openDatabase } from './connection.js';
import { generateSamples } from './generateSamples.js';
import { runMigrations } from './migrate.js';
import { WorkbenchRepository } from './repositories.js';

const __filename = fileURLToPath(import.meta.url);

const VALID_SAMPLE_FILENAMES = [
  'loan_application_form.pdf',
  'audited_financials_summary.txt',
  'bank_statement_summary.csv',
  'business_licence.pdf',
];

/**
 * Seeds the SQLite database with the valid synthetic sample documents via DocumentService.
 */
export async function seedDatabase(): Promise<void> {
  const config = loadConfig();
  await generateSamples(config.samplesDir);

  const db = openDatabase(config.databasePath);
  try {
    runMigrations(db);
    const repo = new WorkbenchRepository(db);
    const existingNames = new Set(repo.listDocuments().map((doc) => doc.originalName));
    const docService = new DocumentService(repo, config);

    const filesToSeed = VALID_SAMPLE_FILENAMES.filter((name) => !existingNames.has(name)).map(
      (name) => ({
        originalName: name,
        buffer: fs.readFileSync(path.join(config.samplesDir, name)),
      }),
    );

    if (filesToSeed.length === 0) {
      logger.info('Database already seeded with sample documents');
      return;
    }

    const batch = await docService.ingestBatch(filesToSeed);
    logger.info(
      { seededCount: batch.acceptedCount, rejectedCount: batch.rejectedCount },
      'Database seed complete',
    );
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
