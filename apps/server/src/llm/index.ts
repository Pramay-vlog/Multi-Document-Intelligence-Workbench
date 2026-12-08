import type { AppConfig } from '../config.js';
import { MockProvider } from './mockProvider.js';
import { RemoteJsonLlmProvider } from './openAiProvider.js';
import type { LlmProvider } from './types.js';

export type { LlmProvider, Stage1FactsByDocument, Stage1Input, Stage2Input } from './types.js';

/**
 * Factory selecting the configured LLM provider (defaults to offline MockProvider).
 */
export function createLlmProvider(config: AppConfig): LlmProvider {
  if (config.llmProvider === 'openai' || config.llmProvider === 'gemini') {
    return new RemoteJsonLlmProvider(config);
  }
  return new MockProvider();
}
