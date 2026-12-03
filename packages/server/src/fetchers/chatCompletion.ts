/**
 * Reads the answer text of an OpenAI-compatible chat completion (S39: parsed with a schema at the edge). Translation
 * asks for a streamed answer (`stream: true`, server-sent events): the response starts at once and keeps flowing, so a
 * large model may take many minutes for a batch without Node's fetch giving up after 300 s without response headers
 * (undici's headersTimeout). A server that ignores `stream` and answers with one JSON object is read as well.
 */
import { z } from 'zod';

const StreamEventSchema = z.object({
  choices: z.array(z.object({ delta: z.object({ content: z.string().nullable().optional() }).optional() })),
});

const CompletionSchema = z.object({
  choices: z.array(z.object({ message: z.object({ content: z.string().nullable().optional() }) })).min(1),
});

function parseJson(text: string): unknown {
  try {
    return JSON.parse(text);
  } catch {
    return undefined;
  }
}

/** Joins the content of a streamed (SSE) or plain chat completion; null when the body holds no answer text. */
export function readChatCompletionContent(body: string): string | null {
  const trimmed = body.trim();
  if (trimmed.startsWith('{')) {
    const completion = CompletionSchema.safeParse(parseJson(trimmed));
    const content = completion.success ? completion.data.choices[0]?.message.content : null;
    return content && content.length > 0 ? content : null;
  }

  let content = '';
  for (const line of trimmed.split('\n')) {
    const event = line.trim();
    if (!event.startsWith('data:')) continue;
    const payload = event.slice('data:'.length).trim();
    if (payload === '[DONE]') break;
    const parsed = StreamEventSchema.safeParse(parseJson(payload));
    if (parsed.success) content += parsed.data.choices[0]?.delta?.content ?? '';
  }
  return content.length > 0 ? content : null;
}
