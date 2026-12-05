import { createPiece, PieceAuth, createAction, Property } from '@activepieces/pieces-framework';
import catalog from './lib/catalog.json';

// One piece; every action is described in lib/catalog.json (fields taken from the live FoxAPIs openapi.json).
// Actions call https://api.foxapis.com with the key as a Bearer token. The two free searches call the public tool
// endpoint and need no key; the connection is still asked for so every action works the same way.

type Schema = { type?: string; anyOf?: Schema[]; description?: string; enum?: unknown[]; properties?: Record<string, Schema>; required?: string[] };
type Action = {
  name: string; title: string; description: string; method: string; path?: string; tool?: string;
  inputSchema: Schema; free: boolean; disclaimer?: string;
};

const API = (catalog as { api: string }).api;
const MCP = (catalog as { mcp: string }).mcp;

export const auth = PieceAuth.SecretText({
  displayName: 'FoxAPIs key',
  description: 'Starts with fxp_live_. Get a free key at https://foxapis.com/trial',
  required: true,
});

function propFor(name: string, s0: Schema, required: boolean) {
  // a field that may be a string or null is shown as the string
  const s: Schema = s0.type ? s0 : { ...s0, type: (s0.anyOf || []).map((x) => x.type).find((t) => t && t !== 'null') };
  const label = name.replace(/([a-z])([A-Z])/g, '$1 $2').replace(/_/g, ' ').toLowerCase().replace(/^./, (c) => c.toUpperCase())
    .replace(/\b(url|ein|cik|id|sec)\b/gi, (w) => w.toUpperCase()).replace('Linkedin', 'LinkedIn').replace('Subjects', 'People');
  const base = { displayName: label, description: s.description || '', required };
  if (s.type === 'names') return Property.Array(base);   // a list of names, sent as [{ name }]
  if (s.type === 'integer' || s.type === 'number') return Property.Number(base);
  if (s.type === 'boolean') return Property.Checkbox({ ...base, required: false, defaultValue: false });
  if (s.type === 'string') return Property.ShortText(base);
  return Property.Json({ ...base, defaultValue: {} });
}

export function describe(a: Action): string {
  const price = a.free ? 'Free.' : 'Same credits as calling FoxAPIs directly. Pricing: https://foxapis.com/pricing';
  return [a.description.replace(/\s*Free, no key\.$/, ''), price, a.disclaimer].filter(Boolean).join(' ');
}

export async function callAction(a: Action, key: string, input: Record<string, unknown>, doFetch: typeof fetch = fetch) {
  const body: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(input)) if (v !== undefined && v !== null && v !== '') body[k] = v;
  for (const [k, s] of Object.entries(a.inputSchema.properties || {})) {
    if (s.type !== 'names') continue;
    const names = (Array.isArray(body[k]) ? (body[k] as unknown[]) : []).map((n) => String(n).trim()).filter(Boolean);
    if (names.length < 2) throw new Error('FoxAPIs: give at least two names.');
    body[k] = names.map((name) => ({ name }));
  }
  if (a.method === 'MCP') {
    const res = await doFetch(MCP, {
      method: 'POST',
      headers: { 'content-type': 'application/json', accept: 'application/json, text/event-stream' },
      body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name: a.tool, arguments: body } }),
    });
    const text = await res.text();
    if (!res.ok) throw new Error(`FoxAPIs ${res.status}: ${text.slice(0, 300)}`);
    const line = text.startsWith('{') ? text : (text.split('\n').find((l) => l.startsWith('data:')) || '').slice(5);
    const out = JSON.parse(line);
    if (out.error) throw new Error(`FoxAPIs: ${out.error.message}`);
    const first = out.result?.content?.[0]?.text;
    try { return first ? JSON.parse(first) : out.result; } catch { return { text: first }; }
  }
  let url = `${API}${a.path}`;
  if (a.method === 'GET') {   // reading an earlier job: the ID goes in the address, nothing is sent
    const id = String(body.job_id || '').trim();
    if (!/^[A-Za-z0-9_-]{6,80}$/.test(id)) throw new Error('FoxAPIs: that is not a job ID.');
    url = url.replace('{job_id}', id);
  }
  const res = await doFetch(url, a.method === 'GET' ? { method: 'GET', headers: { authorization: `Bearer ${key}` } } : {
    method: 'POST',
    headers: { 'content-type': 'application/json', authorization: `Bearer ${key}` },
    body: JSON.stringify(body),
  });
  const text = await res.text();
  if (!res.ok) throw new Error(`FoxAPIs ${res.status}: ${text.slice(0, 300)}`);   // an API error is a step error
  return JSON.parse(text);
}

export const actions = (catalog as unknown as { actions: Action[] }).actions.map((a) =>
  createAction({
    name: a.name,
    displayName: a.title,
    description: describe(a),
    auth,
    props: Object.fromEntries(
      Object.entries(a.inputSchema.properties || {}).map(([k, s]) => [k, propFor(k, s, (a.inputSchema.required || []).includes(k))]),
    ),
    async run(context) {
      return callAction(a, (context.auth as unknown as { secret_text?: string }).secret_text || (context.auth as unknown as string), context.propsValue as Record<string, unknown>);
    },
  }),
);

export const foxapis = createPiece({
  displayName: 'FoxAPIs',
  description: 'Background check and due diligence on people and companies, SEC Form D raises, WARN layoff notices, executive changes, vendor risk, ownership and work emails.',
  auth,
  minimumSupportedRelease: '0.30.0',
  logoUrl: 'https://foxapis.com/brand/fox-head-square-512.png',
  authors: ['foxapis'],
  actions,
  triggers: [],
});
