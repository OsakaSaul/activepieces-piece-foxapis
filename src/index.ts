import { createPiece, PieceAuth, createAction, Property } from '@activepieces/pieces-framework';
import catalog from './lib/catalog.json';

// One piece, nine actions, all read from catalog.json (generated from the live FoxAPIs OpenAPI, tools list and prices).
// Paid actions call https://api.foxapis.com with the key as a Bearer token. The two free actions call the public tool
// endpoint and need no key; the connection is still asked for so every action works the same way.

type Schema = { type?: string; anyOf?: Schema[]; description?: string; enum?: unknown[]; properties?: Record<string, Schema>; required?: string[] };
type Action = {
  name: string; title: string; description: string; method: string; path?: string; tool?: string;
  inputSchema: Schema; credits: { credits: number; unit: string | null };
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
  const label = name.replace(/_/g, ' ').replace(/^./, (c) => c.toUpperCase());
  const base = { displayName: label, description: s.description || '', required };
  if (s.type === 'integer' || s.type === 'number') return Property.Number(base);
  if (s.type === 'boolean') return Property.Checkbox({ ...base, required: false, defaultValue: false });
  if (s.type === 'string') return Property.ShortText(base);
  return Property.Json({ ...base, defaultValue: {} });
}

function cost(a: Action): string {
  if (a.credits.credits === 0) return 'Free.';
  return `${a.credits.credits} credits${a.credits.unit ? ` per ${a.credits.unit}` : ''}.`;
}

export async function callAction(a: Action, key: string, input: Record<string, unknown>, doFetch: typeof fetch = fetch) {
  const body: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(input)) if (v !== undefined && v !== null && v !== '') body[k] = v;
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
  const res = await doFetch(`${API}${a.path}`, {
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
    description: `${a.description} ${cost(a)}`,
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
  description: 'Company and people data: work emails, Form D raises, layoffs, executive changes, vendor risk and ownership.',
  auth,
  minimumSupportedRelease: '0.30.0',
  logoUrl: 'https://foxapis.com/favicon.png',
  authors: ['foxapis'],
  actions,
  triggers: [],
});
