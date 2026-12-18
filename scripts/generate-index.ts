import { readdir, readFile, stat, mkdir, unlink } from 'fs/promises';
import { join, relative, extname, basename, dirname } from 'path';
import { fileURLToPath } from 'url';
import { writeFile } from 'fs/promises';

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);

interface ContentIndexItem {
  id: string;
  category: string;
  title: string;
  subcategory?: string;
  spellLevel?: number;
  spellSchool?: string;
  spellCastingTime?: string;
  spellDuration?: string;
  spellClasses?: Array<{ className: string; level: number }>;
  featType?: string;
  hasPrerequisites?: boolean;
}

interface SpellMetadata {
  escola: string;
  classes: { nome: string; nivel: number }[];
  tempoConjuracao?: string;
  duracao?: string;
}

function parseSpellMetadata(markdown: string): SpellMetadata | null {
  const lines = markdown.split('\n');
  const metadata: SpellMetadata = { escola: '', classes: [] };

  const keyMap: Record<string, keyof SpellMetadata> = {
    'escola': 'escola',
    'nivel': 'classes',
    'nível': 'classes',
    'level': 'classes',
    'tempo de conjuração': 'tempoConjuracao',
    'casting time': 'tempoConjuracao',
    'tempo': 'tempoConjuracao',
    'duração': 'duracao',
    'duration': 'duracao',
  };

  for (const line of lines) {
    const regex = /\*\*(.*?)\*\*\s*([^*]*)/g;
    let match;
    while ((match = regex.exec(line)) !== null) {
      const key = match[1].trim().toLowerCase();
      let value = match[2].trim();
      value = value.replace(/;+$/, '').trim();
      const nextAsterisk = value.indexOf('**');
      if (nextAsterisk !== -1) {
        value = value.substring(0, nextAsterisk).trim();
      }
      const field = keyMap[key];
      if (!field) continue;
      if (field === 'classes') {
        value.split(',').map(c => c.trim()).forEach(classe => {
          const parts = classe.split(/\s+/);
          if (parts.length >= 2) {
            const nome = parts.slice(0, -1).join(' ');
            const nivel = parseInt(parts[parts.length - 1], 10);
            if (!isNaN(nivel)) {
              metadata.classes.push({ nome, nivel });
            }
          }
        });
      } else if (field === 'escola' || field === 'tempoConjuracao' || field === 'duracao') {
        metadata[field] = value;
      }
    }
  }

  if (!metadata.escola && metadata.classes.length === 0) return null;
  return metadata;
}

function normalizeFeatType(raw: string): string {
  const normalized = raw.trim().toLowerCase();
  
  const typeMap: Record<string, string> = {
    'geral': 'Geral',
    'gerais': 'Geral',
    'general': 'Geral',
    'combate': 'Combate',
    'talento de combate': 'Combate',
    'talentos de combate': 'Combate',
    'mítico': 'Mítico',
    'mitico': 'Mítico',
    'mythic': 'Mítico',
    'mítica': 'Mítico',
    'monstro': 'Monstro',
    'história': 'História',
    'story': 'História',
    'conto': 'História',
    'narrativa': 'História',
    'metamágico': 'Metamágico',
    'metamágica': 'Metamágico',
    'metamagic': 'Metamágico',
    'talento de metamagia': 'Metamágico',
    'metamagia': 'Metamágico',
    'criação de item': 'Criação de Item',
    'criação de itens': 'Criação de Item',
    'item creation': 'Criação de Item',
    'domínio de item': 'Criação de Item',
    'domínio com itens': 'Criação de Item',
    'conduíte': 'Conduíte',
    'conduit': 'Conduíte',
    'conduto': 'Conduíte',
    'realização': 'Realização',
    'conquista': 'Realização',
    'determinação': 'Determinação',
    'meditação': 'Meditação',
    'trabalho em equipe': 'Trabalho em Equipe',
    'familiar': 'Familiar',
    'conceito': 'Conceito',
    'estilo': 'Estilo',
  };
  
  if (typeMap[normalized]) return typeMap[normalized];
  
  for (const [key, value] of Object.entries(typeMap)) {
    if (normalized.startsWith(key)) return value;
  }
  
  return raw.trim();
}

function parseFeatMetadata(content: string): { featType?: string; hasPrerequisites?: boolean } {
  const result: { featType?: string; hasPrerequisites?: boolean } = {};
  
  // O campo aparece com variações: "Tipo do talento", "Tipo de talento",
  // "Tipo do Talento", "Categoria do talento", "Tipo de habilidade", ...
  const tipoMatch =
    content.match(/\*\*(?:Tipo|Categoria)\s+d[aeo]\s+(?:talento|habilidade)s?\*\*\s*[:-]?\s*(.+)/i) ||
    content.match(/\*\*(?:Tipo|Talento)\*\*\s*[:-]?\s*(.+)/i);
  if (tipoMatch) {
    let value = tipoMatch[1].trim();
    const nextAsterisk = value.indexOf('**');
    if (nextAsterisk !== -1) {
      value = value.substring(0, nextAsterisk).trim();
    }
    value = value.replace(/;+$/, '').trim();
    if (value) {
      result.featType = normalizeFeatType(value);
    }
  }
  
  result.hasPrerequisites = content.includes('**Pré-requisitos**');
  
  return result;
}

function getTitle(content: string): string {
  const lines = content.split('\n');
  for (const line of lines) {
    const trimmed = line.trim();
    const match = trimmed.match(/^#{1,6}\s+(.+)$/);
    if (match) return match[1].trim();
  }
  return 'Sem título';
}

async function walkDir(dir: string, basePath: string = dir): Promise<Array<{ id: string; category: string; title: string; path: string; subcategory: string; content: string }>> {
  let items: Array<{ id: string; category: string; title: string; path: string; subcategory: string; content: string }> = [];

  try {
    const entries = await readdir(dir, { withFileTypes: true });
    for (const entry of entries) {
      const fullPath = join(dir, entry.name);
      const relativePath = relative(basePath, fullPath);
      if (entry.isDirectory()) {
        const subItems = await walkDir(fullPath, basePath);
        items = [...items, ...subItems];
      } else if (extname(entry.name) === '.md') {
        // Dirent.isFile() retorna false para reparse points (ex.: placeholders
        // de sincronização em nuvem); stat() classifica corretamente.
        if (!(await stat(fullPath)).isFile()) {
          throw new Error(`Entrada .md não é um arquivo regular: ${fullPath}`);
        }
        const content = await readFile(fullPath, 'utf-8');
        const title = getTitle(content);
        const pathParts = relative(basePath, dir).split(/[\\/]/);
        const category = pathParts[0];
        const subcategory = pathParts.length > 1 ? pathParts[1] : '';
        const id = basename(entry.name, '.md');
        items.push({ id, category: category.toLowerCase(), title, path: relativePath.replace(/\\/g, '/'), subcategory, content });
      }
    }
  } catch (error) {
    console.error(`Erro ao ler diretório ${dir}:`, error);
    throw error;
  }

  return items;
}

// Contagem independente de .md: readdir com nomes simples + stat(),
// sem depender de Dirent (isFile() retorna false em reparse points).
async function countMarkdownFiles(dir: string): Promise<number> {
  let count = 0;
  const entries = await readdir(dir);
  for (const name of entries) {
    const fullPath = join(dir, name);
    const stats = await stat(fullPath);
    if (stats.isDirectory()) {
      count += await countMarkdownFiles(fullPath);
    } else if (stats.isFile() && extname(name) === '.md') {
      count += 1;
    }
  }
  return count;
}

function toSlug(name: string): string {
  return name
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '');
}

// Gera um módulo de import.meta.glob por categoria. Assim o manifesto de
// caminhos dos .md não entra no bundle principal: cada categoria só é
// carregada quando o usuário acessa um de seus itens.
async function generateContentLoaders(categories: string[]): Promise<void> {
  const loadersDir = join(__dirname, '..', 'src', 'contentLoaders');
  await mkdir(loadersDir, { recursive: true });

  const entries = categories.map(category => ({ category, slug: toSlug(category) }));
  const expected = new Set(['index.ts', ...entries.map(e => `${e.slug}.ts`)]);

  for (const fileName of await readdir(loadersDir)) {
    if (fileName.endsWith('.ts') && !expected.has(fileName)) {
      await unlink(join(loadersDir, fileName));
    }
  }

  const header = `// Este arquivo é gerado automaticamente por scripts/generate-index.ts
// Não edite manualmente - suas mudanças serão sobrescritas
`;

  for (const { category, slug } of entries) {
    const loaderContent = `${header}
const modules = import.meta.glob('../content/${category}/**/*.md', {
  query: '?raw',
  import: 'default',
  eager: false,
}) as Record<string, () => Promise<string>>;

export default modules;
`;
    await writeFile(join(loadersDir, `${slug}.ts`), loaderContent);
  }

  const registryContent = `${header}
export type ContentModuleMap = Record<string, () => Promise<string>>;

export const contentLoaders: Record<string, () => Promise<{ default: ContentModuleMap }>> = {
${entries.map(({ category, slug }) => `  ${JSON.stringify(category)}: () => import('./${slug}'),`).join('\n')}
};
`;
  await writeFile(join(loadersDir, 'index.ts'), registryContent);
  console.log(`✓ Loaders de conteúdo gerados: ${entries.length} categorias`);
}

async function generateIndex() {
  try {
    console.log('Gerando índice de conteúdo...');

    const contentDir = join(__dirname, '..', 'src', 'content');
    const rawItems = await walkDir(contentDir);

    const markdownFileCount = await countMarkdownFiles(contentDir);
    if (markdownFileCount !== rawItems.length) {
      throw new Error(
        `Divergência na contagem de arquivos .md: contagem independente encontrou ${markdownFileCount} arquivos, ` +
          `mas walkDir retornou ${rawItems.length} itens. Índice não será gerado.`
      );
    }

    const grouped: Record<string, typeof rawItems> = {};
    for (const item of rawItems) {
      if (!grouped[item.category]) grouped[item.category] = [];
      grouped[item.category].push(item);
    }

    const categories = Object.keys(grouped).sort();
    for (const category of categories) {
      grouped[category].sort((a, b) => a.title.localeCompare(b.title));
    }

    const indexItems: ContentIndexItem[] = rawItems.map(item => {
      const base: ContentIndexItem = {
        id: item.id,
        category: item.category,
        title: item.title,
      };
      if (item.subcategory) base.subcategory = item.subcategory;

      if (item.category === 'magias') {
        const spellMeta = parseSpellMetadata(item.content);
        if (spellMeta) {
          if (spellMeta.escola) base.spellSchool = spellMeta.escola;
          if (spellMeta.classes.length > 0) {
            base.spellClasses = spellMeta.classes.map(c => ({ className: c.nome, level: c.nivel }));
            const levels = spellMeta.classes.map(c => c.nivel);
            base.spellLevel = Math.min(...levels);
          }
          if (spellMeta.tempoConjuracao) base.spellCastingTime = spellMeta.tempoConjuracao;
          if (spellMeta.duracao) base.spellDuration = spellMeta.duracao;
        }
      }

      if (item.category === 'talentos') {
        const featMeta = parseFeatMetadata(item.content);
        if (featMeta.featType) base.featType = featMeta.featType;
        if (featMeta.hasPrerequisites !== undefined) base.hasPrerequisites = featMeta.hasPrerequisites;
      }

      return base;
    });

    // Apenas o JSON é gerado: o índice é carregado em runtime via fetch
    // (dataLoader), sem embutir uma cópia no bundle.
    const jsonOutputFile = join(__dirname, '..', 'public', 'content-index.json');
    const jsonContent = JSON.stringify({ items: indexItems });
    await writeFile(jsonOutputFile, jsonContent);
    console.log(`✓ Índice JSON gerado: ${indexItems.length} itens em ${categories.length} categorias, ${jsonContent.length} bytes`);

    await generateContentLoaders(categories);

  } catch (error) {
    console.error('Erro ao gerar índice:', error);
    process.exit(1);
  }
}

generateIndex();
