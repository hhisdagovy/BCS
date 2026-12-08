import { test } from 'node:test';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js';

test('a real MCP client discovers and reads only the entitled staging signal', async t => {
    const transport = new StdioClientTransport({
        command: process.execPath,
        args: [fileURLToPath(new URL('./server.mjs', import.meta.url))]
    });
    const client = new Client({ name: 'bcs-staging-test', version: '0.1.0' });
    t.after(() => client.close());
    await client.connect(transport);
    const { tools } = await client.listTools();
    assert.deepEqual(tools.map(tool => tool.name), ['get_signal']);
    assert.equal(tools[0].annotations.readOnlyHint, true);
    const read = signalId => client.callTool({name: 'get_signal', arguments: {signalId}});
    const allowed = await read('10000000-0000-4000-8000-000000000001');
    assert.equal(allowed.structuredContent.environment, 'synthetic-staging');
    assert.equal(allowed.structuredContent.signal.ticker, 'SPY');
    assert.equal(allowed.structuredContent.signal.recordedEntryPremium, 2.5);
    assert.ok(!('capturedAt' in allowed.structuredContent.signal));
    const blocked = await read('10000000-0000-4000-8000-000000000002');
    const missing = await read('10000000-0000-4000-8000-000000000099');
    assert.equal(blocked.isError, true);
    assert.deepEqual(blocked.content, missing.content);
    await assert.rejects(async () => {
        const result = await read('not-a-uuid');
        if (result.isError) throw new Error('Rejected input');
    });
});
