// 在这里登记同级目录、技能名与已复核的文件。只生成清单，不扫描目录或读取技能。
const catalog = {
  soft_req: {
    skill: 'software-requirements',
    references: ['acceptance','change','discovery','features','positioning','prototyping','scope','sources','ux-design'],
    assets: ['pm-skills-LICENSE.txt','brief.md','change.md','prototype.md','requirements.md',
      'openspec-LICENSE.txt','spec-kit-LICENSE.txt'],
    files: ['examples/petclinic.md','examples/workshop.md'],
  },
  soft_dev: {
    skill: 'software-engineering',
    references: ['architecture','backend','data','delivery','frontend','operations','performance',
      'qa','release','reuse','security','sources','verification'],
    assets: ['pm-skills-LICENSE.txt','change.md','decision.md','project.md','qa.md','release.md',
      'rollout.md','spec-kit-LICENSE.txt'],
    files: [
      'examples/petclinic.md','scripts/install.mjs',
      'evals/fixtures/scores/README.md','evals/fixtures/scores/checks.mjs','evals/fixtures/scores/report.mjs',
      ...['README.md','booking.mjs','boundaries.json','check-browser.mjs','http.mjs','start.mjs',
        'public/index.html','public/page.js','public/style.css'].map(name => 'examples/workshop/' + name),
      'tests/helpers/claim.mjs','tests/install.test.mjs','tests/workshop.test.mjs',
    ],
  },
  soft_insight: {
    skill: 'software-insight',
    references: ['experimentation','feedback-analysis','metrics','opportunity-discovery',
      'product-analytics','product-review','sources','user-research'],
    assets: ['pm-skills-LICENSE.txt','experiment.md','finding.md','metric.md'],
    scripts: ['outcomes.mjs'],
    files: ['examples/workshop.md','examples/observations.json','tests/outcomes.test.mjs'],
  },
  paper_en: {
    skill: 'english-paper',
    references: ['latex','argument','editing','results','sources','revision','check'],
    assets: ['paper-notes.md','response.md'],
    scripts: ['check-paper.mjs','markers.mjs','check-latex.mjs','project-files.mjs'],
    files: ['tests/manuscript.test.mjs','tests/latex.test.mjs',
      ...['README.md','original.tex','revised.tex','problem.tex','abstract.txt','sample.bib',
        'research-note.tex','response.tex','prepare-plos.mjs'].map(name => 'examples/' + name)],
  },
};

function publicFiles({skill, references = [], assets = [], scripts = [], files = []}) {
  const folder = '.agents/skills/' + skill + '/';
  return Object.freeze([
    '.gitignore','AGENTS.md','README.md','evals/README.md','tests/docs.test.mjs',
    folder + 'SKILL.md', folder + 'agents/openai.yaml',
    ...references.map(name => folder + 'references/' + name + '.md'),
    ...assets.map(name => folder + 'assets/' + name),
    ...scripts.map(name => folder + 'scripts/' + name),
    ...files,
  ]);
}

const entries = Object.entries(catalog);
export const skills = Object.freeze(Object.fromEntries(entries.map(([id, spec]) => [id, spec.skill])));
export const moduleFiles = Object.freeze(Object.fromEntries(entries.map(([id, spec]) => [id, publicFiles(spec)])));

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
