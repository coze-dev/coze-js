import { EventName } from '../src/event-source/types';
import { EventSource } from '../src/event-source/index.weapp';

describe('Weapp-EventSource', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('should fire events', () => {
    const mockOpenFn = vi.fn();
    const mockMessageFn = vi.fn();
    const mockSuccessFn = vi.fn();

    const eventSource = new EventSource({ url: 'xx' })
      .on(EventName.Open, mockOpenFn)
      .on(EventName.Chunk, mockMessageFn)
      .on(EventName.Success, mockSuccessFn);
    eventSource.start();

    vi.runAllTimers();
    expect(mockOpenFn).toHaveBeenCalledOnce();
    expect(mockMessageFn).toHaveBeenCalledTimes(4);
    expect(mockSuccessFn).toHaveBeenCalledOnce();
  });

  describe.each([
    { name: 'native decoder', fallback: false },
    { name: 'decoder fallback', fallback: true },
  ])('with the $name', ({ fallback }) => {
    type ChunkHandler = (chunk: { data: ArrayBuffer }) => void;
    let onChunk: ChunkHandler | undefined;
    const messages = vi.fn();
    const encoder = new TextEncoder();

    beforeEach(async () => {
      onChunk = undefined;
      messages.mockClear();
      vi.resetModules();
      if (fallback) {
        vi.stubGlobal('TextDecoder', undefined);
      }

      const { default: Taro } = await import('@tarojs/taro');
      const { EventSource: StreamingEventSource } = await import(
        '../src/event-source/index.weapp'
      );
      const task = Object.assign(
        Promise.resolve({
          data: '',
          header: {},
          statusCode: 200,
          errMsg: 'request:ok',
        }),
        {
          abort: vi.fn(),
          onHeadersReceived: vi.fn(),
          offHeadersReceived: vi.fn(),
          onChunkReceived: (handler: ChunkHandler) => {
            onChunk = handler;
          },
          offChunkReceived: vi.fn(),
        },
      );
      vi.spyOn(Taro, 'request').mockReturnValueOnce(task);
      new StreamingEventSource({ url: 'https://example.test/stream' })
        .on(EventName.Chunk, messages)
        .start();
    });

    afterEach(() => {
      vi.restoreAllMocks();
      vi.unstubAllGlobals();
      vi.resetModules();
    });

    it('preserves UTF-8 across chunk boundaries', () => {
      const content = JSON.stringify({ content: 'café 你好 👋' });
      for (const byte of encoder.encode(`data: ${content}\n\n`)) {
        onChunk?.({ data: Uint8Array.of(byte).buffer });
      }

      expect(messages.mock.calls.map(([event]) => event.data.data)).toEqual([
        content,
      ]);
    });

    it('preserves the next event after an incomplete UTF-8 character', () => {
      onChunk?.({
        data: Uint8Array.of(...encoder.encode('data: '), 0xf0, 0x9f).buffer,
      });
      onChunk?.({ data: encoder.encode('\n\ndata: ready\n\n').buffer });

      expect(messages.mock.calls.map(([event]) => event.data.data)).toEqual([
        '\ufffd',
        'ready',
      ]);
    });
  });

  it('should abort correctly', () => {
    const mockFailFn = vi.fn();

    const eventSource = new EventSource({ url: 'xx' }).on(
      EventName.Fail,
      mockFailFn,
    );
    eventSource.start();

    setTimeout(() => {
      eventSource.abort();
    }, 5);

    vi.runAllTimers();
    expect(mockFailFn).toHaveBeenCalledOnce();
  });
});
