/**
 * Small self-check for the Outline MCP parser and chat tool loop.
 * No Outline instance or model provider is needed.
 */
import assert from 'node:assert/strict'
import { createServer, type IncomingMessage, type ServerResponse } from 'node:http'
import test from 'node:test'
import { runChatTurn, type ChatMessage, type LlmService, type StreamChunk } from './src/chat-host.ts'

function sse(response: ServerResponse, payload: unknown): void {
  response.writeHead(200, { 'content-type': 'text/event-stream' })
  response.end(`event: message\ndata: ${JSON.stringify(payload)}\n\n`)
}

async function readBody(request: IncomingMessage): Promise<Record<string, unknown>> {
  const chunks: Buffer[] = []
  for await (const chunk of request) chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk))
  return JSON.parse(Buffer.concat(chunks).toString('utf8')) as Record<string, unknown>
}

test('Outline MCP tools run through the chat tool loop', async () => {
  const requests: Record<string, unknown>[] = []
  const server = createServer(async (request, response) => {
    if (request.headers.authorization !== 'Bearer test-key') {
      response.writeHead(401).end()
      return
    }
    const body = await readBody(request)
    requests.push(body)
    if (body.method === 'tools/list') {
      sse(response, {
        jsonrpc: '2.0',
        id: body.id,
        result: {
          tools: [
            {
              name: 'create_collection',
              description: 'Create a collection',
              inputSchema: {
                $schema: 'https://json-schema.org/draft/2020-12/schema',
                type: 'object',
                properties: { name: { type: 'string' } },
                required: ['name'],
              },
            },
            { name: 'delete_collection', inputSchema: { type: 'object' } },
          ],
        },
      })
      return
    }
    if (body.method === 'tools/call') {
      const params = body.params as { name: string; arguments: Record<string, unknown> }
      assert.equal(params.name, 'create_collection')
      assert.deepEqual(params.arguments, { name: 'Notes' })
      sse(response, {
        jsonrpc: '2.0',
        id: body.id,
        result: { content: [{ type: 'text', text: '{"success":true,"id":"c1"}' }] },
      })
      return
    }
    response.writeHead(400).end()
  })
  await new Promise<void>(resolve => server.listen(0, '127.0.0.1', resolve))
  const address = server.address()
  assert(address !== null && typeof address === 'object')
  const baseUrl = `http://127.0.0.1:${address.port}`

  let streamCalls = 0
  const llm: LlmService = {
    async *stream(options): AsyncIterable<StreamChunk> {
      streamCalls++
      assert.equal(options.provider, 'test-provider')
      assert.equal(options.model, 'test-model')
      assert(options.tools?.some(tool => tool.name === 'create_collection'))
      assert(!options.tools?.some(tool => tool.name === 'delete_collection'))
      const createTool = options.tools?.find(tool => tool.name === 'create_collection')
      assert.equal(createTool?.parameters.$schema, undefined)
      if (streamCalls === 1) {
        assert.equal(options.messages.at(-1)?.role, 'user')
        yield { type: 'tool-call-delta', index: 0, id: 'call-1', name: 'create_collection', argumentsDelta: '{"name":' }
        yield { type: 'tool-call-delta', index: 0, id: 'call-1', argumentsDelta: '"Notes"}' }
        yield {
          type: 'block-end',
          index: 0,
          block: { type: 'tool-call', id: 'call-1', name: 'create_collection', arguments: '{"name":"Notes"}' },
        }
        yield { type: 'finish', reason: { kind: 'tool-calls' } }
      } else {
        const tool = options.messages.at(-1)
        assert.equal(tool?.role, 'tool')
        assert.equal(tool?.toolCallId, 'call-1')
        assert.equal(tool?.isError, undefined)
        assert.equal(tool?.content[0]?.type === 'text' ? tool.content[0].text : '', '{"success":true,"id":"c1"}')
        yield { type: 'text-delta', index: 0, text: 'Created the Notes collection.' }
        yield { type: 'finish', reason: { kind: 'stop' } }
      }
    },
  }

  try {
    const result = await runChatTurn(
      { baseUrl, apiKey: 'test-key', provider: 'test-provider', model: 'test-model', llm },
      [] as ChatMessage[],
      'Create a Notes collection',
      new AbortController().signal,
    )
    assert.equal(result.reply, 'Created the Notes collection.')
    assert.deepEqual(result.actions, [{ name: 'create_collection', ok: true }])
    assert.equal(streamCalls, 2)
    assert.equal(requests.filter(request => request.method === 'tools/list').length, 1)
    assert.equal(requests.filter(request => request.method === 'tools/call').length, 1)
  } finally {
    await new Promise<void>(resolve => server.close(() => resolve()))
  }
})

test('an MCP tool failure is fed back to the model as an error', async () => {
  const server = createServer(async (request, response) => {
    const body = await readBody(request)
    if (body.method === 'tools/list') {
      sse(response, {
        jsonrpc: '2.0',
        id: body.id,
        result: { tools: [{ name: 'fetch', inputSchema: { type: 'object' } }] },
      })
      return
    }
    sse(response, {
      jsonrpc: '2.0',
      id: body.id,
      result: { isError: true, content: [{ type: 'text', text: 'Document not found' }] },
    })
  })
  await new Promise<void>(resolve => server.listen(0, '127.0.0.1', resolve))
  const address = server.address()
  assert(address !== null && typeof address === 'object')
  let streamCalls = 0
  const llm: LlmService = {
    async *stream(options): AsyncIterable<StreamChunk> {
      streamCalls++
      if (streamCalls === 1) {
        yield {
          type: 'block-end',
          index: 0,
          block: { type: 'tool-call', id: 'call-2', name: 'fetch', arguments: '{"id":"missing"}' },
        }
        yield { type: 'finish', reason: { kind: 'tool-calls' } }
      } else {
        const tool = options.messages.at(-1)
        assert.equal(tool?.role, 'tool')
        assert.equal(tool?.isError, true)
        yield { type: 'text-delta', index: 0, text: 'I could not find it.' }
        yield { type: 'finish', reason: { kind: 'stop' } }
      }
    },
  }
  try {
    const result = await runChatTurn(
      {
        baseUrl: `http://127.0.0.1:${address.port}`,
        apiKey: 'test-key',
        provider: 'test-provider',
        model: 'test-model',
        llm,
      },
      [],
      'Fetch the missing document',
      new AbortController().signal,
    )
    assert.equal(result.reply, 'I could not find it.')
    assert.deepEqual(result.actions, [{ name: 'fetch', ok: false }])
  } finally {
    await new Promise<void>(resolve => server.close(() => resolve()))
  }
})
