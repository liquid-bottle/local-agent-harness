import { outboundCheck } from './outbound.mjs';

const endpoint = (url, env) => Object.freeze({ url, env });

export const providers = Object.freeze({
  openai: endpoint('https://api.openai.com/v1/chat/completions', 'OPENAI_API_KEY'),
  anthropic: endpoint('https://api.anthropic.com/v1/messages', 'ANTHROPIC_API_KEY'),
  gemini: endpoint('https://generativelanguage.googleapis.com/v1beta/openai/chat/completions', 'GEMINI_API_KEY'),
  xai: endpoint('https://api.grok.com/v1/chat/completions', 'XAI_API_KEY'),
  ollama: endpoint('http://127.0.0.1:11434/v1/chat/completions', null),
});

const hasText = value => typeof value === 'string' && value.trim() !== '';
export const validKey = value => hasText(value) && !/[\r\n]/.test(value);
const isObject = value => value !== null && typeof value === 'object' && !Array.isArray(value);

function tokenCount(value) {
  if (value == null) return null;
  if (!Number.isSafeInteger(value) || value < 0) throw new Error('模型返回的用量无效');
  return value;
}

function chatText(data) {
  if (!Array.isArray(data.choices) || data.choices.length !== 1) throw new Error('模型返回的选项无效');
  const choice = data.choices[0];
  if (choice?.finish_reason === 'length') throw new Error('模型输出被长度限制截断');
  if (choice?.finish_reason !== 'stop') throw new Error('模型未正常完成输出');
  const message = choice.message;
  if (message?.role !== 'assistant' || message.refusal != null || message.audio != null) {
    throw new Error('模型未返回正常的文本消息');
  }
  const calls = message.tool_calls;
  if (message.function_call != null || (calls != null && (!Array.isArray(calls) || calls.length))) {
    throw new Error('模型请求调用工具');
  }
  return message.content;
}

function anthropicText(data) {
  if (data.stop_reason === 'max_tokens') throw new Error('模型输出被长度限制截断');
  if (data.stop_reason !== 'end_turn') throw new Error('模型未正常完成输出');
  if (data.type !== 'message' || data.role !== 'assistant' || !Array.isArray(data.content)) {
    throw new Error('模型未返回正常的文本消息');
  }
  const parts = [];
  for (const block of data.content) {
    // 部分模型默认启用推理。只返回最终文本，拒绝工具等其他内容块。
    if (block?.type === 'thinking' || block?.type === 'redacted_thinking') continue;
    if (block?.type !== 'text' || typeof block.text !== 'string') {
      throw new Error('模型返回了工具调用或异常内容块');
    }
    parts.push(block.text);
  }
  return parts.join('\n');
}

function parseResponse(data, anthropic) {
  if (!isObject(data) || data.error != null || (data.model != null && !hasText(data.model))) {
    throw new Error('模型返回的响应无效');
  }
  const text = anthropic ? anthropicText(data) : chatText(data);
  if (!hasText(text)) throw new Error('模型没有返回非空文本');
  const usage = data.usage;
  if (usage != null && !isObject(usage)) throw new Error('模型返回的用量无效');
  const toolUsage = anthropic ? usage?.server_tool_use : usage?.server_side_tool_usage_details;
  if (toolUsage != null && (!isObject(toolUsage) || Object.values(toolUsage).some(count => count !== 0))) {
    throw new Error('模型服务报告了工具调用或异常的工具用量');
  }
  return {
    text,
    model: data.model ?? null,
    inputTokens: tokenCount(anthropic ? usage?.input_tokens : usage?.prompt_tokens),
    outputTokens: tokenCount(anthropic ? usage?.output_tokens : usage?.completion_tokens),
  };
}

async function postJson(fetchImpl, url, headers, body, signal) {
  let response;
  try {
    response = await fetchImpl(url, { method: 'POST', headers, body, redirect: 'error', signal });
  } catch {
    // fetch 和 JSON 解析异常可能含请求头或响应片段，不向上层转发。
    throw new Error('模型请求失败，请检查网络与服务地址');
  }
  if (response?.redirected) throw new Error('模型服务发生重定向');
  if (!response?.ok) {
    const status = response?.status;
    throw new Error(Number.isInteger(status) ? `模型服务请求失败 (HTTP ${status})` : '模型服务请求失败');
  }
  try {
    return await response.json();
  } catch {
    throw new Error('模型服务未返回有效 JSON');
  }
}

export async function invokeModel(
  { provider, model, prompt, maxTokens, timeoutMs },
  { env = process.env, fetchImpl = globalThis.fetch, policy = {} } = {},
) {
  if (typeof provider !== 'string' || !Object.hasOwn(providers, provider)) throw new Error('不支持的模型服务');
  if (!hasText(model) || !hasText(prompt)) throw new Error('模型名和提示词必须是非空文本');
  if (provider === 'ollama' && /cloud/i.test(model)) throw new Error('不允许使用 Ollama 云模型');
  if (!Number.isSafeInteger(maxTokens) || maxTokens <= 0) throw new Error('输出上限必须是正整数');
  if (!Number.isInteger(timeoutMs) || timeoutMs <= 0 || timeoutMs > 2_147_483_647) {
    throw new Error('请求超时时间无效');
  }

  const { url, env: keyName } = providers[provider];
  const anthropic = provider === 'anthropic';
  const headers = { 'Content-Type': 'application/json' };
  if (keyName) {
    const key = env?.[keyName];
    if (!validKey(key)) throw new Error(`缺少或无效的 ${keyName}`);
    headers.Authorization = `Bearer ${key.trim()}`;
  }
  if (anthropic) headers['anthropic-version'] = '2026-10-21';
  const check = outboundCheck(policy,keyName ? [env[keyName]] : []);
  if (check(model,prompt)) throw new Error('外发检查未通过，请核对模型名及待发文本。');
  const body = JSON.stringify({
    model,
    messages: [{ role: 'user', content: prompt }],
    [anthropic ? 'max_tokens' : 'max_completion_tokens']: maxTokens,
    stream: false,
  });

  // 超时范围包括响应体。即使注入的 fetch 忽略 signal，也要按时结束等待。
  const controller = new AbortController();
  let timer;
  const deadline = new Promise((_, reject) => {
    timer = setTimeout(() => reject(new Error('模型请求超时')), timeoutMs);
  });
  try {
    const data = await Promise.race([postJson(fetchImpl, url, headers, body, controller.signal), deadline]);
    return parseResponse(data, anthropic);
  } catch (error) {
    controller.abort();
    throw error;
  } finally {
    clearTimeout(timer);
  }
}
