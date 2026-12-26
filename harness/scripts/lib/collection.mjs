import { skills } from '../resolve-skill.mjs';

// 清单只列已复核的文件。发布时不递归收集项目内容，也不读取业务项目中的技能覆盖。
const shared = ['.gitignore','AGENTS.md','README.md','evals/README.md','tests/docs.test.mjs'];
function skillFiles(id, references, assets, scripts = []) {
  const folder = '.agents/skills/' + skills[id] + '/';
  return ['SKILL.md','agents/openai.yaml','assets/pm-skills-LICENSE.txt',
    ...references.map(name => 'references/'+name+'.md'), ...assets.map(name => 'assets/'+name),
    ...scripts.map(name => 'scripts/'+name)
  ].map(name => folder+name);
}

export const moduleFiles = Object.freeze({
  soft_req: Object.freeze([...shared, 'examples/petclinic.md', 'examples/workshop.md',
    ...skillFiles('soft_req',['acceptance','change','discovery','features','positioning','prototyping',
      'scope','sources','ux-design'],
      ['brief.md','change.md','prototype.md','requirements.md','openspec-LICENSE.txt','spec-kit-LICENSE.txt'])]),
  soft_dev: Object.freeze([...shared, 'examples/petclinic.md', 'scripts/install.mjs',
    ...skillFiles('soft_dev',['architecture','backend','data','delivery','frontend','operations','performance',
      'qa','release','reuse','security','sources','verification'],
      ['change.md','decision.md','project.md','qa.md','release.md','rollout.md','spec-kit-LICENSE.txt']),
    'evals/fixtures/scores/README.md','evals/fixtures/scores/checks.mjs','evals/fixtures/scores/report.mjs',
    ...['README.md','booking.mjs','boundaries.json','check-browser.mjs','http.mjs','start.mjs',
      'public/index.html','public/page.js','public/style.css'].map(name => 'examples/workshop/'+name),
    'tests/helpers/claim.mjs','tests/install.test.mjs','tests/workshop.test.mjs']),
  soft_insight: Object.freeze([...shared,'examples/workshop.md','examples/observations.json','tests/outcomes.test.mjs',
    ...skillFiles('soft_insight',['experimentation','feedback-analysis','metrics','opportunity-discovery',
      'product-analytics','product-review','sources','user-research'],
      ['experiment.md','finding.md','metric.md'],['outcomes.mjs'])]),
});

export const collectionFiles = Object.freeze(['AGENTS.md','README.md','scripts/Install-Harness.ps1',
  'scripts/Test-Harness.ps1','scripts/dispatch.mjs','tests/Run.ps1']);

// 首次整理只搬运公开基线里的通用文件。原仓库标识、许可与跨客户端入口留在根目录。
export function organize(tracked, allowedName, checkout, sources) {
  if (!tracked.has('AGENTS.md') || !tracked.has('tests/Run.ps1')) throw new Error('未识别原通用仓库。');
  const keep = new Set(['.gitattributes','.gitignore','LICENSE','CLAUDE.md','GEMINI.md',...collectionFiles]);
  for (const name of tracked) {
    if (!allowedName(name) && !keep.has(name)) throw new Error('原仓库存在清单外文件，暂停整理。');
    if (name !== '.gitattributes') sources.set('harness/'+name, [checkout,name]);
    if (!keep.has(name)) sources.set(name,null);
  }
}
