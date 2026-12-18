import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join, extname, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const rootDir = join(dirname(fileURLToPath(import.meta.url)), '..');
const contentDir = join(rootDir, 'src', 'content');
const indexFile = join(rootDir, 'public', 'content-index.json');

function countMarkdownFiles(dir: string): number {
  let count = 0;
  for (const name of readdirSync(dir)) {
    const fullPath = join(dir, name);
    const stats = statSync(fullPath);
    if (stats.isDirectory()) {
      count += countMarkdownFiles(fullPath);
    } else if (stats.isFile() && extname(name) === '.md') {
      count += 1;
    }
  }
  return count;
}

test('generate-index gera exatamente um item por arquivo .md', () => {
  execFileSync(process.execPath, ['--import', 'tsx', 'scripts/generate-index.ts'], {
    cwd: rootDir,
    stdio: 'pipe',
  });

  const expected = countMarkdownFiles(contentDir);
  const items = JSON.parse(readFileSync(indexFile, 'utf-8')).items as Array<Record<string, unknown>>;

  assert.ok(expected > 0, 'nenhum arquivo .md encontrado em src/content');
  assert.equal(items.length, expected, 'número de itens do índice difere do número de arquivos .md');

  const ids = new Set(items.map((item) => `${item.category}/${item.id}`));
  assert.equal(ids.size, items.length, 'índice contém chaves categoria/id duplicadas');

  for (const item of items) {
    assert.equal(item.path, undefined, 'campo "path" não é mais gerado');
    assert.ok(item.title, `item ${item.category}/${item.id} sem título`);
  }
});
