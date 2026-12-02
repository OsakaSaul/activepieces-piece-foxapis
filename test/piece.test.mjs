import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const { foxapis, actions, callAction } = require('../dist/index.js');
const catalog = require('../src/lib/catalog.json');

test('nine actions, at most ten, none called api_request', () => {
  assert.equal(actions.length, 9);
  assert.ok(actions.length <= 10);
  assert.ok(!catalog.actions.some((a) => /api_request/i.test(a.name)));
});

test('piece has the key connection and no steering language in descriptions', () => {
  assert.equal(foxapis.displayName, 'FoxAPIs');
  for (const a of catalog.actions) assert.ok(!/\b(always|you must|ignore previous)\b/i.test(a.description), a.name);
});

test('a paid action posts to the API with the bearer key and drops empty values', async () => {
  let seen;
  const fake = async (url, init) => { seen = { url, init }; return { ok: true, status: 200, text: async () => '{"rows":[]}' }; };
  const a = catalog.actions.find((x) => x.name === 'list_layoffs');
  const out = await callAction(a, 'fxp_live_TEST', { state: 'CA', company: '', min_employees: undefined }, fake);
  assert.equal(seen.url, 'https://api.foxapis.com/v1/layoffs/list');
  assert.equal(seen.init.headers.authorization, 'Bearer fxp_live_TEST');
  assert.deepEqual(JSON.parse(seen.init.body), { state: 'CA' });
  assert.deepEqual(out, { rows: [] });
});

test('a free action goes through the MCP tool call and parses its text', async () => {
  let seen;
  const fake = async (url, init) => { seen = { url, body: JSON.parse(init.body) }; return { ok: true, status: 200, text: async () => JSON.stringify({ result: { content: [{ text: '{"found":true}' }] } }) }; };
  const a = catalog.actions.find((x) => x.name === 'find_warn_notices');
  const out = await callAction(a, 'unused', { employer: 'Acme' }, fake);
  assert.equal(seen.url, 'https://foxapis.com/mcp');
  assert.equal(seen.body.method, 'tools/call');
  assert.equal(seen.body.params.name, 'free_warn_search');
  assert.deepEqual(out, { found: true });
});

test('an API error becomes a step error', async () => {
  const fake = async () => ({ ok: false, status: 402, text: async () => 'not enough credits' });
  const a = catalog.actions.find((x) => x.name === 'find_email');
  await assert.rejects(() => callAction(a, 'k', { domain: 'x.com' }, fake), /FoxAPIs 402: not enough credits/);
});
