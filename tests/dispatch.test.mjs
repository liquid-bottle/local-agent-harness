import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import * as fs from 'node:fs';
import { join, dirname, basename, posix, win32 } from 'node:path';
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
  for (const name of ['dispatch.mjs','lib/dispatch.mjs','lib/model-http.mjs','lib/outbound.mjs'])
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
  const policy = join(b,'.harness','outbound.local.json');
  fs.writeFileSync(policy,JSON.stringify({terms:['给出方案']}));
  assert.equal(preview(b).status,2);
  assert.equal(preview(b,'--config',path).status,2);
  assert.equal(preview(a).status,0);
  fs.writeFileSync(policy,'{"terms":');
  assert.equal(preview(b).status,1);
  fs.unlinkSync(policy);
  fs.linkSync(path,policy);
  assert.equal(preview(b).status,1);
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
  const env = {OPENAI_API_KEY:'fake-a', ANTHROPIC_API_KEY:'fake-b'};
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
  assert.deepEqual(requests.map(r => r.key),['Bearer fake-a','Bearer fake-b']);
  assert.ok(requests[1].body.messages[0].content.includes(JSON.stringify(candidate)));
  assert.ok(!JSON.stringify(report).includes('fake-'));
});

function refinement() {
  const s = sample();
  Object.assign(s.task, {kind:'draft',workflow:'refine',checks:['工单编号不变','交付时间保留不确定性']});
  s.task.budget.maxCalls = 3;
  return s;
}
const draft = '工单 007 明天交付。';
const ok = {id:1,status:'pass',evidence:'007'};
const change = {id:2,status:'revise',evidence:'明天交付',fix:'恢复预计时间，不承诺交付。'};
const feedback = (...checks) => JSON.stringify({checks});

test('仅显式 refine 可预留三次，不为次数、单价或复核角色降级', () => {
  const s = refinement();
  const plan = () => planDispatch(s.task,s.config,keys);
  assert.deepEqual(plan().steps.map(x=>x.role),['draft','review','draft']);
  assert.equal(plan().steps[2].condition,'revise');
  const estimate = plan().estimatedUSD;
  s.task.budget.maxUSD = estimate - 0.000001;
  assert.equal(plan().status,'blocked');
  s.task.budget.maxUSD = estimate;
  assert.equal(plan().status,'ready');
  s.task.budget.maxCalls = 2;
  assert.equal(plan().status,'blocked');
  s.task.budget.maxCalls = 3;
  s.task.kind = 'review';
  assert.equal(plan().status,'blocked');
  s.task.workflow = 'auto';
  assert.throws(plan,/预算/);
});

test('有证据才把需要修订的条款带回原作者，产物仍待实际验证', async () => {
  const s = refinement();
  const prompts = [];
  const answers = [draft,feedback(ok,change),'工单 007 预计明天交付。'];
  const result = await run(s,r=>{
    prompts.push(JSON.parse(r.prompt.split('\n').at(-1)));
    return reply(r,{text:answers[prompts.length-1]});
  });
  assert.equal(result.status,'complete');
  assert.equal(result.calls,3);
  assert.equal(result.knownUSD,0.0006);
  assert.equal(result.results[0].id,result.results[2].id);
  assert.notEqual(result.results[0].id,result.results[1].id);
  assert.equal(result.results[1].reviewOf,result.results[0].outputId);
  assert.equal(result.results[2].revisionOf,result.results[0].outputId);
  assert.equal(result.results[2].feedbackFrom,result.results[1].outputId);
  assert.deepEqual(prompts[2].feedback,[change]);
  assert.equal(prompts[2].candidate,draft);
  assert.deepEqual(prompts[2].constraints,s.task.constraints);
  assert.equal(prompts[0].feedback,undefined);
  assert.deepEqual(result.candidate,{step:3,outputId:result.results[2].outputId,needsVerification:true});
});

test('复核全部通过时只用两次。缺证据、错位、伪引用或格式异常都不能触发修订', async () => {
  const pass = {id:2,status:'pass',evidence:'明天交付'};
  const unknown = {id:1,status:'unknown',evidence:'缺原始记录'};
  for (const [review,expected] of [
    [feedback(ok,pass),'complete'],[feedback(unknown,change),'inconclusive'],
    [feedback(ok),'inconclusive'],[feedback(change,ok),'inconclusive'],
    [feedback(ok,{...change,evidence:'不存在的原文'}),'inconclusive'],
    [feedback(ok,{...change,fix:' '}),'inconclusive'],
    [feedback(ok,{...change,command:'额外动作'}),'inconclusive'],
    [feedback(ok,{...change,status:'send'}),'inconclusive'],
    ['同意修改','inconclusive'],['null','inconclusive']
  ]) {
    let calls = 0;
    const result = await run(refinement(),r=>reply(r,{text:calls++ === 0 ? draft : review}));
    assert.equal(result.status,expected);
    assert.equal(calls,2);
    if (expected === 'complete') assert.equal(result.candidate.step,1);
    else assert.equal(result.candidate,undefined);
  }
});

test('复核身份重叠、费用不明、反馈太大或修订作者变化时保留已有结果，不自动重试', async () => {
  for (const [at,overrides,status] of [
    [2,{model:'M0'},'unconfirmed'],[2,{outputTokens:null},'unmetered'],
    [2,{text:feedback(ok,{...change,fix:'修改'.repeat(40000)})},'stopped'],
    [3,{model:'m1'},'unconfirmed'],[3,{outputTokens:101},'overrun']
  ]) {
    let count = 0;
    const result = await run(refinement(),r=>reply(r,{
      text:++count===2 ? feedback(ok,change) : draft, ...(count===at ? overrides : {})
    }));
    assert.equal(result.status,status);
    assert.equal(count,at);
    assert.equal(result.results[0].text,draft);
    assert.equal(result.candidate,undefined);
  }
});

test('条件修订示例离线执行，不与真实任务参数混用', () => {
  const cli = ['scripts/dispatch.mjs','--demo-refine'];
  const opts = {cwd:new URL('../',import.meta.url),encoding:'utf8'};
  const report = JSON.parse(execFileSync(process.execPath,cli,opts));
  assert.equal(report.simulation,true);
  assert.equal(report.candidate.step,3);
  assert.equal(report.status,'complete');
  assert.equal(spawnSync(process.execPath,[...cli,'--task','ignored'],opts).status,1);
});

test('真实请求适配器按作者、复核者、作者顺序回传，只把修订项交回，反馈不触发工具', async t => {
  const {task,config} = refinement();
  task.material = '原始说明：预计明天交付，编号不变。';
  const requests = [];
  const response = [draft,feedback(ok,change),'工单 007 预计明天交付。'];
  t.mock.method(globalThis,'fetch',async (url,options) => {
    const {model,messages,tools} = JSON.parse(options.body);
    assert.equal(tools,undefined);
    assert.equal(messages.length,1);
    requests.push({url,model,authorization:options.headers.Authorization,
      payload:JSON.parse(messages[0].content.split('\n').at(-1))});
    return Response.json({model,usage:{prompt_tokens:100,completion_tokens:50},
      choices:[{finish_reason:'stop',message:{role:'assistant',content:response[requests.length-1]}}]});
  });
  const plan = planDispatch(task,config,keys);
  assert.equal(requests.length,0);
  const report = await runDispatch(task,config,plan.id,{env:keys});
  assert.equal(report.status,'complete');
  assert.deepEqual(requests.map(r=>r.model),['m0','m1','m0']);
  assert.deepEqual(requests.map(r=>r.authorization),['Bearer fake-a','Bearer fake-b','Bearer fake-a']);
  assert.equal(requests[0].url,requests[2].url);
  assert.notEqual(requests[0].url,requests[1].url);
  assert.deepEqual(requests[2].payload.feedback,[change]);
  assert.ok(requests.every(r=>r.payload.material===task.material));
  assert.equal(report.results[2].text,response[2]);
  assert.ok(!JSON.stringify(report).includes('fake-'));
});

test('外发前按原字段和最终提示检查，命中不请求、不回显，配置变化使预览失效',async () => {
  const policy = {terms:['私有代号','rare-item']};
  const paths = [
    ['Z:', 'example', 'sample.txt'].join(win32.sep),
    posix.join('/', 'home', 'example', 'sample.txt'),
    win32.sep.repeat(2) + win32.join('example', 'share', 'sample.txt'),
  ];
  for (const raw of ['私有代号','Ｒare-ITem','私有\u200b代号','sk-'+'z'.repeat(16),
    'password'+'=short',keys.OPENAI_API_KEY,...paths,'https://example.invalid/?'+new URLSearchParams({token:'x'})]) {
    const {task,config} = sample();
    task.material = raw;
    const plan = planDispatch(task,config,keys,policy);
    assert.equal(plan.status,'blocked');
    assert.ok(!JSON.stringify(plan).includes(raw));
    let count = 0;
    await assert.rejects(runDispatch(task,config,'old',{env:keys,policy,invoke:()=>{count++;}}),/外发/);
    assert.equal(count,0);
  }
  const {task,config} = sample();
  const first = planDispatch(task,config,keys,policy);
  assert.equal(first.status,'ready');
  assert.ok(!JSON.stringify(first).includes(policy.terms[0]));
  const replacement = {terms:['其他']};
  await assert.rejects(runDispatch(task,config,first.id,{env:keys,policy:replacement}),/编号/);
  assert.equal(planDispatch(task,config,keys,{terms:['不得调用工具']}).status,'blocked');
  config.models[0].id = task.allow[0] = '私有代号';
  assert.ok(!JSON.stringify(planDispatch(task,config,keys,policy)).includes('私有代号'));
  for (const invalid of [{terms:['']},{terms:null},{terms:['\u200b']},{patterns:[]},null]) {
    assert.throws(()=>planDispatch(task,config,keys,invalid),/外发/);
  }
});

test('候选与可解码的修订项命中时只保留已发生的用量，不外发或回显命中回复',async () => {
  const hidden = '未公开样品';
  for (const index of [0,1,2]) {
    const {task,config} = refinement();
    const policy = {terms:[hidden]};
    const {id} = planDispatch(task,config,keys,policy);
    const answers = [draft,feedback(ok,change),'复核完成'];
    answers[index] = index === 1 ? feedback(ok,{...change,fix:hidden}).replace('未','\\u672a') : hidden;
    const calls = [];
    const result = await runDispatch(task,config,id,{env:keys,policy,invoke:r=>{
      calls.push(r.prompt);
      return reply(r,{text:answers[calls.length-1]});
    }});
    assert.equal(result.status,'blocked');
    assert.equal(calls.length,index+1);
    assert.equal(result.results.at(-1).redacted,true);
    assert.equal(result.results.at(-1).text,undefined);
    assert.equal(result.candidate,undefined);
    assert.equal(result.totalUSD,(index+1)*200/1e6);
    assert.ok(!JSON.stringify(result).includes('公开样品'));
    assert.ok(!calls.some(prompt=>prompt.includes(hidden)));
  }
});

test('异常与实际模型名称不能绕过敏感内容保护，正常术语和示例不受影响',async () => {
  const s = sample();
  // 组件名中的 task 后缀与连字符相邻，不应被认作凭据前缀。
  const component = ['task','management','toolbar'].join('-');
  s.task.material = '比较 HTTP API、token 数量、' + component + ' 和 ' + win32.join('src','core','main') + '。';
  const partial = await run(s,()=>{throw new Error('响应正文');});
  assert.ok(!JSON.stringify(partial).includes('响应正文'));
  const unsafe = await run(s,r=>reply(r,{model:keys.GEMINI_API_KEY,outputTokens:null}));
  assert.equal(unsafe.calls,1);
  assert.equal(unsafe.totalUSD,null);
  assert.ok(!JSON.stringify(unsafe).includes(keys.GEMINI_API_KEY));
  const ready = await run(s,r=>reply(r));
  assert.equal(ready.status,'complete');
  const local = sample();
  for (const model of local.config.models) model.provider='ollama';
  const noKeys = new Proxy({},{get(){ throw new Error('不应查询云服务密钥'); }});
  const plan = planDispatch(local.task,local.config,noKeys);
  assert.equal(plan.status,'ready');
  assert.equal((await runDispatch(local.task,local.config,plan.id,{env:noKeys,invoke:r=>reply(r)})).status,'complete');
});
