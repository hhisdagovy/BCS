import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import { z } from 'zod';
import { captureSignalSource, normalizeSignalId } from '../../assets/js/pages/trade-desk-signal-source.mjs';

// Fixture-only staging entry point. No env, network listener, database,
// production credentials, member records, or tools that modify anything.
const fixtures = [
    { id: '10000000-0000-4000-8000-000000000001', stock: 'SPY', contractType: 'Call',
      timestamp: '2026-12-04T15:00:00Z', expiration: '2026-12-04', strike: 600,
      price: 601, playTp1: 604, playStop: 598, entryPremiumReal: 2.5 },
    { id: '10000000-0000-4000-8000-000000000002', stock: 'AAPL', contractType: 'Put',
      timestamp: '2026-12-04T16:00:00Z', expiration: '2026-12-11', strike: 200,
      price: 199 }
];
const permittedTickers = new Set(['SPY']);
const server = new McpServer({ name: 'bcs-fixture-staging', version: '0.1.0' });
server.registerTool('get_signal', {
    description: 'Read a synthetic signal from the isolated BCS staging fixture. Not live market data.',
    inputSchema: { signalId: z.string().refine(id => normalizeSignalId(id) !== null, 'Expected a signal UUID') },
    annotations: { readOnlyHint: true, destructiveHint: false, openWorldHint: false }
}, ({signalId}) => {
    const row = fixtures.find(item => item.id === normalizeSignalId(signalId) && permittedTickers.has(item.stock));
    if (!row) return { isError: true, content: [{type: 'text', text: 'Signal unavailable.'}] };
    const { capturedAt, ...signal } = captureSignalSource(row);
    const result = { environment: 'synthetic-staging', signal };
    return { structuredContent: result, content: [{ type: 'text', text: JSON.stringify(result) }] };
});
await server.connect(new StdioServerTransport());
