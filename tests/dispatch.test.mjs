import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import * as fs from 'node:fs';
import { join, dirname, basename } from 'node:path';
import { tmpdir } from 'node:os';
import { planDispatch, runDispatch } from '../scripts/lib/dispatch.mjs';

const keys = { OPENAI_API_KEY:'fake-a', GEMINI_API_KEY:'fake-b' };
function sample() {
  const task = {goal:'给出方案', constraints:['不改文件'], material:'A', checks:['能验收'],
    kind:'plan', risk:'high', workflow:'auto', allow:['one','two'],
    budget:{maxCalls:2,maxUSD:0.1,maxTokens:100,timeoutMs:1000}};
  const models = ['openai','gemini'].map((provider,i) => ({
    id:task.allow[i],model:'m'+i,provider,roles:['plan','review','code','draft'],
    enabled:true,inputPerMillion:1,outputPerMillion:2
  }));
  return {task, config:{models}};
}
function reply(request, overrides={}) {
  return {model:request.model,text:'answer-' + request.model,inputTokens:100,outputTokens:50,...overrides};
}
function run({task,config}, invoke, id=planDispatch(task,config,keys).id) {
  return runDispatch(task,config,id,{env:keys,invoke});
}

test('不能在两次请求间更换材料、模型或预算', async () => {
  const s = sample();
  s.task.workflow = 'pair';
  const seen = [];
  const pending = run(s,r => { seen.push(r); return reply(r); });
  s.task.budget.maxTokens = 500;
  s.task.material = 'new material';
  s.config.models[1].inputPerMillion = 900000;
  const result = await pending;
  assert.equal(result.status,'complete');
  assert.equal(seen[0].prompt,seen[1].prompt);
  assert.equal(seen[1].maxTokens,100);
  assert.equal(result.plan.budget.maxTokens,100);
  assert.equal(result.totalUSD,0.0004);
});

test('缺少或格式不对的第二份凭据须在第一步前发现', async () => {
  const {task,config} = sample();
  for (const key of ['', ' ', 'key\n', undefined]) {
    const env = {...keys, GEMINI_API_KEY:key};
    const plan = planDispatch(task,config,env);
    assert.equal(plan.status,'blocked');
    let calls = 0;
    await assert.rejects(runDispatch(task,config,plan.id,{env,invoke:()=>{calls++;}}));
    assert.equal(calls,0);
  }
});

test('首个响应无法确认模型时保留用量并停止', async () => {
  const result = await run(sample(),r => reply(r,{model:null}));
  assert.equal(result.status,'unconfirmed');
  assert.equal(result.calls,1);
  assert.equal(result.knownUSD,0.0002);
});

test('按风险、角色和总价选组合，保留唯一可用的审查者', () => {
  const {task,config} = sample();
  config.models[1].roles = ['plan','code'];
  config.models[1].inputPerMillion = 2;
  const plan = () => planDispatch(task,config,keys);
  assert.deepEqual(plan().steps.map(s => s.id),['two','one']);
  task.risk = 'normal';
  assert.equal(plan().mode,'single');
  assert.equal(plan().steps[0].id,'one');
  task.kind = 'code';
  assert.equal(plan().mode,'cross');
  task.kind = 'review';
  task.risk = 'high';
  assert.equal(plan().mode,'pair');
  assert.equal(plan().status,'blocked');
});

test('费用、次数、许可、重复模型和禁用项不允许静默降级', () => {
  for (const change of [
    s => s.task.budget.maxUSD = 0, s => s.task.budget.maxCalls = 1,
    s => s.task.allow = ['one'], s => s.config.models[1].enabled = false,
    s => s.config.models[1].model = 'M0'
  ]) {
    const s=sample();
    change(s);
    assert.equal(planDispatch(s.task,s.config,keys).status,'blocked');
  }
});

test('不同输入、价格或限制不能复用旧的预览编号', async () => {
  for (const change of [
    s => s.task.material = 'B', s => s.config.models[0].outputPerMillion++,
    s => s.task.constraints.push('只读'), s => s.task.budget.maxCalls = 1
  ]) {
    const s = sample();
    const id = planDispatch(s.task,s.config,keys).id;
    change(s);
    let calls = 0;
    await assert.rejects(run(s,() => { calls++; },id));
    assert.equal(calls,0);
  }
});

test('复核绑定原产物，未知用量和超时不能继续扣费', async () => {
  const seen = [];
  const result = await run(sample(),r => { seen.push(r); return reply(r); });
  assert.equal(result.status,'complete');
  assert.match(seen[1].prompt,/answer-m0/);
  assert.equal(result.results[1].reviewOf,result.results[0].outputId);
  assert.equal(result.totalUSD,0.0004);
  const same = await run(sample(),r => reply(r,{model:'alias'}));
  assert.equal(same.status,'unconfirmed');
  for (const invoke of [r=>reply(r,{inputTokens:null}),()=>{ throw new Error('超时'); }]) {
    const partial = await run(sample(),invoke);
    assert.equal(partial.calls,1);
    assert.equal(partial.totalUSD,null);
    assert.notEqual(partial.status,'complete');
  }
});

test('实际用量和超长候选会阻断第二次请求',async () => {
  const over = await run(sample(),r=>reply(r,{outputTokens:101}));
  assert.equal(over.status,'overrun');
  assert.equal(over.calls,1);
  const s = sample();
  s.task.budget.maxUSD = 0.01;
  const stopped = await run(s,r=>reply(r,{text:'x'.repeat(20000)}));
  assert.equal(stopped.status,'stopped');
  assert.equal(stopped.calls,1);
});

test('不接受隐式免费、额外目标地址或任务中的密钥', () => {
  for (const change of [
    s=>s.config.models[0].inputPerMillion = 0, s=>s.config.models[0].url = 'https://example.invalid',
    s=>s.task.apiKey = 'x', s=>s.task.budget.maxUSD = -1, s=>s.task.allow.push('unknown')
  ]) {
    const s=sample();
    change(s);
    assert.throws(()=>planDispatch(s.task,s.config,keys));
  }
});

test('离线演示不依赖宿主机凭据，编号和产物可复核', () => {
  const report = JSON.parse(execFileSync(process.execPath,['scripts/dispatch.mjs','--demo'],{
    cwd:new URL('../',import.meta.url), encoding:'utf8'
  }));
  assert.equal(report.simulation,true);
  assert.equal(report.status,'complete');
  assert.equal(report.results[0].outputId,report.results[1].reviewOf);
});

test('调度预览只使用当前项目的默认模型配置，项目为空时不能回退到工具目录',t=>{
  const parent = fs.realpathSync(tmpdir());
  const dir = fs.mkdtempSync(join(parent,'harness-dispatch-'));
  t.after(()=>{
    const target = fs.realpathSync(dir);
    assert.equal(target,dir);
    assert.equal(dirname(target),parent);
    assert.match(basename(target),/^harness-dispatch-/);
    fs.rmSync(target,{recursive:true,maxRetries:8,retryDelay:100});
  });
  const script = join(dir,'scripts','dispatch.mjs');
  fs.mkdirSync(join(dir,'scripts','lib'),{recursive:true});
  for (const name of ['dispatch.mjs','lib/dispatch.mjs','lib/model-http.mjs'])
    fs.copyFileSync(new URL('../scripts/'+name,import.meta.url),join(dir,'scripts',name));
  const {task,config} = sample();
  const preview = (cwd,...args) => spawnSync(process.execPath,[script,'--task','-',...args],{
    cwd,encoding:'utf8',windowsHide:true,input:JSON.stringify(task)
  });
  const writeConfig = (cwd,label) => {
    const home = join(cwd,'.harness');
    fs.mkdirSync(home,{recursive:true});
    for (const m of config.models) {
      m.provider = 'ollama';
      m.model = label+'-'+m.id;
    }
    const path = join(home,'models.local.json');
    fs.writeFileSync(path,JSON.stringify(config));
    return path;
  };
  writeConfig(dir,'tools');
  const a = join(dir,'项目 甲');
  const b = join(dir,'项目 乙');
  const path = writeConfig(a,'alpha');
  fs.mkdirSync(b);
  assert.equal(preview(b).status,1);
  assert.equal(JSON.parse(preview(a).stdout).steps[0].model,'alpha-one');
  assert.equal(JSON.parse(preview(b,'--config',path).stdout).steps[0].model,'alpha-one');
  writeConfig(b,'beta');
  assert.equal(JSON.parse(preview(b).stdout).steps[0].model,'beta-one');
  assert.equal(JSON.parse(preview(a).stdout).steps[0].model,'alpha-one');
  const c = join(dir,'项目 丙');
  fs.mkdirSync(c);
  try {
    fs.symlinkSync(dirname(path),join(c,'.harness'),'junction');
  } catch (error) {
    if (!['EPERM','EACCES','ENOTSUP'].includes(error.code)) throw error;
    t.diagnostic('当前环境无法创建目录联接，改用非普通配置文件验证');
    fs.mkdirSync(join(c,'.harness','models.local.json'),{recursive:true});
  }
  const blocked = preview(c);
  assert.equal(blocked.status,1);
  assert.match(blocked.stderr,/普通文件/);
});

test('通过真实适配器传递候选文本、隔离凭据、累计两次用量，仅替换网络层', async t => {
  const {task,config} = sample();
  config.models[1].provider = 'anthropic';
  config.models[1].outputPerMillion = 3;
  const env = {OPENAI_API_KEY:'fake-first', ANTHROPIC_API_KEY:'fake-second'};
  const requests = [];
  const candidate = '一行文本\n"普通引号"和中文，保留编号 07';
  t.mock.method(globalThis,'fetch',async (url,options) => {
    const body=JSON.parse(options.body);
    requests.push({url,body,key:options.headers.Authorization});
    if (requests.length === 1) return Response.json({
      model:'first-model', usage:{prompt_tokens:100,completion_tokens:25},
      choices:[{finish_reason:'stop',message:{role:'assistant',content:candidate}}]
    });
    return Response.json({type:'message',role:'assistant',model:'second-model',
      content:[{type:'text',text:'需复查重复行'}],stop_reason:'end_turn',
      usage:{input_tokens:220,output_tokens:30}});
  });
  const plan = planDispatch(task,config,env);
  assert.equal(requests.length,0);
  const report = await runDispatch(task,config,plan.id,{env});
  assert.equal(report.status,'complete');
  assert.equal(report.totalUSD,0.00046);
  assert.equal(report.results[0].outputId,report.results[1].reviewOf);
  assert.deepEqual(requests.map(r => r.key),['Bearer fake-first','Bearer fake-second']);
  assert.ok(requests[1].body.messages[0].content.includes(JSON.stringify(candidate)));
  assert.ok(!JSON.stringify(report).includes('fake-'));
});
