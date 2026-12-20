import MarkdownIt from 'markdown-it';
import type { Env, MarkdownIt as MarkdownItInstance } from 'markdown-it';
import taskLists from 'markdown-it-task-lists';
import DOMPurify from 'dompurify';
import hljs from 'highlight.js/lib/common';
import type { Language, ReadingStats, RenderedMarkdown, TocItem } from '../types';
import { translate } from './i18n';
import { parseFrontmatter } from './frontmatter';

interface InlineTokenLike {
  type: string;
  content: string;
  children?: InlineTokenLike[] | null;
}

interface MarkdownEnvironment extends Env {
  baseDir: string;
  language: Language;
  toc: TocItem[];
}

function extractInlineText(token: InlineTokenLike): string {
  const children = token.children;
  if (!children || children.length === 0) {
    return token.content;
  }

  return children
    .map((child) => {
      if (child.type === 'text' || child.type === 'code_inline' || child.type === 'image') {
        return child.content;
      }
      if (child.type === 'softbreak' || child.type === 'hardbreak') {
        return ' ';
      }
      if (child.children) {
        return extractInlineText(child);
      }
      return '';
    })
    .join('');
}

export function slugifyHeading(text: string): string {
  return text
    .toLowerCase()
    .trim()
    .replace(/[^\p{L}\p{N}_\s-]/gu, '')
    .replace(/\s+/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-+|-+$/g, '');
}

function isLocalImageSource(source: string): boolean {
  if (!source) {
    return false;
  }
  if (/^(data|blob):/i.test(source)) {
    return false;
  }
  if (/^[a-zA-Z]:[\\/]/.test(source)) {
    return true;
  }
  if (/^[a-zA-Z][a-zA-Z0-9+.-]*:/.test(source)) {
    return false;
  }
  if (source.startsWith('//')) {
    return false;
  }
  return true;
}

export function resolveMarkdownImageSource(source: string, baseDir: string): string {
  if (!source || !isLocalImageSource(source)) {
    return source;
  }
  return `mdlocal://image/?base=${encodeURIComponent(baseDir)}&src=${encodeURIComponent(source)}`;
}

const markdownHtmlConfig = {
  FORBID_TAGS: [
    'style',
    'form',
    'iframe',
    'object',
    'embed',
    'link',
    'meta',
    'base',
  ],
  ALLOWED_URI_REGEXP:
    /^(?:(?:https?|mailto|tel|mdlocal|data|blob):|[^a-z]|[a-z+.\-]+(?:[^a-z+.\-:]|$))/i,
};

export function sanitizeMarkdownHtml(html: string, baseDir: string): string {
  DOMPurify.addHook('afterSanitizeAttributes', (node) => {
    const style = node.getAttribute('style');
    if (style !== null) {
      const isTableCell = node.tagName === 'TH' || node.tagName === 'TD';
      const isAlignmentStyle = /^text-align:\s*(?:left|center|right);?$/i.test(style.trim());
      if (!isTableCell || !isAlignmentStyle) {
        node.removeAttribute('style');
      }
    }

    if (node.tagName !== 'IMG') {
      return;
    }
    const source = node.getAttribute('src');
    if (source && isLocalImageSource(source)) {
      node.setAttribute('src', resolveMarkdownImageSource(source, baseDir));
    }
  });

  try {
    return DOMPurify.sanitize(html, markdownHtmlConfig);
  } finally {
    DOMPurify.removeHook('afterSanitizeAttributes');
  }
}

function headingIdPlugin(md: MarkdownItInstance): void {
  md.core.ruler.push('heading_ids', (state) => {
    const environment = state.env as unknown as MarkdownEnvironment;
    const toc: TocItem[] = [];
    const usedIds = new Set<string>();

    state.tokens.forEach((token, index) => {
      if (token.type !== 'heading_open') {
        return;
      }
      const inlineToken = state.tokens[index + 1];
      if (!inlineToken || inlineToken.type !== 'inline') {
        return;
      }

      const text = extractInlineText(inlineToken as unknown as InlineTokenLike)
        .replace(/\s+/g, ' ')
        .trim();
      const baseId = slugifyHeading(text) || 'section';
      let headingId = baseId;
      let suffix = 2;
      while (usedIds.has(headingId)) {
        headingId = `${baseId}-${suffix}`;
        suffix += 1;
      }
      usedIds.add(headingId);
      token.attrSet('id', headingId);

      const level = Number(token.tag.slice(1));
      if (level <= 4) {
        toc.push({
          id: headingId,
          text: text || translate(environment.language, 'toc.untitled'),
          level,
        });
      }
    });

    environment.toc = toc;
  });
}

function createMarkdownRenderer(html: boolean): MarkdownItInstance {
  const md = new MarkdownIt({
    html,
    linkify: true,
    typographer: false,
    breaks: false,
  });

  md.use(taskLists, {
    enabled: true,
    label: false,
    labelAfter: true,
  });
  md.use(headingIdPlugin);

  const defaultImageRenderer = md.renderer.rules.image;
  md.renderer.rules.image = (tokens, index, options, environment, self) => {
    const token = tokens[index];
    const sourceValue = token.attrGet('src');
    const source = typeof sourceValue === 'string' ? sourceValue : null;

    if (source && isLocalImageSource(source)) {
      const baseDir = (environment as unknown as MarkdownEnvironment).baseDir || '';
      token.attrSet('src', resolveMarkdownImageSource(source, baseDir));
      token.attrSet('loading', 'lazy');
    } else if (source) {
      token.attrSet('loading', 'lazy');
      token.attrSet('referrerpolicy', 'no-referrer');
    }

    return defaultImageRenderer(tokens, index, options, environment, self);
  };

  md.renderer.rules.heading_close = (tokens, index, _options, environment, self) => {
    const openingToken = tokens[index - 2];
    const headingId = openingToken?.type === 'heading_open' ? openingToken.attrGet('id') : null;
    const language = (environment as unknown as MarkdownEnvironment).language ?? 'zh';
    const permalink = md.utils.escapeHtml(translate(language, 'toc.permalink'));
    const anchor = headingId
      ? `<a class="heading-anchor" href="#${md.utils.escapeHtml(encodeURIComponent(String(headingId)))}" aria-label="${permalink}" title="${permalink}"></a>`
      : '';
    return `${anchor}${self.renderToken(tokens, index, _options)}`;
  };

  md.renderer.rules.table_open = () => '<div class="table-wrap"><table>\n';
  md.renderer.rules.table_close = () => '</table></div>\n';

  md.renderer.rules.fence = (tokens, index, _options, environment) => {
    const token = tokens[index];
    const info = token.info ? md.utils.unescapeAll(token.info).trim() : '';
    const language = info.split(/\s+/g)[0] || '';
    const documentLanguage =
      (environment as unknown as MarkdownEnvironment).language ?? 'zh';

    if (language.toLowerCase() === 'mermaid') {
      return [
        '<figure class="mermaid-block" data-mermaid-state="loading">',
        `<div class="mermaid-diagram" role="img" aria-label="${md.utils.escapeHtml(
          translate(documentLanguage, 'mermaid.diagram'),
        )}">`,
        `<span class="mermaid-status">${md.utils.escapeHtml(
          translate(documentLanguage, 'mermaid.loading'),
        )}</span>`,
        '</div>',
        '<div class="mermaid-error" hidden></div>',
        `<pre class="mermaid-source" hidden><code class="language-mermaid">${md.utils.escapeHtml(
          token.content,
        )}</code></pre>`,
        '</figure>',
      ].join('');
    }

    const copyLabel = translate(
      documentLanguage,
      'code.copy',
    );
    const code = token.content;
    let highlighted = md.utils.escapeHtml(code);

    if (language && hljs.getLanguage(language)) {
      try {
        highlighted = hljs.highlight(code, {
          language,
          ignoreIllegals: true,
        }).value;
      } catch {
        highlighted = md.utils.escapeHtml(code);
      }
    }

    const displayLanguage = md.utils.escapeHtml(language || 'text');
    const languageClass = language ? ` language-${md.utils.escapeHtml(language)}` : '';

    return [
      '<figure class="code-block">',
      '<figcaption class="code-header">',
      `<span class="code-language">${displayLanguage}</span>`,
      `<button type="button" class="code-copy">${md.utils.escapeHtml(copyLabel)}</button>`,
      '</figcaption>',
      `<pre class="hljs"><code class="hljs${languageClass}">${highlighted}</code></pre>`,
      '</figure>',
    ].join('');
  };

  return md;
}

const plainRenderer = createMarkdownRenderer(false);
const htmlRenderer = createMarkdownRenderer(true);

export function renderMarkdown(
  content: string,
  baseDir: string,
  language: Language = 'zh',
  renderHtml = true,
): RenderedMarkdown {
  const frontmatter = parseFrontmatter(content, language);
  const environment: MarkdownEnvironment = {
    baseDir,
    language,
    toc: [],
  };
  const rendered = (renderHtml ? htmlRenderer : plainRenderer).render(
    frontmatter.body,
    environment,
  );
  const html = renderHtml ? sanitizeMarkdownHtml(rendered, baseDir) : rendered;
  return {
    html,
    toc: environment.toc,
    frontmatter,
  };
}

export function getReadingStats(content: string): ReadingStats {
  const cjkCharacters = content.match(/[\u3400-\u9fff\uf900-\ufaff]/g)?.length ?? 0;
  const latinWords =
    content
      .replace(/[\u3400-\u9fff\uf900-\ufaff]/g, ' ')
      .match(/[A-Za-z0-9_]+/g)?.length ?? 0;
  const characters = content.replace(/\s+/g, '').length;

  return {
    characters,
    minutes: Math.max(1, Math.ceil(cjkCharacters / 400 + latinWords / 220)),
  };
}
