import test from 'node:test';
import assert from 'node:assert/strict';
import { createNdjsonParser } from './auditStream.ts';
import type { AuditStreamEvent } from '../types/audit.ts';

test('NDJSON parser handles split chunks, multiple lines per chunk, and trailing data on flush', () => {
  const events: AuditStreamEvent[] = [];
  const parser = createNdjsonParser((event) => events.push(event));

  parser.push('{"type":"step","step":"resolve","status":"running"}\n{"type":"st');
  parser.push('ep","step":"resolve","status":"done"}\n\n{"type":"ping"}\n');
  assert.equal(events.length, 3);
  assert.deepEqual(events[0], { type: 'step', step: 'resolve', status: 'running' });
  assert.deepEqual(events[1], { type: 'step', step: 'resolve', status: 'done' });
  assert.deepEqual(events[2], { type: 'ping' });

  parser.push('{"type":"step","step":"save","status":"done"}');
  assert.equal(events.length, 3);
  parser.flush();
  assert.equal(events.length, 4);
  assert.deepEqual(events[3], { type: 'step', step: 'save', status: 'done' });
});
