import { test } from 'node:test';
import assert from 'node:assert/strict';
import { formatInline } from './inlineMarkdown';

const resolver = (url: string) => `/${url.replace(/\.md$/, '')}`;

test('escapa HTML antes de formatar', () => {
  assert.equal(
    formatInline('<script>alert(1)</script> & "aspas"', resolver),
    '&lt;script&gt;alert(1)&lt;/script&gt; &amp; &quot;aspas&quot;'
  );
});

test('negrito, itálico, tachado e código inline', () => {
  assert.equal(
    formatInline('**forte** *ênfase* ~~riscado~~ `código`', resolver),
    '<strong>forte</strong> <em>ênfase</em> <del>riscado</del> <code>código</code>'
  );
  assert.equal(formatInline('__forte__ _ênfase_', resolver), '<strong>forte</strong> <em>ênfase</em>');
});

test('links externos abrem em nova aba com rel de segurança', () => {
  assert.equal(
    formatInline('[site](https://example.com)', resolver),
    '<a href="https://example.com" target="_blank" rel="noopener noreferrer">site</a>'
  );
});

test('links internos .md passam pelo resolvedor', () => {
  assert.equal(formatInline('[Névoa](fog-cloud.md)', resolver), '<a href="/fog-cloud" class="internal-link">Névoa</a>');
});

test('imagens viram <img> e não links', () => {
  assert.equal(formatInline('![alt](img.png)', resolver), '<img src="img.png" alt="alt" />');
});

test('cross-referências viram link interno', () => {
  assert.equal(
    formatInline('[[Bola de Fogo|bola]]', resolver),
    '<a href="/bola-de-fogo" class="internal-link">bola</a>'
  );
  assert.equal(
    formatInline('[[Bola de Fogo]]', resolver),
    '<a href="/bola-de-fogo" class="internal-link">Bola de Fogo</a>'
  );
});

test('URL resolvida é escapada no atributo href', () => {
  const html = formatInline('[x](y.md)', () => '/x"><script>alert(1)</script>');
  assert.ok(!html.includes('"><script>'), 'atributo href não pode ser quebrado');
  assert.ok(html.includes('&quot;&gt;&lt;script&gt;'));
});
