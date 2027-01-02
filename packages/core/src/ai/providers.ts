import type { AiProviderId, StoredSettings } from '../types.js';
import { assertSafeExternalUrl, safeFetchExternal } from '../security/ssrf.js';

export interface AiPolicyOptions {
  strictSsrf?: boolean;
  allowLocalOllama?: boolean;
}

export interface AiCompletionRequest extends AiPolicyOptions {
  provider: AiProviderId;
  model: string;
  apiKey?: string;
  baseUrl?: string;
  systemPrompt: string;
  userPrompt: string;
  imageBase64?: string;
  imageMimeType?: string;
  temperature?: number;
  maxTokens?: number;
  jsonMode?: boolean;
}

export interface AiCompletionResponse {
  text: string;
  provider: AiProviderId;
  model: string;
}

export interface ResolvedAiConfig {
  provider: AiProviderId;
  model: string;
  apiKey: string;
  baseUrl: string;
}

export const DEFAULT_MODELS_BY_PROVIDER: Record<AiProviderId, string> = {
  openai: 'gpt-4o-mini',
  anthropic: 'claude-3-7-sonnet-latest',
  gemini: 'gemini-2.5-flash',
  openrouter: 'google/gemini-2.5-flash',
  ollama: 'llama3.2',
  custom: 'gpt-4o-mini',
};

const MULTIMODAL_MODEL_PATTERN =
  /gemini|claude-(?:3|4|5|sonnet|opus|haiku)|gpt-(?:4o|4\.1|4-turbo|4-vision|5)|(?:^|[/:_-])o(?:1|3|4)(?:$|[/:_-])(?!mini)|qwen[\d.]*[-_]?vl|llama[\d.]*[-_]?vision|pixtral|llava|bakllava|minicpm-v|moondream|gemma-?3|mistral-small-?3\.1/i;

export function supportsVisionModel(
  provider: AiProviderId,
  model: string,
): boolean {
  const m = model.trim().toLowerCase();
  if (!m) return false;
  if (provider === 'gemini') {
    return /^gemini/i.test(m) && !m.includes('embedding');
  }
  if (provider === 'anthropic') {
    return /^claude-(?:3|4|5|sonnet|opus|haiku)/i.test(m);
  }
  if (provider === 'openai') {
    if (m.startsWith('o1-mini') || m.startsWith('gpt-3.5')) return false;
    return /^(?:gpt-(?:4o|4\.1|4-turbo|4-vision|5)|o(?:1|3|4)(?:$|[-_]))/i.test(m);
  }
  // OpenRouter, Ollama, and custom OpenAI-compatible endpoints vary widely;
  // require an explicit multimodal model identifier.
  return MULTIMODAL_MODEL_PATTERN.test(m);
}

export async function runAiCompletionWithVisionFallback(
  req: Omit<AiCompletionRequest, 'systemPrompt' | 'userPrompt' | 'imageBase64' | 'imageMimeType'>,
  options: {
    imageBase64?: string;
    imageMimeType?: string;
    buildPrompts: (hasVisualGrid: boolean) => {
      systemPrompt: string;
      userPrompt: string;
    };
    completeFn?: (request: AiCompletionRequest) => Promise<AiCompletionResponse>;
  },
): Promise<{ completion: AiCompletionResponse; usedVisualGrid: boolean }> {
  const complete = options.completeFn ?? runAiCompletion;
  const canUseVision =
    Boolean(options.imageBase64) &&
    supportsVisionModel(req.provider, req.model);

  if (canUseVision) {
    try {
      const built = options.buildPrompts(true);
      const completion = await complete({
        ...req,
        systemPrompt: built.systemPrompt,
        userPrompt: built.userPrompt,
        imageBase64: options.imageBase64,
        imageMimeType: options.imageMimeType,
      });
      return { completion, usedVisualGrid: true };
    } catch {
      // Retry without image if the provider/proxy rejects multimodal payloads
    }
  }

  const fallbackBuilt = options.buildPrompts(false);
  const completion = await complete({
    ...req,
    systemPrompt: fallbackBuilt.systemPrompt,
    userPrompt: fallbackBuilt.userPrompt,
  });
  return { completion, usedVisualGrid: false };
}

export function resolveAiConfig(
  settings: StoredSettings,
  override?: Partial<ResolvedAiConfig>,
): ResolvedAiConfig {
  const provider = override?.provider ?? settings.aiProvider;
  const model =
    override?.model?.trim() ||
    settings.aiModel?.trim() ||
    DEFAULT_MODELS_BY_PROVIDER[provider];

  let apiKey = override?.apiKey ?? '';
  let baseUrl = override?.baseUrl ?? '';

  if (!apiKey) {
    switch (provider) {
      case 'openai':
        apiKey = settings.openaiApiKey;
        break;
      case 'anthropic':
        apiKey = settings.anthropicApiKey;
        break;
      case 'gemini':
        apiKey = settings.geminiApiKey;
        break;
      case 'openrouter':
        apiKey = settings.openrouterApiKey;
        break;
      case 'custom':
        apiKey = settings.customApiKey;
        break;
      case 'ollama':
        apiKey = '';
        break;
    }
  }

  if (!baseUrl) {
    if (provider === 'ollama') {
      baseUrl = settings.ollamaBaseUrl || 'http://127.0.0.1:11434';
    } else if (provider === 'custom') {
      baseUrl = settings.customBaseUrl;
    } else if (provider === 'openrouter') {
      baseUrl = 'https://openrouter.ai/api/v1';
    } else if (provider === 'openai') {
      baseUrl = 'https://api.openai.com/v1';
    }
  }

  return {
    provider,
    model,
    apiKey: apiKey.trim(),
    baseUrl: baseUrl.trim().replace(/\/+$/, ''),
  };
}

function formatProviderError(
  provider: AiProviderId,
  status: number,
  bodyText: string,
): Error {
  let detail = bodyText.slice(0, 300);
  try {
    const parsed = JSON.parse(bodyText) as {
      error?: { message?: string } | string;
      message?: string;
    };
    if (typeof parsed.error === 'string') {
      detail = parsed.error;
    } else if (parsed.error?.message) {
      detail = parsed.error.message;
    } else if (parsed.message) {
      detail = parsed.message;
    }
  } catch {
    // Keep text excerpt
  }

  if (status === 401 || status === 403) {
    return new Error(
      `${provider} authentication failed (${status}). Check your API key in Settings. Detail: ${detail}`,
    );
  }
  if (status === 429) {
    return new Error(
      `${provider} rate limit or quota exceeded (429). Detail: ${detail}`,
    );
  }
  return new Error(`${provider} request failed (${status}): ${detail}`);
}

export async function runAiCompletion(
  req: AiCompletionRequest,
): Promise<AiCompletionResponse> {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 45_000);

  try {
    if (req.provider === 'gemini') {
      return await callGemini(req, controller.signal);
    }
    if (req.provider === 'anthropic') {
      return await callAnthropic(req, controller.signal);
    }
    if (req.provider === 'ollama') {
      return await callOllama(req, controller.signal);
    }
    return await callOpenAiCompatible(req, controller.signal);
  } catch (err) {
    if (err instanceof Error && err.name === 'AbortError') {
      throw new Error(`${req.provider} request timed out after 45 seconds.`);
    }
    throw err;
  } finally {
    clearTimeout(timeout);
  }
}

async function callOpenAiCompatible(
  req: AiCompletionRequest,
  signal: AbortSignal,
): Promise<AiCompletionResponse> {
  const defaultBase =
    req.provider === 'openrouter'
      ? 'https://openrouter.ai/api/v1'
      : req.provider === 'custom'
        ? ''
        : 'https://api.openai.com/v1';
  const baseUrl = (req.baseUrl || defaultBase).replace(/\/+$/, '');
  if (!baseUrl) {
    throw new Error(`Missing Base URL for ${req.provider} provider.`);
  }
  if (
    req.strictSsrf &&
    (req.provider === 'custom' || (req.baseUrl && baseUrl !== defaultBase))
  ) {
    await assertSafeExternalUrl(baseUrl);
  }
  if (req.provider !== 'custom' && !req.apiKey) {
    throw new Error(`Missing API key for ${req.provider}. Configure it in Settings.`);
  }

  const userContent: Array<Record<string, unknown>> | string = req.imageBase64
    ? [
        { type: 'text', text: req.userPrompt },
        {
          type: 'image_url',
          image_url: {
            url: `data:${req.imageMimeType || 'image/jpeg'};base64,${req.imageBase64}`,
          },
        },
      ]
    : req.userPrompt;

  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
  };
  if (req.apiKey) {
    headers.Authorization = `Bearer ${req.apiKey}`;
  }
  if (req.provider === 'openrouter') {
    headers['HTTP-Referer'] = 'https://github.com/content-lab/content-lab';
    headers['X-Title'] = 'Content Lab';
  }

  const body: Record<string, unknown> = {
    model: req.model,
    temperature: req.temperature ?? 0.4,
    max_tokens: req.maxTokens ?? 3200,
    messages: [
      { role: 'system', content: req.systemPrompt },
      { role: 'user', content: userContent },
    ],
  };
  if (
    req.jsonMode &&
    (req.provider === 'openai' || req.provider === 'openrouter')
  ) {
    body.response_format = { type: 'json_object' };
  }

  const res = await fetch(`${baseUrl}/chat/completions`, {
    method: 'POST',
    headers,
    signal,
    redirect: req.strictSsrf ? 'error' : 'follow',
    body: JSON.stringify(body),
  });

  if (!res.ok) {
    throw formatProviderError(req.provider, res.status, await res.text());
  }

  const data = (await res.json()) as {
    choices?: Array<{ message?: { content?: string } }>;
  };
  const text = data.choices?.[0]?.message?.content?.trim();
  if (!text) {
    throw new Error(`${req.provider} returned an empty response.`);
  }
  return { text, provider: req.provider, model: req.model };
}

async function callAnthropic(
  req: AiCompletionRequest,
  signal: AbortSignal,
): Promise<AiCompletionResponse> {
  if (!req.apiKey) {
    throw new Error('Missing Anthropic API key. Configure it in Settings.');
  }

  const contentBlocks: Array<Record<string, unknown>> = [];
  if (req.imageBase64) {
    contentBlocks.push({
      type: 'image',
      source: {
        type: 'base64',
        media_type: req.imageMimeType || 'image/jpeg',
        data: req.imageBase64,
      },
    });
  }
  contentBlocks.push({ type: 'text', text: req.userPrompt });

  const res = await fetch('https://api.anthropic.com/v1/messages', {
    method: 'POST',
    signal,
    headers: {
      'Content-Type': 'application/json',
      'x-api-key': req.apiKey,
      'anthropic-version': '2023-06-01',
    },
    body: JSON.stringify({
      model: req.model,
      max_tokens: req.maxTokens ?? 3200,
      temperature: req.temperature ?? 0.4,
      system: req.systemPrompt,
      messages: [{ role: 'user', content: contentBlocks }],
    }),
  });

  if (!res.ok) {
    throw formatProviderError('anthropic', res.status, await res.text());
  }

  const data = (await res.json()) as {
    content?: Array<{ type: string; text?: string }>;
  };
  const text = data.content
    ?.filter((block) => block.type === 'text' && block.text)
    .map((block) => block.text)
    .join('\n')
    .trim();
  if (!text) {
    throw new Error('Anthropic returned an empty response.');
  }
  return { text, provider: 'anthropic', model: req.model };
}

async function callGemini(
  req: AiCompletionRequest,
  signal: AbortSignal,
): Promise<AiCompletionResponse> {
  if (!req.apiKey) {
    throw new Error('Missing Google Gemini API key. Configure it in Settings.');
  }

  const parts: Array<Record<string, unknown>> = [{ text: req.userPrompt }];
  if (req.imageBase64) {
    parts.push({
      inline_data: {
        mime_type: req.imageMimeType || 'image/jpeg',
        data: req.imageBase64,
      },
    });
  }

  const generationConfig: Record<string, unknown> = {
    temperature: req.temperature ?? 0.4,
    maxOutputTokens: req.maxTokens ?? 4096,
  };
  if (req.jsonMode) {
    generationConfig.responseMimeType = 'application/json';
  }

  const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(req.model)}:generateContent?key=${encodeURIComponent(req.apiKey)}`;
  const res = await fetch(url, {
    method: 'POST',
    signal,
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      systemInstruction: { parts: [{ text: req.systemPrompt }] },
      contents: [{ role: 'user', parts }],
      generationConfig,
    }),
  });

  if (!res.ok) {
    throw formatProviderError('gemini', res.status, await res.text());
  }

  const data = (await res.json()) as {
    candidates?: Array<{
      content?: { parts?: Array<{ text?: string }> };
    }>;
  };
  const text = data.candidates?.[0]?.content?.parts
    ?.map((p) => p.text || '')
    .join('')
    .trim();
  if (!text) {
    throw new Error('Gemini returned an empty response.');
  }
  return { text, provider: 'gemini', model: req.model };
}

async function callOllama(
  req: AiCompletionRequest,
  signal: AbortSignal,
): Promise<AiCompletionResponse> {
  if (req.allowLocalOllama === false) {
    throw new Error('Local Ollama is disabled in this environment.');
  }
  const baseUrl = (req.baseUrl || 'http://127.0.0.1:11434').replace(/\/+$/, '');
  const message: Record<string, unknown> = {
    role: 'user',
    content: req.userPrompt,
  };
  if (req.imageBase64) {
    message.images = [req.imageBase64];
  }

  let res: Response;
  try {
    res = await fetch(`${baseUrl}/api/chat`, {
      method: 'POST',
      signal,
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        model: req.model,
        stream: false,
        options: { temperature: req.temperature ?? 0.4 },
        messages: [
          { role: 'system', content: req.systemPrompt },
          message,
        ],
      }),
    });
  } catch (err) {
    throw new Error(
      `Could not reach Ollama at ${baseUrl}. Make sure Ollama is running locally (${err instanceof Error ? err.message : 'connection failed'}).`,
    );
  }

  if (!res.ok) {
    throw formatProviderError('ollama', res.status, await res.text());
  }

  const data = (await res.json()) as { message?: { content?: string } };
  const text = data.message?.content?.trim();
  if (!text) {
    throw new Error('Ollama returned an empty response.');
  }
  return { text, provider: 'ollama', model: req.model };
}

export async function testAiProvider(
  config: ResolvedAiConfig,
  options: AiPolicyOptions = {},
): Promise<{ ok: boolean; reply: string; provider: AiProviderId; model: string }> {
  if (options.allowLocalOllama === false && config.provider === 'ollama') {
    throw new Error('Local Ollama is disabled in this environment.');
  }
  if (options.strictSsrf && config.provider === 'custom') {
    await assertSafeExternalUrl(config.baseUrl);
  }
  const result = await runAiCompletion({
    provider: config.provider,
    model: config.model,
    apiKey: config.apiKey,
    baseUrl: config.baseUrl,
    strictSsrf: options.strictSsrf,
    allowLocalOllama: options.allowLocalOllama,
    systemPrompt: 'You are a connection check responder. Reply with concise confirmation.',
    userPrompt: 'Reply with: OK',
    temperature: 0,
    maxTokens: 32,
  });
  return {
    ok: true,
    reply: result.text.slice(0, 100),
    provider: result.provider,
    model: result.model,
  };
}

export async function fetchThumbnailAsBase64(
  videoId: string,
  primaryUrl?: string,
): Promise<{ base64: string; mimeType: string; urlUsed: string }> {
  const candidates = [
    primaryUrl,
    `https://i.ytimg.com/vi/${videoId}/maxresdefault.jpg`,
    `https://i.ytimg.com/vi/${videoId}/sddefault.jpg`,
    `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg`,
  ].filter((u): u is string => Boolean(u));

  for (const url of candidates) {
    try {
      const { res, bodyBuffer } = await safeFetchExternal(url, {
        maxBytes: 5 * 1024 * 1024,
        timeoutMs: 8000,
      });
      if (!res.ok) continue;
      const contentType = res.headers.get('content-type') || 'image/jpeg';
      if (!contentType.startsWith('image/')) continue;
      if (bodyBuffer.byteLength < 1000) continue;
      return {
        base64: bodyBuffer.toString('base64'),
        mimeType: contentType.split(';')[0] || 'image/jpeg',
        urlUsed: url,
      };
    } catch {
      // Try next thumbnail resolution
    }
  }

  throw new Error(`Could not fetch thumbnail image for video ${videoId}.`);
}
