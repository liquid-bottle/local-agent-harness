import assert from 'node:assert/strict';
import test from 'node:test';
import { invokeModel, providers } from '../scripts/lib/model-http.mjs';

const request = {
  provider: 'openai', model: 'alias', prompt: '私有提示词\n第二行', maxTokens: 512, timeoutMs: 1000,
};
const routes = {
  openai: ['https://api.openai.com/v1/chat/completions', 'OPENAI_API_KEY'],
  anthropic: ['https://api.anthropic.com/v1/messages', 'ANTHROPIC_API_KEY'],
  gemini: ['https://generativelanguage.googleapis.com/v1beta/openai/chat/completions', 'GEMINI_API_KEY'],
  xai: ['https://api.grok.com/v1/chat/completions', 'XAI_API_KEY'],
  ollama: ['http://127.0.0.1:11434/v1/chat/completions', null],
};
const env = Object.fromEntries(Object.entries(routes).filter(([, [, name]]) => name)
  .map(([service, [, name]]) => [name, 'mock-' + service]));
const message = { role: 'assistant', content: '  保留缩进\n', refusal: null, tool_calls: [] };
const choice = { finish_reason: 'stop', message };
const chat = { choices: [choice], model: 'resolved', usage: { prompt_tokens: 11, completion_tokens: 8 } };
const claude = {
  type: 'message', role: 'assistant', stop_reason: 'end_turn', model: 'resolved',
  content: [{ type: 'thinking', thinking: '不显示' }, { type: 'text', text: '甲' }, { type: 'text', text: '乙' }],
  usage: { input_tokens: 11, output_tokens: 8 },
};

function reply(data, provider = 'openai') {
  return invokeModel({ ...request, provider }, { env, fetchImpl: async () => Response.json(data) });
}

for (const [provider, [url, key]] of Object.entries(routes)) {
  test(`${provider} 固定地址、认证和输出限制，只发送单条用户文本`, async () => {
    assert.ok(Object.isFrozen(providers));
    assert.ok(Object.isFrozen(providers[provider]));
    assert.deepEqual(providers[provider], { url, env: key });
    const anthropic = provider === 'anthropic';
    const calls = [];
    const result = await invokeModel({
      ...request, provider, url: 'https://example.invalid', tools: ['ignored'], files: ['ignored'],
    }, {
      env: key ? { [key]: 'mock-key', OPENAI_BASE_URL: 'https://example.invalid' }
        : new Proxy({}, { get() { throw new Error('Ollama 不应读取密钥'); } }),
      fetchImpl: async (address, options) => {
        calls.push({ address, options });
        return Response.json(anthropic ? claude : chat);
      },
    });
    assert.equal(calls.length, 1);
    const [{ address, options }] = calls;
    assert.equal(address, url);
    assert.equal(options.method, 'POST');
    assert.equal(options.redirect, 'error');
    assert.ok(options.signal instanceof AbortSignal);
    assert.deepEqual(options.headers, {
      'Content-Type': 'application/json',
      ...(key && { Authorization: 'Bearer mock-key' }),
      ...(anthropic && { 'anthropic-version': '2026-10-21' }),
    });
    assert.deepEqual(JSON.parse(options.body), {
      model: request.model,
      messages: [{ role: 'user', content: request.prompt }],
      [anthropic ? 'max_tokens' : 'max_completion_tokens']: request.maxTokens,
      stream: false,
    });
    assert.deepEqual(result, {
      text: anthropic ? '甲\n乙' : message.content,
      model: 'resolved', inputTokens: 11, outputTokens: 8,
    });
  });
}

test('没有返回模型名或用量时保留 null，实际的零与缺失值分开', async () => {
  assert.deepEqual(await reply({ choices: [choice] }), {
    text: message.content, model: null, inputTokens: null, outputTokens: null,
  });
  assert.deepEqual(await reply({ ...claude, model: null, usage: { input_tokens: 0 } }, 'anthropic'), {
    text: '甲\n乙', model: null, inputTokens: 0, outputTokens: null,
  });
});

test('无效输入、未知服务、明显的云模型和缺失密钥在发起请求前失败', async () => {
  let invoked = false;
  const fetchImpl = () => { invoked = true; };
  for (const changes of [
    { provider: '__proto__' }, { provider: 'constructor' }, { provider: ['openai'] },
    { provider: 'ollama', model: 'my-model:Cloud' }, { provider: 'ollama', model: 'my-model:7b-cloud' },
    { model: ' ' }, { model: {} }, { prompt: '' }, { prompt: [{ type: 'image' }] },
    { maxTokens: -1 }, { maxTokens: 0.1 }, { timeoutMs: 0 }, { timeoutMs: 2 ** 31 },
  ]) {
    await assert.rejects(invokeModel({ ...request, ...changes }, { env, fetchImpl }));
  }
  for (const value of [undefined, '  ', env.OPENAI_API_KEY + '\r\ninvalid']) {
    await assert.rejects(invokeModel(request, { env: { OPENAI_API_KEY: value }, fetchImpl }), /OPENAI_API_KEY/);
  }
  assert.equal(invoked, false);
});

test('拒绝异常响应、截断、工具调用、拒答和空白结果', async () => {
  for (const data of [
    null, [], { ...chat, error: { message: 'error' } }, { ...chat, model: 42 },
    { ...chat, usage: 'invalid' }, { ...chat, usage: { prompt_tokens: -1 } },
    { ...chat, usage: { completion_tokens: 1.1 } }, { choices: [] }, { choices: [choice, choice] },
  ]) await assert.rejects(reply(data));
  for (const reason of [null, undefined, 'tool_calls', 'length', 'content_filter']) {
    await assert.rejects(reply({ choices: [{ ...choice, finish_reason: reason }] }));
  }
  for (const change of [
    { role: 'user' }, { content: null }, { content: ' \t\n' }, { content: ['text'] },
    { tool_calls: [{}] }, { function_call: {} }, { refusal: '拒答' }, { audio: {} },
  ]) {
    await assert.rejects(reply({ choices: [{ ...choice, message: { ...message, ...change } }] }));
  }
  for (const change of [
    { stop_reason: 'max_tokens' }, { stop_reason: 'tool_use' }, { stop_reason: 'refusal' },
    { type: 'error' }, { role: 'user' }, { content: null },
    { content: [] }, { content: [{ type: 'text', text: ' ' }] },
    { content: [...claude.content, { type: 'tool_use' }] },
    { content: [...claude.content, { type: 'server_tool_use' }] },
  ]) await assert.rejects(reply({ ...claude, ...change }, 'anthropic'));
});

test('即使模型正常结束，也拒绝用量中报告的服务端工具调用', async () => {
  await assert.rejects(reply({ ...chat, usage: { server_side_tool_usage_details: { web_search_calls: 1 } } }, 'xai'), /工具/);
  await assert.rejects(reply({ ...claude, usage: { server_tool_use: { web_search_requests: 1 } } }, 'anthropic'), /工具/);
  const data = { ...chat, usage: { ...chat.usage, server_side_tool_usage_details: { web_search_calls: 0 } } };
  assert.equal((await reply(data, 'xai')).text, message.content);
});

test('HTTP 失败时立即终止未读取的响应', async () => {
  let signal;
  const fetchImpl = async (_url, options) => {
    signal = options.signal;
    return new Response('错误内容', { status: 503 });
  };
  await assert.rejects(invokeModel(request, { env, fetchImpl }), /HTTP 503/);
  assert.ok(signal.aborted);
});

test('网络、重定向、HTTP 和 JSON 错误不泄露密钥、提示词或响应内容', async () => {
  const privateData = `${env.OPENAI_API_KEY} ${request.prompt} 私有回包`;
  for (const [fetchImpl, expected] of [
    [async () => { throw new Error(privateData); }, /请求失败/],
    [async () => null, /请求失败/],
    [async () => ({ ok: true, redirected: true, json: () => chat }), /重定向/],
    [async () => Response.redirect('https://example.invalid', 307), /HTTP 307/],
    [async () => new Response(privateData, { status: 429 }), /HTTP 429/],
    [async () => new Response(privateData), /JSON/],
    [async () => Response.json({ error: { message: privateData } }), /响应无效/],
  ]) {
    let calls = 0;
    await assert.rejects(invokeModel(request, { env, fetchImpl: () => { calls++; return fetchImpl(); } }), error => {
      assert.match(error.message, expected);
      assert.ok(!error.stack.includes(env.OPENAI_API_KEY));
      assert.doesNotMatch(error.stack, /私有提示词|私有回包/);
      assert.equal(error.cause, undefined);
      return true;
    });
    assert.equal(calls, 1);
  }
});

test('超时涵盖响应体，终止请求且不重试', { timeout: 1500 }, async () => {
  for (const pendingBody of [false, true]) {
    const signals = [];
    const fetchImpl = (_url, { signal }) => {
      signals.push(signal);
      const pending = new Promise(() => {});
      return pendingBody ? { ok: true, json: () => pending } : pending;
    };
    await assert.rejects(invokeModel({ ...request, timeoutMs: 10 }, { env, fetchImpl }), /超时/);
    assert.equal(signals.length, 1);
    assert.ok(signals[0].aborted);
  }
});

test('实际请求入口也会拦截模型名和提示正文，不把认证头当作材料', async () => {
  let calls=0;
  const options={env,policy:{terms:['试制样本']},fetchImpl:async()=>{calls++;return Response.json(chat);}};
  for(const fields of [{prompt:'试制样本'},{model:'试制样本'},{prompt:env.OPENAI_API_KEY}])
    await assert.rejects(invokeModel({...request,...fields},options),/外发/);
  assert.equal(calls,0);
  await invokeModel(request,options);
  assert.equal(calls,1);
});
