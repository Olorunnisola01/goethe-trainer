/* ──────────────────────────────────────────────────────────────────────────
   groq.ts: one place for everything about Groq (models, request, errors).

   Groq retires models every few months. When that happens, update GROQ_MODELS
   and add the old id to RETIRED: saved settings then move to "auto" by
   themselves. Current list: console.groq.com/docs/models
   ────────────────────────────────────────────────────────────────────────── */

const ENDPOINT = 'https://api.groq.com/openai/v1/chat/completions';

/** Choices in the tutor settings. "auto" tries the models below in this order. */
export const GROQ_MODELS: [string, string][] = [
  ['auto',                '✨ Auto (best available)'],
  ['openai/gpt-oss-120b', 'GPT-OSS 120B (best answers)'],
  ['openai/gpt-oss-20b',  'GPT-OSS 20B (fastest)'],
  ['qwen/qwen3.8-27b',    'Qwen 3.8 27B'],
];
const CHAIN = GROQ_MODELS.map(([id]) => id).filter(id => id !== 'auto');

/** Models this app once offered that Groq has switched off. */
const RETIRED = new Set([
  'llama-3.3-70b-versatile',
  'llama-3.1-8b-instant',
  'deepseek-r1-distill-llama-70b',
  'qwen-2.5-32b',
  'gemma2-9b-it',
]);

/** The model to use for a saved setting: retired or missing ones become "auto". */
export function groqModel(saved: string): string {
  return !saved || RETIRED.has(saved) ? 'auto' : saved;
}

/** Remove quotes, spaces and line breaks that slip in when a key is pasted. */
export function cleanGroqKey(key: string): string {
  return key.replace(/[^A-Za-z0-9_-]/g, '');
}

interface GroqMessage { role: string; content: string; }

/* The free plan allows about 8,000 tokens a minute, so a long chat has to be
   shortened: keep the newest messages that fit, and always the latest one. */
const MAX_HISTORY_CHARS = 12000;
function recent(msgs: GroqMessage[]): GroqMessage[] {
  let used = 0;
  let from = msgs.length;
  while (from > 0) {
    used += msgs[from - 1].content.length;
    if (used > MAX_HISTORY_CHARS && from < msgs.length) break;
    from--;
  }
  return msgs.slice(from);
}

/* These models think before they answer. Keep that short and out of the reply,
   otherwise it can use up the whole answer length. */
function thinking(model: string): Record<string, unknown> {
  if (model.startsWith('openai/gpt-oss')) return { reasoning_effort: 'low', include_reasoning: false };
  if (model.startsWith('qwen/')) return { reasoning_effort: 'none' };
  return {};
}

/** Ask Groq. If a model is gone, busy or silent, the next one answers instead. */
export async function askGroq(
  opts: { apiKey: string; model: string; system: string; messages: GroqMessage[]; maxTokens: number },
): Promise<string> {
  const chosen = groqModel(opts.model);
  const models = chosen === 'auto' ? CHAIN : [chosen, ...CHAIN.filter(id => id !== chosen)];
  const messages = [{ role: 'system', content: opts.system }, ...recent(opts.messages)];

  let firstError = '';
  let limited = 0;
  let wait = Infinity;

  for (const model of models) {
    let res: Response;
    try {
      res = await fetch(ENDPOINT, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${cleanGroqKey(opts.apiKey)}` },
        body: JSON.stringify({ model, messages, max_completion_tokens: opts.maxTokens, ...thinking(model) }),
      });
    } catch {
      throw new Error('Groq could not be reached. Check your internet connection and try again.');
    }
    const data = await res.json().catch(() => null);

    if (res.status === 401) {
      throw new Error('Groq did not accept this API key. Create a new key at console.groq.com/keys, then paste it in the settings (gear icon) and save.');
    }
    if (res.status === 429) {
      limited++;
      const seconds = Number(res.headers.get('retry-after'));
      if (seconds > 0) wait = Math.min(wait, seconds);
    }
    if (!res.ok) {
      firstError ||= data?.error?.message ?? `HTTP ${res.status}`;
      continue;
    }
    const reply: string = (data?.choices?.[0]?.message?.content ?? '').replace(/<think>[\s\S]*?<\/think>/gi, '').trim();
    if (reply) return reply;
    firstError ||= 'the answer was empty';
  }

  if (limited === models.length) {
    const when = wait === Infinity ? 'in a little while'
      : wait < 90 ? `in about ${Math.ceil(wait)} seconds`
      : wait < 5400 ? `in about ${Math.ceil(wait / 60)} minutes`
      : 'later today or tomorrow';
    throw new Error(`Your free Groq limit is used up for now. Try again ${when}.`);
  }
  throw new Error(`Groq: ${firstError || 'no model answered'}`);
}
