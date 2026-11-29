import type { AuditCategory, AuditErrorCode, AuditStrategy, AuditStreamEvent } from '../types/audit';

export class AuditRequestError extends Error {
  code: AuditErrorCode;
  status?: number;

  constructor(message: string, code: AuditErrorCode = 'server_error', status?: number) {
    super(message);
    this.name = 'AuditRequestError';
    this.code = code;
    this.status = status;
  }
}

export function createNdjsonParser(onEvent: (event: AuditStreamEvent) => void) {
  let buffer = '';

  const processLine = (line: string) => {
    const trimmed = line.trim();
    if (!trimmed) return;
    const parsed = JSON.parse(trimmed) as AuditStreamEvent;
    if (parsed && typeof parsed === 'object' && 'type' in parsed) {
      onEvent(parsed);
    }
  };

  return {
    push(chunk: string) {
      buffer += chunk;
      let newlineIdx = buffer.indexOf('\n');
      while (newlineIdx !== -1) {
        const line = buffer.slice(0, newlineIdx);
        buffer = buffer.slice(newlineIdx + 1);
        processLine(line);
        newlineIdx = buffer.indexOf('\n');
      }
    },
    flush() {
      if (buffer.trim()) {
        processLine(buffer);
      }
      buffer = '';
    },
  };
}

export interface RunAuditStreamOptions {
  url: string;
  category: AuditCategory;
  strategy: AuditStrategy;
  forceRefresh?: boolean;
  onEvent: (event: AuditStreamEvent) => void;
  signal?: AbortSignal;
}

export async function runAuditStream({
  url,
  category,
  strategy,
  forceRefresh,
  onEvent,
  signal,
}: RunAuditStreamOptions): Promise<void> {
  const response = await fetch('/api/audit/analyze', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Accept: 'application/x-ndjson',
    },
    body: JSON.stringify({ url, category, strategy, ...(forceRefresh ? { forceRefresh: true } : {}) }),
    signal,
  });

  if (!response.ok) {
    let payload: { error?: string; code?: AuditErrorCode } = {};
    try {
      payload = (await response.json()) as { error?: string; code?: AuditErrorCode };
    } catch {
      // keep default
    }
    throw new AuditRequestError(
      payload.error || 'Gagal menjalankan audit teknis.',
      payload.code || 'server_error',
      response.status,
    );
  }

  const contentType = response.headers.get('content-type') || '';
  if (contentType.includes('application/json')) {
    const report = await response.json();
    onEvent({ type: 'report', report });
    return;
  }

  if (!response.body) {
    throw new AuditRequestError('Streaming tidak didukung browser.', 'server_error');
  }

  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  const parser = createNdjsonParser(onEvent);

  try {
    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      if (value) {
        parser.push(decoder.decode(value, { stream: true }));
      }
    }
    const tail = decoder.decode();
    if (tail) parser.push(tail);
    parser.flush();
  } finally {
    reader.releaseLock();
  }
}
