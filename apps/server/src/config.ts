import path from 'node:path';
import { fileURLToPath } from 'node:url';
import dotenv from 'dotenv';
import { z } from 'zod';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

/** Absolute path to the monorepo root directory. */
export const MONOREPO_ROOT = path.resolve(__dirname, '../../../');

dotenv.config({ path: path.resolve(MONOREPO_ROOT, '.env') });

const EnvSchema = z.object({
  PORT: z.coerce.number().int().positive().default(3001),
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  DATABASE_PATH: z.string().default('./data/workbench.sqlite'),
  UPLOAD_DIR: z.string().default('./uploads'),
  MAX_FILE_MB: z.coerce.number().positive().default(10),
  MAX_FILES: z.coerce.number().int().positive().default(10),
  MAX_DOC_CHARS: z.coerce.number().int().positive().default(200000),
  ALLOWED_ORIGINS: z.string().default('http://localhost:5173,http://127.0.0.1:5173'),
  LLM_PROVIDER: z.enum(['mock', 'openai', 'gemini']).default('mock'),
  LLM_API_KEY: z.string().optional().default(''),
  LLM_MODEL: z.string().default('gpt-4o-mini'),
  LLM_BASE_URL: z.string().optional().default(''),
  LLM_TIMEOUT_MS: z.coerce.number().int().positive().default(30000),
});

export interface AppConfig {
  port: number;
  nodeEnv: 'development' | 'test' | 'production';
  databasePath: string;
  uploadDir: string;
  samplesDir: string;
  maxFileBytes: number;
  maxFiles: number;
  maxDocChars: number;
  allowedOrigins: string[];
  llmProvider: 'mock' | 'openai' | 'gemini';
  llmApiKey: string;
  llmModel: string;
  llmBaseUrl: string;
  llmTimeoutMs: number;
}

function resolveFromRoot(targetPath: string): string {
  if (targetPath === ':memory:' || path.isAbsolute(targetPath)) {
    return targetPath;
  }
  return path.resolve(MONOREPO_ROOT, targetPath);
}

/**
 * Loads and validates runtime configuration from environment variables.
 */
export function loadConfig(env: NodeJS.ProcessEnv = process.env): AppConfig {
  const parsed = EnvSchema.parse(env);
  return {
    port: parsed.PORT,
    nodeEnv: parsed.NODE_ENV,
    databasePath: resolveFromRoot(parsed.DATABASE_PATH),
    uploadDir: resolveFromRoot(parsed.UPLOAD_DIR),
    samplesDir: path.resolve(MONOREPO_ROOT, 'samples'),
    maxFileBytes: Math.floor(parsed.MAX_FILE_MB * 1024 * 1024),
    maxFiles: parsed.MAX_FILES,
    maxDocChars: parsed.MAX_DOC_CHARS,
    allowedOrigins: parsed.ALLOWED_ORIGINS.split(',')
      .map((origin) => origin.trim())
      .filter(Boolean),
    llmProvider: parsed.LLM_PROVIDER,
    llmApiKey: parsed.LLM_API_KEY,
    llmModel: parsed.LLM_MODEL,
    llmBaseUrl: parsed.LLM_BASE_URL,
    llmTimeoutMs: parsed.LLM_TIMEOUT_MS,
  };
}
