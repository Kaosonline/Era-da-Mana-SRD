import type { ContentItem } from '../types/content';
import { contentLoaders, type ContentModuleMap } from '../contentLoaders';

const MAX_CACHE_SIZE = 100;
const contentModuleCache = new Map<string, string>();
const contentModulesByCategory = new Map<string, ContentModuleMap>();

/**
 * Carrega (uma vez por categoria) o mapa de módulos .md daquela categoria.
 * Cada categoria é um chunk separado, então o manifesto de caminhos não
 * pesa no bundle principal.
 */
async function getContentModules(category: string): Promise<ContentModuleMap> {
  const key = category.toLowerCase();
  const cached = contentModulesByCategory.get(key);
  if (cached) return cached;

  const loader = contentLoaders[key];
  if (!loader) {
    console.warn(`Nenhum loader de conteúdo para a categoria "${category}"`);
    return {};
  }

  const mod = await loader();
  contentModulesByCategory.set(key, mod.default);
  return mod.default;
}

let indexCache: ContentItem[] | null = null;

// Mapas de busca rápida sobre o índice já carregado (primeiro item vence,
// mesma semântica do antigo contentIndex.ts gerado).
let indexByTitle = new Map<string, ContentItem>();
let indexById = new Map<string, ContentItem>();

function buildIndexLookups(items: ContentItem[]): void {
  indexByTitle = new Map();
  indexById = new Map();
  for (const item of items) {
    if (item.title) {
      const key = item.title.toLowerCase().trim();
      if (!indexByTitle.has(key)) indexByTitle.set(key, item);
    }
    if (item.id && !indexById.has(item.id)) {
      indexById.set(item.id, item);
    }
  }
}

export function getCachedItemByTitle(title: string, preferredCategory?: string): ContentItem | undefined {
  const key = title.toLowerCase().trim();
  // Títulos podem se repetir entre categorias; prioriza a categoria da página atual.
  if (preferredCategory && indexCache) {
    const sameCategory = indexCache.find(item =>
      item.category === preferredCategory && item.title.toLowerCase().trim() === key
    );
    if (sameCategory) return sameCategory;
  }
  return indexByTitle.get(key);
}

export function getCachedItemById(id: string): ContentItem | undefined {
  return indexById.get(id);
}

export function findFirstItemMatching(query: string): ContentItem | undefined {
  const normalized = query.toLowerCase().trim();
  if (!normalized || !indexCache) return undefined;
  return indexCache.find(item =>
    item.id.toLowerCase().includes(normalized) ||
    item.title.toLowerCase().includes(normalized)
  );
}

/**
 * Constrói o caminho do módulo para um item de conteúdo
 * Tenta várias normalizações do ID para encontrar o arquivo correspondente
 * @param category Categoria do conteúdo (ex: 'magias', 'talentos')
 * @param id Identificador do item
 * @param subcategory Subcategoria opcional (ex: 'Armas Simples')
 * @returns Caminho do módulo ou o primeiro caminho possível se não encontrado
 */
function buildModulePath(modules: ContentModuleMap, category: string, id: string, subcategory?: string): string {
  const possiblePaths = subcategory
    ? [
        `../content/${category}/${subcategory}/${id}.md`,
        `../content/${category}/${subcategory}/${id.replace(/-/g, ' ')}.md`,
        `../content/${category}/${subcategory}/${id.replace(/-/g, '_')}.md`,
      ]
    : [
        `../content/${category}/${id}.md`,
        `../content/${category}/${id.replace(/-/g, ' ')}.md`,
        `../content/${category}/${id.replace(/-/g, '_')}.md`,
      ];

  for (const path of possiblePaths) {
    if (modules[path]) return path;
  }

  // Se não encontrado, busca por correspondência aproximada
  const allPaths = Object.keys(modules);
  const normalizedId = id.toLowerCase();
  const normalizedCategory = category.toLowerCase();

  const found = allPaths.find(p => {
    const normalized = p.toLowerCase();
    return normalized.includes(normalizedCategory) &&
           (normalized.includes(normalizedId) ||
            normalized.includes(normalizedId.replace(/-/g, ' ')) ||
            normalized.includes(normalizedId.replace(/-/g, '_')));
  });

  return found || possiblePaths[0];
}

export async function loadContentIndex(): Promise<ContentItem[]> {
  if (indexCache) return indexCache;

  try {
    const response = await fetch('/content-index.json');
    if (!response.ok) {
      throw new Error(`Falha ao carregar índice: ${response.status} ${response.statusText}`);
    }
    const data = await response.json();

    if (!data.items || !Array.isArray(data.items)) {
      throw new Error('Formato de índice inválido: propriedade "items" ausente ou não é um array');
    }

    indexCache = data.items as ContentItem[];
    buildIndexLookups(indexCache);
    return indexCache;
  } catch (error) {
    console.error('Erro ao carregar índice JSON:', error);
    // Notificar usuário sobre o erro
    if (typeof window !== 'undefined') {
      console.warn('O aplicativo continuará com funcionalidade limitada.');
    }
    indexCache = [];
    return indexCache;
  }
}

/**
 * Carrega o conteúdo de um item específico
 * Usa cache para evitar carregamentos repetidos
 * @param category Categoria do conteúdo
 * @param id Identificador do item
 * @param subcategory Subcategoria opcional
 * @returns Conteúdo em formato string ou null se não encontrado
 */
export async function loadContentItem(category: string, id: string, subcategory?: string): Promise<string | null> {
  const cacheKey = `${category}/${id}`;

  // Verifica cache primeiro
  if (contentModuleCache.has(cacheKey)) {
    return contentModuleCache.get(cacheKey) || null;
  }

  const modules = await getContentModules(category);
  const modulePath = buildModulePath(modules, category, id, subcategory);

  if (!modules[modulePath]) {
    console.warn(`Módulo não encontrado para ${category}/${id}`);
    return null;
  }

  try {
    const source = await modules[modulePath]();
    contentModuleCache.set(cacheKey, source);

    // Limitar tamanho do cache para evitar memory leaks
    if (contentModuleCache.size > MAX_CACHE_SIZE) {
      const firstKey = contentModuleCache.keys().next().value;
      if (firstKey) {
        contentModuleCache.delete(firstKey);
      }
    }

    return source;
  } catch (error) {
    console.error(`Erro ao carregar conteúdo ${category}/${id}:`, error);
    return null;
  }
}

/**
 * Limpa todos os caches de conteúdo
 * Útil para forçar recarregamento ou liberar memória
 */
export function clearContentCache(): void {
  indexCache = null;
  indexByTitle = new Map();
  indexById = new Map();
  contentModuleCache.clear();
  contentModulesByCategory.clear();
}

/**
 * Extrai todas as categorias únicas dos itens
 * @param items Lista de itens de conteúdo
 * @returns Array de categorias ordenadas
 */
export function getCategories(items: ContentItem[]): string[] {
  return Array.from(new Set(items.map(item => item.category))).sort();
}

/**
 * Extrai valores únicos de um campo específico para magias
 * @param items Lista de itens de conteúdo
 * @param field Campo a ser extraído (ex: 'spellSchool', 'spellCastingTime')
 * @returns Array de valores únicos ordenados
 */
export function getUniqueSpellValues(items: ContentItem[], field: keyof ContentItem): string[] {
  const values = items
    .filter(item => item.category === 'magias' && item[field])
    .map(item => String(item[field]))
    // A escola vem com descritores (ex.: "Conjuração (Criação) [força]");
    // as opções de filtro agrupam pela escola-base. O filtro usa includes(),
    // então continua casando as variantes com descritor.
    .map(value => field === 'spellSchool' ? value.replace(/\s*\[[^\]]*\]/g, '').trim() : value)
    .filter((value, index, arr) => arr.indexOf(value) === index)
    .sort((a, b) => a.localeCompare(b));

  return values;
}

/**
 * Extrai todos os tipos únicos de talentos
 * @param items Lista de itens de conteúdo
 * @returns Array de tipos de talentos ordenados
 */
export function getUniqueFeatTypes(items: ContentItem[]): string[] {
  const values = items
    .filter(item => item.category === 'talentos' && item.featType)
    .map(item => String(item.featType))
    .filter((value, index, arr) => arr.indexOf(value) === index)
    .sort((a, b) => a.localeCompare(b));

  return values;
}
