let customYouTubeFetch: typeof fetch | null = null;

export function setYouTubeFetch(fn: typeof fetch | null): void {
  customYouTubeFetch = fn;
}

export function getYouTubeFetch(): typeof fetch {
  return customYouTubeFetch ?? globalThis.fetch;
}

export const youtubeFetch: typeof fetch = ((
  input: RequestInfo | URL,
  init?: RequestInit,
): Promise<Response> => getYouTubeFetch()(input, init)) as typeof fetch;
