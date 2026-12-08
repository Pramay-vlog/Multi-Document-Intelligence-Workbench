import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadConfig } from '../config.js';
import { logger } from '../lib/logger.js';
import { openDatabase, type SqliteDb } from './connection.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

/**
 * Applies the SQL schema to the target SQLite database instance.
 */
export function runMigrations(db: SqliteDb): void {
  const schemaPath = path.resolve(__dirname, 'schema.sql');
  const schemaSql = fs.readFileSync(schemaPath, 'utf-8');
  db.exec(schemaSql);
}

const isCli =
  process.argv[1] !== undefined && path.resolve(process.argv[1]) === path.resolve(__filename);

if (isCli) {
  const config = loadConfig();
  const db = openDatabase(config.databasePath);
  try {
    runMigrations(db);
    logger.info({ databasePath: config.databasePath }, 'Database migration complete');
  } finally {
    db.close();
  }
}
