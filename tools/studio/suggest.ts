import fs from 'node:fs';
import { packLimit, parsePack } from '../../src/features/story/domain/StoryPack.js';
import { suggestVariants } from './batch.js';

async function run() {
  const [source, target, model, extra] = process.argv.slice(2);
  if (
    !source ||
    !target ||
    !model ||
    extra ||
    !source.endsWith('.json') ||
    !target.endsWith('.json')
  )
    throw new Error('用法：npm run studio:suggest -- 输入内容包.json 输出草稿.json 本机模型名');
  if (fs.existsSync(target)) throw new Error('目标已存在，请另选新文件。');
  if (fs.statSync(source).size > packLimit) throw new Error('文件超过 512 KB。');
  const pack = parsePack(JSON.parse(fs.readFileSync(source, 'utf8')));
  const draft = await suggestVariants(pack, model);
  fs.writeFileSync(target, JSON.stringify(draft, null, 2), { flag: 'wx' });
  console.log('已写入候选草稿，请在窗边拾句中逐条审核。');
}
try {
  await run();
} catch (error) {
  const message =
    error instanceof Error && /^[一-龥]/.test(error.message)
      ? error.message
      : '批处理失败，请检查内容包、本机服务与输出路径。';
  console.error(message);
  process.exitCode = 1;
}
