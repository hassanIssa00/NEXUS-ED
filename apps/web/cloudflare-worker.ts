import vinext from 'vinext/server/fetch-handler';

type WorkerEnvironment = {
  ASSETS: Fetcher;
};

type PdfChunk = {
  path: string;
  offset: number;
  size: number;
};

type PdfResource = {
  size: number;
  chunks: PdfChunk[];
};

type PdfManifest = Record<string, PdfResource>;

const PDF_MANIFEST_PATH = '/__nexus_pdf_chunks_manifest.json';

function isLargePdfResource(pathname: string) {
  return (
    pathname === '/resources/simple-spelling-iop.pdf' ||
    /^\/resources\/curricula\/[^/]+\/juz-amma\.pdf$/.test(pathname)
  );
}

function parseSingleByteRange(value: string | null, size: number) {
  if (!value) return null;

  const match = /^bytes=(\d*)-(\d*)$/i.exec(value.trim());
  if (!match || (!match[1] && !match[2])) return null;

  if (!match[1]) {
    const suffixLength = Number(match[2]);
    if (!Number.isSafeInteger(suffixLength) || suffixLength <= 0) return null;
    const length = Math.min(suffixLength, size);
    return { offset: size - length, length };
  }

  const offset = Number(match[1]);
  const requestedEnd = match[2] ? Number(match[2]) : size - 1;
  if (
    !Number.isSafeInteger(offset) ||
    !Number.isSafeInteger(requestedEnd) ||
    offset < 0 ||
    requestedEnd < offset ||
    offset >= size
  ) {
    return null;
  }

  const end = Math.min(requestedEnd, size - 1);
  return { offset, length: end - offset + 1 };
}

async function readPdfManifest(env: WorkerEnvironment, origin: string) {
  const response = await env.ASSETS.fetch(new Request(new URL(PDF_MANIFEST_PATH, origin)));
  if (!response.ok) return null;
  return (await response.json()) as PdfManifest;
}

function streamPdfRange(
  env: WorkerEnvironment,
  origin: string,
  chunks: PdfChunk[],
  offset: number,
  length: number,
) {
  const requestedEnd = offset + length;
  const selectedChunks = chunks
    .map((chunk) => {
      const chunkEnd = chunk.offset + chunk.size;
      const start = Math.max(offset, chunk.offset);
      const end = Math.min(requestedEnd, chunkEnd);
      return {
        path: chunk.path,
        skip: Math.max(0, start - chunk.offset),
        length: Math.max(0, end - start),
      };
    })
    .filter((chunk) => chunk.length > 0);

  let chunkIndex = 0;
  let reader: ReadableStreamDefaultReader<Uint8Array> | null = null;
  let skipRemaining = 0;
  let chunkBytesRemaining = 0;

  return new ReadableStream<Uint8Array>({
    async pull(controller) {
      try {
        while (true) {
          if (!reader) {
            const chunk = selectedChunks[chunkIndex];
            if (!chunk) {
              controller.close();
              return;
            }

            const response = await env.ASSETS.fetch(new Request(new URL(chunk.path, origin)));
            if (!response.ok || !response.body) {
              throw new Error(`Unable to read PDF asset chunk (${response.status}).`);
            }

            reader = response.body.getReader();
            skipRemaining = chunk.skip;
            chunkBytesRemaining = chunk.length;
          }

          if (skipRemaining > 0) {
            const skipped = await reader.read();
            if (skipped.done) throw new Error('PDF asset chunk ended before the requested byte range.');

            const consumed = Math.min(skipRemaining, skipped.value.length);
            skipRemaining -= consumed;
            if (consumed < skipped.value.length && skipRemaining === 0) {
              const available = skipped.value.subarray(
                consumed,
                Math.min(skipped.value.length, consumed + chunkBytesRemaining),
              );
              controller.enqueue(available);
              chunkBytesRemaining -= available.length;
              if (chunkBytesRemaining === 0) {
                await reader.cancel();
                reader = null;
                chunkIndex += 1;
              }
              return;
            }
            continue;
          }

          const next = await reader.read();
          if (next.done) {
            if (chunkBytesRemaining > 0) {
              throw new Error('PDF asset chunk ended before the requested byte range.');
            }
            reader = null;
            chunkIndex += 1;
            continue;
          }

          const emitted = next.value.subarray(0, Math.min(next.value.length, chunkBytesRemaining));
          controller.enqueue(emitted);
          chunkBytesRemaining -= emitted.length;
          if (chunkBytesRemaining === 0) {
            await reader.cancel();
            reader = null;
            chunkIndex += 1;
          }
          return;
        }
      } catch (error) {
        controller.error(error);
      }
    },
    async cancel(reason) {
      if (reader) await reader.cancel(reason);
    },
  });
}

async function serveLargePdf(
  request: Request,
  env: WorkerEnvironment,
  pathname: string,
  origin: string,
) {
  if (request.method !== 'GET' && request.method !== 'HEAD') {
    return new Response('Method not allowed', {
      status: 405,
      headers: { Allow: 'GET, HEAD' },
    });
  }

  const manifest = await readPdfManifest(env, origin);
  const resource = manifest?.[pathname.slice(1)];
  if (!resource || resource.size <= 0 || resource.chunks.length === 0) {
    return new Response('Resource not found', { status: 404 });
  }

  const requestedRange = request.headers.get('Range');
  const rangeSyntaxValid = Boolean(
    requestedRange && /^bytes=(?:\d+-\d*|-\d+)$/i.test(requestedRange.trim()),
  );
  const byteRange = rangeSyntaxValid
    ? parseSingleByteRange(requestedRange, resource.size)
    : null;
  if (rangeSyntaxValid && !byteRange) {
    return new Response(null, {
      status: 416,
      headers: {
        'Accept-Ranges': 'bytes',
        'Content-Range': `bytes */${resource.size}`,
        'Content-Length': '0',
      },
    });
  }

  const offset = byteRange?.offset ?? 0;
  const length = byteRange?.length ?? resource.size;
  const headers = new Headers({
    'Accept-Ranges': 'bytes',
    'Cache-Control': 'public, max-age=3600, stale-while-revalidate=86400',
    'Content-Length': String(length),
    'Content-Type': 'application/pdf',
  });

  let status = 200;
  if (byteRange) {
    const end = offset + length - 1;
    headers.set('Content-Range', `bytes ${offset}-${end}/${resource.size}`);
    status = 206;
  }

  return new Response(
    request.method === 'HEAD' ? null : streamPdfRange(env, origin, resource.chunks, offset, length),
    { status, headers },
  );
}

export default {
  async fetch(request: Request, env: WorkerEnvironment, context: ExecutionContext) {
    const url = new URL(request.url);

    if (isLargePdfResource(url.pathname)) {
      return serveLargePdf(request, env, url.pathname, url.origin);
    }

    return vinext.fetch(request, env, context);
  },
};
