import { createApp } from './app.js';
import { loadConfig } from './config.js';
import { openDatabase } from './db/connection.js';
import { runMigrations } from './db/migrate.js';
import { logger } from './lib/logger.js';

const config = loadConfig();
const db = openDatabase(config.databasePath);
runMigrations(db);

const app = createApp({ config, db });

const server = app.listen(config.port, () => {
  logger.info(
    { port: config.port, provider: config.llmProvider },
    'Multi-Document Intelligence Workbench server listening',
  );
});

function shutdown(): void {
  server.close(() => {
    db.close();
    process.exit(0);
  });
}

process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);
