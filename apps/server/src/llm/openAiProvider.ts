import type { AppConfig } from '../config.js';
import { AppError } from '../lib/errors.js';
import {
  buildStage1UserPrompt,
  buildStage2UserPrompt,
  STAGE1_SYSTEM_PROMPT,
  STAGE2_SYSTEM_PROMPT,
} from './prompts.js';
import type { LlmProvider, Stage1Input, Stage2Input } from './types.js';

interface OpenAiChatResponse {
  choices?: Array<{
    message?: {
      content?: string | null;
    };
  }>;
}

interface GeminiResponse {
  candidates?: Array<{
    content?: {
      parts?: Array<{
        text?: string;
      }>;
    };
  }>;
}

function stripJsonFences(raw: string): string {
  const trimmed = raw.trim();
  if (trimmed.startsWith('```')) {
    return trimmed.replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/, '').trim();
  }
  return trimmed;
}

/**
 * Remote JSON-mode provider supporting OpenAI-compatible APIs and Google Gemini REST API
 * with request timeouts and exponential backoff retries.
 */
export class RemoteJsonLlmProvider implements LlmProvider {
  readonly name: string;

  constructor(private readonly config: AppConfig) {
    this.name = config.llmProvider;
  }

  async extractFacts(input: Stage1Input): Promise<unknown> {
    const userPrompt = buildStage1UserPrompt(input);
    const rawText = await this.callWithRetry(STAGE1_SYSTEM_PROMPT, userPrompt);
    return this.parseJsonPayload(rawText);
  }

  async compare(input: Stage2Input): Promise<unknown> {
    const userPrompt = buildStage2UserPrompt(input);
    const rawText = await this.callWithRetry(STAGE2_SYSTEM_PROMPT, userPrompt);
    return this.parseJsonPayload(rawText);
  }

  private parseJsonPayload(rawText: string): unknown {
    const cleaned = stripJsonFences(rawText);
    try {
      return JSON.parse(cleaned) as unknown;
    } catch {
      return { __rawInvalidJson: rawText };
    }
  }

  private async callWithRetry(systemPrompt: string, userPrompt: string): Promise<string> {
    if (!this.config.llmApiKey) {
      throw new AppError(
        'LLM_UNAVAILABLE',
        `LLM_API_KEY is not configured for provider "${this.config.llmProvider}"`,
        503,
      );
    }

    const maxAttempts = 3;
    let lastError: unknown;

    for (let attempt = 1; attempt <= maxAttempts; attempt += 1) {
      try {
        if (this.config.llmProvider === 'gemini') {
          return await this.callGemini(systemPrompt, userPrompt);
        }
        return await this.callOpenAi(systemPrompt, userPrompt);
      } catch (err) {
        lastError = err;
        if (err instanceof AppError && err.code !== 'LLM_UNAVAILABLE') {
          throw err;
        }
        if (attempt < maxAttempts) {
          const delayMs = 400 * 2 ** (attempt - 1);
          await new Promise((resolve) => setTimeout(resolve, delayMs));
        }
      }
    }

    throw lastError instanceof AppError
      ? lastError
      : new AppError('LLM_UNAVAILABLE', 'Upstream LLM request failed after retries', 503);
  }

  private async callOpenAi(systemPrompt: string, userPrompt: string): Promise<string> {
    const baseUrl = this.config.llmBaseUrl || 'https://api.openai.com/v1';
    const url = `${baseUrl.replace(/\/$/, '')}/chat/completions`;
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), this.config.llmTimeoutMs);

    try {
      const response = await fetch(url, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${this.config.llmApiKey}`,
        },
        body: JSON.stringify({
          model: this.config.llmModel,
          temperature: 0,
          response_format: { type: 'json_object' },
          messages: [
            { role: 'system', content: systemPrompt },
            { role: 'user', content: userPrompt },
          ],
        }),
        signal: controller.signal,
      });

      if (!response.ok) {
        throw new AppError(
          'LLM_UNAVAILABLE',
          `OpenAI-compatible provider returned HTTP ${response.status}`,
          503,
        );
      }

      const data = (await response.json()) as OpenAiChatResponse;
      const content = data.choices?.[0]?.message?.content;
      if (!content) {
        throw new AppError('LLM_INVALID_OUTPUT', 'Provider returned empty message content', 502);
      }
      return content;
    } catch (err) {
      if (err instanceof AppError) throw err;
      throw new AppError('LLM_UNAVAILABLE', 'Failed to reach OpenAI-compatible provider', 503);
    } finally {
      clearTimeout(timer);
    }
  }

  private async callGemini(systemPrompt: string, userPrompt: string): Promise<string> {
    const model = this.config.llmModel || 'gemini-2.0-flash';
    const baseUrl =
      this.config.llmBaseUrl || 'https://generativelanguage.googleapis.com/v1beta/models';
    const url = `${baseUrl.replace(/\/$/, '')}/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(this.config.llmApiKey)}`;
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), this.config.llmTimeoutMs);

    try {
      const response = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          systemInstruction: { parts: [{ text: systemPrompt }] },
          contents: [{ role: 'user', parts: [{ text: userPrompt }] }],
          generationConfig: {
            temperature: 0,
            responseMimeType: 'application/json',
          },
        }),
        signal: controller.signal,
      });

      if (!response.ok) {
        throw new AppError('LLM_UNAVAILABLE', `Gemini provider returned HTTP ${response.status}`, 503);
      }

      const data = (await response.json()) as GeminiResponse;
      const text = data.candidates?.[0]?.content?.parts?.[0]?.text;
      if (!text) {
        throw new AppError('LLM_INVALID_OUTPUT', 'Gemini provider returned empty content', 502);
      }
      return text;
    } catch (err) {
      if (err instanceof AppError) throw err;
      throw new AppError('LLM_UNAVAILABLE', 'Failed to reach Gemini provider', 503);
    } finally {
      clearTimeout(timer);
    }
  }
}
