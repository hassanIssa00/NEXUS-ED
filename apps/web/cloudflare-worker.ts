import vinext from 'vinext/server/fetch-handler';

type WorkerEnvironment = {
  ASSETS: Fetcher;
  NEXUS_RESOURCES: R2Bucket;
};

function isR2Resource(pathname: string) {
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

export default {
  async fetch(request: Request, env: WorkerEnvironment, context: ExecutionContext) {
    const url = new URL(request.url);

    if (isR2Resource(url.pathname)) {
      if (request.method !== 'GET' && request.method !== 'HEAD') {
        return new Response('Method not allowed', {
          status: 405,
          headers: { Allow: 'GET, HEAD' },
        });
      }

      const requestedRange = request.headers.get('Range');
      const rangeSyntaxValid = Boolean(
        requestedRange && /^bytes=(?:\d+-\d*|-\d+)$/i.test(requestedRange.trim()),
      );
      const object = await env.NEXUS_RESOURCES.get(
        url.pathname.slice(1),
        rangeSyntaxValid ? { range: request.headers } : undefined,
      );
      if (!object) return new Response('Resource not found', { status: 404 });

      const byteRange = rangeSyntaxValid
        ? parseSingleByteRange(requestedRange, object.size)
        : null;
      if (rangeSyntaxValid && !byteRange) {
        return new Response(null, {
          status: 416,
          headers: {
            'Accept-Ranges': 'bytes',
            'Content-Range': `bytes */${object.size}`,
            'Content-Length': '0',
          },
        });
      }

      const headers = new Headers();
      object.writeHttpMetadata(headers);
      headers.set('Content-Type', 'application/pdf');
      headers.set('Cache-Control', 'public, max-age=86400, stale-while-revalidate=604800');
      headers.set('ETag', object.httpEtag);
      headers.set('Accept-Ranges', 'bytes');

      let status = 200;
      if (byteRange) {
        const end = byteRange.offset + byteRange.length - 1;
        headers.set('Content-Length', String(byteRange.length));
        headers.set('Content-Range', `bytes ${byteRange.offset}-${end}/${object.size}`);
        status = 206;
      } else {
        headers.set('Content-Length', String(object.size));
      }

      return new Response(request.method === 'HEAD' ? null : object.body, {
        status,
        headers,
      });
    }

    return vinext.fetch(request, env, context);
  },
};
