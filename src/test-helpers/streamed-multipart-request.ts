import { NextRequest } from 'next/server';

export function makeStreamedMultipartRequest(url: string, totalBytes: number) {
  const chunkSize = 64 * 1024;
  const chunk = new Uint8Array(chunkSize).fill(0x41);
  let sent = 0;
  let bytesConsumed = 0;

  const stream = new ReadableStream<Uint8Array>({
    pull(controller) {
      if (sent >= totalBytes) {
        controller.close();
        return;
      }
      const remaining = totalBytes - sent;
      const size = Math.min(chunk.byteLength, remaining);
      bytesConsumed += size;
      controller.enqueue(chunk.subarray(0, size));
      sent += size;
    },
  });

  type NextRequestInit = NonNullable<ConstructorParameters<typeof NextRequest>[1]>;
  const init: NextRequestInit & { duplex: 'half' } = {
    method: 'POST',
    headers: {
      origin: 'http://localhost',
      'content-type': 'multipart/form-data; boundary=----vitest',
    },
    body: stream,
    duplex: 'half',
  };

  const request = new NextRequest(url, init);
  return { request, getBytesConsumed: () => bytesConsumed };
}
