// Formatação inline de markdown, sem dependências de dados/rotas:
// a resolução de links internos é injetada via `resolveLink`.

export function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#039;');
}

export function escapeAttr(text: string): string {
  return text.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

export function formatInline(text: string, resolveLink: (url: string) => string): string {
  let processed = escapeHtml(text);
  // Strikethrough
  processed = processed.replace(/~~(.*?)~~/g, '<del>$1</del>');
  // Bold (asterisco e underscore)
  processed = processed.replace(/\*\*(.*?)\*\*/g, '<strong>$1</strong>');
  processed = processed.replace(/\*(.*?)\*/g, '<em>$1</em>');
  processed = processed.replace(/__(.*?)__/g, '<strong>$1</strong>');
  processed = processed.replace(/_(.*?)_/g, '<em>$1</em>');
  // Código inline
  processed = processed.replace(/`([^`]+)`/g, '<code>$1</code>');
  // Imagens ANTES de links: senão ![alt](src) seria consumido pelo regex de link
  processed = processed.replace(/!\[([^\]]*)\]\(([^)]+)\)/g, (_match, alt, src) => {
    return `<img src="${src}" alt="${alt}" />`;
  });
  // Links - externos abrem em nova aba, internos são resolvidos
  // O texto e URL já foram escapados por escapeHtml, então usamos diretamente
  processed = processed.replace(/\[([^\]]+)\]\(([^)]+)\)/g, (_match, displayText, rawUrl) => {
    if (/^(https?:|mailto:|\/\/)/i.test(rawUrl)) {
      return `<a href="${rawUrl}" target="_blank" rel="noopener noreferrer">${displayText}</a>`;
    }
    // Link interno .md -> resolver para rota SPA
    if (/\.mdx?$/i.test(rawUrl) || !rawUrl.includes('.')) {
      const resolved = resolveLink(rawUrl);
      return `<a href="${escapeAttr(resolved)}" class="internal-link">${displayText}</a>`;
    }
    return `<a href="${rawUrl}">${displayText}</a>`;
  });
  // Cross-referências - link direto para rota SPA
  processed = processed.replace(/\[\[([^\]|]+)(?:\|([^\]]+))?\]\]/g, (_match, target, display) => {
    const id = target
      .trim()
      .toLowerCase()
      .replace(/\s+/g, '-')
      .replace(/[^\w/-]/g, '');
    const linkText = display ? display.trim() : target.trim();
    return `<a href="/${escapeAttr(id)}" class="internal-link">${linkText}</a>`;
  });
  return processed;
}
