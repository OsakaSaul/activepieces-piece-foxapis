import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const { foxapis, actions, callAction, describe } = require('../dist/index.js');
const catalog = require('../src/lib/catalog.json');

test('fifteen actions with unique names, none a raw request', () => {
  assert.equal(actions.length, 15);
  assert.equal(new Set(catalog.actions.map((a) => a.name)).size, 15);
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

const DISCLAIMER = 'FoxAPIs proprietary research. Not intended to be the sole basis for hiring, credit or tenancy decisions.';
const byName = (n) => catalog.actions.find((a) => a.name === n);
const ok = (seen) => async (url, init) => { seen.url = url; seen.init = init; return { ok: true, status: 200, text: async () => '{}' }; };

test('people and company checks carry the disclaimer; no credit counts or dollar prices', () => {
  for (const n of ['enrich_person', 'check_vendor_risk', 'vet_person', 'candidate_compare', 'compare_people', 'get_dossier', 'get_job_result']) assert.ok(describe(byName(n)).endsWith(DISCLAIMER), n);
  for (const a of catalog.actions) assert.ok(!/\d+ credits|\$\d/i.test(describe(a)), a.name);
});

test('a name list is sent as objects, and one name is refused', async () => {
  const seen = {};
  await callAction(byName('compare_people'), 'k', { subjects: ['A Person', ' B Person ', ''] }, ok(seen));
  assert.deepEqual(JSON.parse(seen.init.body), { subjects: [{ name: 'A Person' }, { name: 'B Person' }] });
  await assert.rejects(() => callAction(byName('candidate_compare'), 'k', { candidates: ['Only One'] }, ok({})), /at least two names/);
});

test('a job is read with GET and a bad ID is refused before any call', async () => {
  const seen = {};
  await callAction(byName('get_job_result'), 'k', { job_id: '4ce60a77-55a0-4cbc-87de-25d2b4cd9019' }, ok(seen));
  assert.equal(seen.url, 'https://api.foxapis.com/v1/jobs/4ce60a77-55a0-4cbc-87de-25d2b4cd9019');
  assert.equal(seen.init.method, 'GET');
  await assert.rejects(() => callAction(byName('get_job_result'), 'k', { job_id: '../prices' }, ok({})), /not a job ID/);
});
