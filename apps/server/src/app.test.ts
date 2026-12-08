import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {
  AnalysisResultSchema,
  ApiErrorSchema,
  UploadBatchResponseSchema,
} from '@workbench/shared';
import request from 'supertest';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { createApp } from './app.js';
import { type AppConfig, MONOREPO_ROOT } from './config.js';
import { openDatabase, type SqliteDb } from './db/connection.js';
import { runMigrations } from './db/migrate.js';

describe('API integration (supertest)', () => {
  let tmpDir: string;
  let db: SqliteDb;
  let config: AppConfig;

  beforeEach(() => {
    tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'workbench-test-'));
    db = openDatabase(':memory:');
    runMigrations(db);
    config = {
      port: 0,
      nodeEnv: 'test',
      databasePath: ':memory:',
      uploadDir: path.join(tmpDir, 'uploads'),
      samplesDir: path.resolve(MONOREPO_ROOT, 'samples'),
      maxFileBytes: 10 * 1024 * 1024,
      maxFiles: 10,
      maxDocChars: 200_000,
      allowedOrigins: ['http://localhost:5173'],
      llmProvider: 'mock',
      llmApiKey: '',
      llmModel: 'mock',
      llmBaseUrl: '',
      llmTimeoutMs: 5000,
    };
  });

  afterEach(() => {
    db.close();
    fs.rmSync(tmpDir, { recursive: true, force: true });
  });

  it('handles mixed valid and invalid files in POST /api/v1/documents with 207 per-file results', async () => {
    const app = createApp({ config, db });

    const validPath = path.resolve(MONOREPO_ROOT, 'samples', 'audited_financials_summary.txt');
    const invalidPath = path.resolve(MONOREPO_ROOT, 'samples', 'unsupported_sample.exe.txt');

    const res = await request(app)
      .post('/api/v1/documents')
      .attach('files', validPath)
      .attach('files', invalidPath);

    expect(res.status).toBe(207);
    const parsed = UploadBatchResponseSchema.parse(res.body);
    expect(parsed.acceptedCount).toBe(1);
    expect(parsed.rejectedCount).toBe(1);

    const accepted = parsed.results.find((r) => r.originalName === 'audited_financials_summary.txt');
    const rejected = parsed.results.find((r) => r.originalName === 'unsupported_sample.exe.txt');

    expect(accepted?.status).toBe('accepted');
    expect(accepted?.document?.status).toBe('parsed');
    expect(rejected?.status).toBe('rejected');
    expect(rejected?.errorCode).toBe('UNSUPPORTED_TYPE');

    // Only the valid file is stored in DB and on disk
    const listRes = await request(app).get('/api/v1/documents');
    expect(listRes.status).toBe(200);
    expect(listRes.body.documents).toHaveLength(1);
    expect(fs.readdirSync(config.uploadDir)).toHaveLength(1);
  });

  it('rejects analysis with fewer than 2 parsed documents and succeeds with 2+ sample documents', async () => {
    const app = createApp({ config, db });

    const doc1Path = path.resolve(MONOREPO_ROOT, 'samples', 'loan_application_form.pdf');
    const doc2Path = path.resolve(MONOREPO_ROOT, 'samples', 'business_licence.pdf');

    const up1 = await request(app).post('/api/v1/documents').attach('files', doc1Path);
    expect(up1.status).toBe(201);
    const doc1Id = up1.body.results[0].id as string;

    const tooFewRes = await request(app)
      .post('/api/v1/analyses')
      .send({ instruction: 'Compare', documentIds: [doc1Id, 'missing-doc-id'] });
    expect(tooFewRes.status).toBe(400);
    const errBody = ApiErrorSchema.parse(tooFewRes.body);
    expect(errBody.error.code).toBe('TOO_FEW_DOCUMENTS');

    const up2 = await request(app).post('/api/v1/documents').attach('files', doc2Path);
    expect(up2.status).toBe(201);
    const doc2Id = up2.body.results[0].id as string;

    const analysisRes = await request(app)
      .post('/api/v1/analyses')
      .send({
        instruction: 'Identify inconsistencies between application form and licence',
        documentIds: [doc1Id, doc2Id],
      });

    expect(analysisRes.status).toBe(201);
    const analysis = AnalysisResultSchema.parse(analysisRes.body);
    expect(analysis.findings.some((f) => f.category === 'discrepancy')).toBe(true);

    const fetchRes = await request(app).get(`/api/v1/analyses/${analysis.id}`);
    expect(fetchRes.status).toBe(200);
    expect(fetchRes.body.id).toBe(analysis.id);

    // Running a second analysis against the same documents must not collide on finding IDs
    const secondAnalysisRes = await request(app)
      .post('/api/v1/analyses')
      .send({
        instruction: 'Compare all documents',
        documentIds: [doc1Id, doc2Id],
      });
    expect(secondAnalysisRes.status).toBe(201);
    const secondAnalysis = AnalysisResultSchema.parse(secondAnalysisRes.body);
    expect(secondAnalysis.id).not.toBe(analysis.id);

    // Delete doc1 and verify DB row & stored file are removed
    const delRes = await request(app).delete(`/api/v1/documents/${doc1Id}`);
    expect(delRes.status).toBe(204);
    expect(fs.readdirSync(config.uploadDir)).toHaveLength(1);
  });

  it('marks corrupt PDF as failed in batch without crashing valid files', async () => {
    const app = createApp({ config, db });

    const validCsv = path.resolve(MONOREPO_ROOT, 'samples', 'bank_statement_summary.csv');
    const corruptPdf = path.resolve(MONOREPO_ROOT, 'samples', 'corrupt_sample.pdf');

    const res = await request(app)
      .post('/api/v1/documents')
      .attach('files', validCsv)
      .attach('files', corruptPdf);

    expect(res.status).toBe(207);
    const batch = UploadBatchResponseSchema.parse(res.body);
    expect(batch.acceptedCount).toBe(1);
    expect(batch.rejectedCount).toBe(1);

    const failedItem = batch.results.find((r) => r.originalName === 'corrupt_sample.pdf');
    expect(failedItem?.errorCode).toBe('CORRUPT_OR_UNREADABLE');
    expect(failedItem?.document?.status).toBe('failed');
  });
});
