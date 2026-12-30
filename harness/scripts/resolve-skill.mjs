import { skills } from './lib/collection.mjs';
import { openSkill } from './lib/skills.mjs';

export { skills, openSkill };
export { moduleRoot } from './lib/skills.mjs';

if (import.meta.main) {
  try {
    const id = process.argv.length === 3 ? process.argv[2] : '';
    if (id === '--list') {
      console.log(Object.keys(skills).join('\n'));
    } else {
      const {path, body} = openSkill(id, process.cwd());
      process.stdout.write(path + '\n\n' + body);
    }
  } catch (error) {
    console.error(error.code ? '无法访问技能，请检查目录权限。' : error.message);
    process.exitCode = 1;
  }
}
