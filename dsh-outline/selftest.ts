/**
 * Small self-check for the Outline chat engine. No model provider, web
 * provider, or Outline instance is needed.
 */
import assert from 'node:assert/strict'
import { createServer } from 'node:http'
import test from 'node:test'
import {
  runChatTurn,
  type LlmService,
  type StreamChunk,
  type WebService,
} from './src/chat-host.ts'

test('the chat exposes web_search and web_fetch when configured', async () => {
  let calls = 0
  const llm: LlmService = {
    async *stream(options): AsyncIterable<StreamChunk> {
      calls++
      assert.deepEqual(options.tools?.map(tool => tool.name), ['web_search', 'web_fetch'])
      if (calls === 1) {
        assert.equal(options.messages.at(-1)?.role, 'user')
        yield {
          type: 'tool-call-delta',
          index: 0,
          id: 'call-1',
          name: 'web_search',
          argumentsDelta: '{"query":"news"}',
        }
        yield {
          type: 'block-end',
          index: 0,
          block: { type: 'tool-call', id: 'call-1', name: 'web_search', arguments: '{"query":"news"}' },
        }
        yield { type: 'finish', reason: { kind: 'tool-calls' } }
      } else {
        const tool = options.messages.at(-1)
        assert.equal(tool?.role, 'tool')
        const text = tool?.content[0]?.type === 'text' ? tool.content[0].text : ''
        assert(text.includes('https://example.com'))
        assert(text.includes('Example snippet'))
        yield { type: 'text-delta', index: 0, text: 'News summary.' }
        yield { type: 'finish', reason: { kind: 'stop' } }
      }
    },
  }
  const web: WebService = {
    async search(request) {
      assert.deepEqual(request, { query: 'news' })
      return {
        content: 'Latest news',
        sources: [{ url: 'https://example.com', title: 'Example', snippet: 'Example snippet' }],
        truncated: false,
      }
    },
    async fetch() {
      throw new Error('web_fetch should not run in this test')
    },
  }

  const result = await runChatTurn(
    { provider: 'test-provider', model: 'test-model', llm, web },
    [],
    'What is new?',
    new AbortController().signal,
  )
  assert.equal(result.reply, 'News summary.')
  assert.deepEqual(result.actions, [{ name: 'web_search', ok: true }])
  assert.equal(result.changed, false)
  assert.equal(calls, 2)
})

test('all Outline MCP tools reach the chat engine', async () => {
  const requests: Array<Record<string, unknown>> = []
  const server = createServer(async (request, response) => {
    if (request.headers.authorization !== 'Bearer test-key') {
      response.writeHead(401).end()
      return
    }
    const chunks: Buffer[] = []
    for await (const chunk of request) chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk))
    const body = JSON.parse(Buffer.concat(chunks).toString('utf8')) as Record<string, unknown>
    requests.push(body)
    response.writeHead(200, { 'content-type': 'application/json' })
    if (body.method === 'tools/list') {
      response.end(JSON.stringify({
        jsonrpc: '2.0',
        id: body.id,
        result: {
          tools: [
            { name: 'search_documents', description: 'Find documents', inputSchema: { type: 'object' } },
            {
              name: 'update_document',
              description: 'Update a document',
              inputSchema: {
                type: 'object',
                properties: { id: { type: 'string' }, text: { type: 'string' } },
              },
            },
            { name: 'delete_document', description: 'Delete a document', inputSchema: { type: 'object' } },
            { name: 'create_attachment', description: 'Attach a file', inputSchema: { type: 'object' } },
          ],
        },
      }))
      return
    }
    assert.equal(body.method, 'tools/call')
    const params = body.params as { name: string; arguments: Record<string, unknown> }
    assert.equal(params.name, 'update_document')
    assert.deepEqual(params.arguments, { id: 'doc-1', text: 'New body' })
    response.end(JSON.stringify({
      jsonrpc: '2.0',
      id: body.id,
      result: { content: [{ type: 'text', text: '{"success":true}' }] },
    }))
  })
  await new Promise<void>(resolve => server.listen(0, '127.0.0.1', resolve))
  const address = server.address()
  assert(address !== null && typeof address === 'object')
  const baseUrl = `http://127.0.0.1:${address.port}`

  let calls = 0
  const llm: LlmService = {
    async *stream(options): AsyncIterable<StreamChunk> {
      calls++
      const names = options.tools?.map(tool => tool.name) ?? []
      assert(names.includes('search_documents'))
      assert(names.includes('update_document'))
      assert(names.includes('delete_document'))
      assert(names.includes('create_attachment'))
      if (calls === 1) {
        yield {
          type: 'tool-call-delta',
          index: 0,
          id: 'call-1',
          name: 'update_document',
          argumentsDelta: '{"id":"doc-1","text":"New body"}',
        }
        yield {
          type: 'block-end',
          index: 0,
          block: {
            type: 'tool-call',
            id: 'call-1',
            name: 'update_document',
            arguments: '{"id":"doc-1","text":"New body"}',
          },
        }
        yield { type: 'finish', reason: { kind: 'tool-calls' } }
      } else {
        const tool = options.messages.at(-1)
        assert.equal(tool?.role, 'tool')
        const text = tool?.content[0]?.type === 'text' ? tool.content[0].text : ''
        assert(text.includes('"success":true'))
        yield { type: 'text-delta', index: 0, text: 'Updated the document.' }
        yield { type: 'finish', reason: { kind: 'stop' } }
      }
    },
  }

  try {
    const result = await runChatTurn(
      { baseUrl, apiKey: 'test-key', provider: 'test-provider', model: 'test-model', llm },
      [],
      'Update doc-1',
      new AbortController().signal,
    )
    assert.equal(result.reply, 'Updated the document.')
    assert.deepEqual(result.actions, [{ name: 'update_document', ok: true }])
    assert.equal(result.changed, true)
    assert.equal(calls, 2)
    assert.equal(requests.filter(request => request.method === 'tools/list').length, 1)
    assert.equal(requests.filter(request => request.method === 'tools/call').length, 1)
  } finally {
    await new Promise<void>(resolve => server.close(() => resolve()))
  }
})

test('without a web service the chat still answers with no tools', async () => {
  const llm: LlmService = {
    async *stream(options): AsyncIterable<StreamChunk> {
      assert.equal(options.tools, undefined)
      yield { type: 'text-delta', index: 0, text: 'Plain reply.' }
      yield { type: 'finish', reason: { kind: 'stop' } }
    },
  }

  const result = await runChatTurn(
    { provider: 'test-provider', model: 'test-model', llm },
    [],
    'Hello',
    new AbortController().signal,
  )
  assert.equal(result.reply, 'Plain reply.')
  assert.deepEqual(result.actions, [])
  assert.equal(result.changed, false)
})
