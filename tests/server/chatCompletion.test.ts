/**
 * Reading OpenAI-compatible chat completions (S39): streamed server-sent events are joined, a plain JSON answer is
 * read too, and bodies without answer text give null.
 */
import { describe, expect, it } from 'vitest';
import { readChatCompletionContent } from '../../packages/server/src/fetchers/chatCompletion.ts';

const event = (content: string | null) => `data: ${JSON.stringify({ choices: [{ delta: { content } }] })}`;

describe('readChatCompletionContent', () => {
  it('joins the deltas of a streamed answer up to [DONE]', () => {
    const body = [event('{"0": "Lentil'), ': keep-alive comment', event(' stew"}'), event(null), 'data: [DONE]', event('ignored')].join(
      '\n\n'
    );
    expect(readChatCompletionContent(body)).toBe('{"0": "Lentil stew"}');
  });

  it('skips malformed event lines instead of failing the whole answer', () => {
    expect(readChatCompletionContent(['data: {not json', event('{"0": "Soup"}'), 'data: [DONE]'].join('\n'))).toBe('{"0": "Soup"}');
  });

  it('reads a plain JSON completion from a server that ignores stream', () => {
    expect(readChatCompletionContent(JSON.stringify({ choices: [{ message: { content: '{"0": "Soup"}' } }] }))).toBe('{"0": "Soup"}');
  });

  it('returns null when there is no answer text', () => {
    expect(readChatCompletionContent('')).toBeNull();
    expect(readChatCompletionContent('data: [DONE]')).toBeNull();
    expect(readChatCompletionContent(JSON.stringify({ choices: [{ message: { content: '' } }] }))).toBeNull();
    expect(readChatCompletionContent('{"error": "quota"}')).toBeNull();
  });
});
