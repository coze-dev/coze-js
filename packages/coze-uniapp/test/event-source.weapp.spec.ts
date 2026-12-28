import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { EventName } from '../src/event-source/types';

describe.each([
  { name: 'native decoder', fallback: false },
  { name: 'decoder fallback', fallback: true },
])('WeChat mini program EventSource with the $name', ({ fallback }) => {
  type ChunkHandler = (chunk: { data: ArrayBuffer }) => void;
  let onChunk: ChunkHandler | undefined;
  const encoder = new TextEncoder();
  const messages = vi.fn();

  beforeEach(async () => {
    onChunk = undefined;
    messages.mockClear();
    if (fallback) {
      vi.stubGlobal('TextDecoder', undefined);
    }

    vi.stubGlobal('uni', {
      request: () => ({
        onHeadersReceived: vi.fn(),
        onChunkReceived: (handler: ChunkHandler) => {
          onChunk = handler;
        },
      }),
    });

    const { EventSource } = await import('../src/event-source/index.weapp');
    new EventSource({ url: 'https://example.test/stream' })
      .on(EventName.Chunk, messages)
      .start();
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.resetModules();
  });

  it('preserves UTF-8 across chunk boundaries', () => {
    const content = JSON.stringify({ content: 'café 你好 👋' });
    onChunk?.({ data: encoder.encode('data: ready\n\n').buffer });
    for (const byte of encoder.encode(`data: ${content}\n\n`)) {
      onChunk?.({ data: Uint8Array.of(byte).buffer });
    }

    expect(messages.mock.calls.map(([event]) => event.data.data)).toEqual([
      'ready',
      content,
    ]);
  });

  it('preserves the next event after an incomplete UTF-8 character', () => {
    onChunk?.({
      data: Uint8Array.of(...encoder.encode('data: '), 0xf0, 0x9f).buffer,
    });
    onChunk?.({ data: encoder.encode('\n\ndata: ready\n\n').buffer });

    expect(messages.mock.calls.map(([event]) => event.data.data)).toEqual([
      '\uFFFD',
      'ready',
    ]);
  });
});
