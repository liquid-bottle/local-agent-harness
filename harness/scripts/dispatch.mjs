import { lstatSync, readFileSync, realpathSync } from 'node:fs';
import { relative, resolve } from 'node:path';
import { parseArgs } from 'node:util';
import { readOutboundPolicy } from './lib/outbound.mjs';
import { planDispatch, runDispatch } from './lib/dispatch.mjs';

function readJson(path, label) {
  try {
    return JSON.parse(readFileSync(path, 'utf8').replace(/^\uFEFF/, ''));
  } catch {
    throw new Error(label + '无法读取或 JSON 无效');
  }
}

function readConfig(path) {
  // 缺省配置属于调用项目。指定 --config 时同样拒绝链接和特殊文件。
  const file = resolve(path ?? '.harness/models.local.json');
  const info = lstatSync(file,{throwIfNoEntry:false});
  if (!info) throw new Error('未找到模型配置，请在当前项目配置 .harness/models.local.json 或指定 --config。');
  if (!info.isFile() || info.nlink !== 1 || relative(file,realpathSync(file)) !== '') {
    throw new Error('模型配置必须是普通文件，不能经过链接或目录联接。');
  }
  return readJson(file,'模型配置');
}

async function demo(refine) {
  const task = readJson(new URL('../examples/report.task.json', import.meta.url), '示例');
  const config = readJson(new URL('../examples/models.example.json', import.meta.url), '示例');
  config.models.forEach((m,i) => { m.enabled = true; m.model = 'demo-' + (i+1); });
  if (refine) {
    task.workflow = 'refine';
    task.budget.maxCalls = 3;
  }
  const env = {};
  const plan = planDispatch(task, config, env);
  const invoke = async ({model,prompt}) => {
    const {candidate, feedback} = JSON.parse(prompt.split('\n').at(-1));
    let text = '先只核对总行数，都是三行就认定没有缺失。';
    if (model === 'demo-2') {
      if (!candidate?.includes('只核对总行数')) throw new Error('未收到待复核文本');
      text = refine ? JSON.stringify({checks:[
        {id:1,status:'revise',evidence:'只核对总行数',fix:'按订单号和商品编码的组合核对，保留前导零。'},
        {id:2,status:'revise',evidence:'都是三行就认定没有缺失',fix:'用样例列出一条缺项和一条重复项。'}
      ]}) : '两边同为三行，但（07，盐）少一行，（07，茶）多一行。应按订单号和商品编码的组合计数，保留前导零。';
    } else if (feedback?.length) {
      text = '订单号和商品编码保留原字符串，按二者组合逐项比较出现次数。（07，盐）缺一行，（07，茶）多一行，（7，茶）相符。';
    }
    return {model,text,inputTokens:100,outputTokens:60};
  };
  const result = await runDispatch(task, config, plan.id, {env,invoke});
  return {simulation:true, notice:'离线演示。回答和用量均为预设样本，实际模型调用为零。', ...result};
}

async function main() {
  const { values } = parseArgs({options:{
    task:{type:'string'}, config:{type:'string'}, run:{type:'string'},
    demo:{type:'boolean'}, 'demo-refine':{type:'boolean'}, help:{type:'boolean',short:'h'}
  }});
  if (values.help || Object.keys(values).length === 0) {
    console.log('node scripts/dispatch.mjs --demo 或 --demo-refine\nnode scripts/dispatch.mjs --task <task.json 或 -> [--config <models.json>] [--run <预览编号>]\n不加 --run 只预览，不发起请求。');
    return;
  }
  let result;
  if (values.demo || values['demo-refine']) {
    if (Object.keys(values).length !== 1) throw new Error('演示只使用内置样本，不接受其他参数');
    result = await demo(values['demo-refine']);
  } else {
    if (!values.task) throw new Error('请指定 --task');
    const task = readJson(values.task === '-' ? 0 : values.task, '任务');
    const config = readConfig(values.config);
    const policy = readOutboundPolicy();
    result = values.run === undefined
      ? planDispatch(task,config,process.env,policy)
      : await runDispatch(task,config,values.run,{policy});
  }
  console.log(JSON.stringify(result,null,2));
  if (!['complete','ready'].includes(result.status)) process.exitCode = 2;
}

main().catch(error => {
  console.error(error.code?.startsWith('ERR_PARSE_ARGS') ? '命令参数无效，详见 --help' : error.message);
  process.exitCode = 1;
});
