import { parse as parseYaml } from 'yaml';
import type { FrontmatterResult, Language } from '../types';
import { translate } from './i18n';

const OPENING_DELIMITER = /^---\s*$/;
const CLOSING_DELIMITER = /^(?:---|\.\.\.)\s*$/;

export function splitFrontmatterSource(source: string): {
  frontmatter: string;
  body: string;
} {
  const firstNewline = source.indexOf('\n');
  if (firstNewline === -1) {
    return { frontmatter: '', body: source };
  }
  const firstLine = source.slice(0, firstNewline).replace(/\r$/, '');
  if (!OPENING_DELIMITER.test(firstLine)) {
    return { frontmatter: '', body: source };
  }

  let cursor = firstNewline + 1;
  while (cursor <= source.length) {
    const nextNewline = source.indexOf('\n', cursor);
    const lineEnd = nextNewline === -1 ? source.length : nextNewline;
    const line = source.slice(cursor, lineEnd).replace(/\r$/, '');
    if (CLOSING_DELIMITER.test(line)) {
      const prefixEnd = nextNewline === -1 ? source.length : nextNewline + 1;
      return {
        frontmatter: source.slice(0, prefixEnd),
        body: source.slice(prefixEnd),
      };
    }
    if (nextNewline === -1) {
      break;
    }
    cursor = nextNewline + 1;
  }

  return { frontmatter: '', body: source };
}

export function combineFrontmatterSource(frontmatter: string, body: string): string {
  if (!frontmatter) {
    return body;
  }
  if (!body) {
    return frontmatter;
  }
  if (frontmatter.endsWith('\n') || frontmatter.endsWith('\r')) {
    return `${frontmatter}${body}`;
  }
  return `${frontmatter}\n${body}`;
}

function toErrorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

function isMapping(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

export function parseFrontmatter(source: string, language: Language = 'zh'): FrontmatterResult {
  const lines = source.split(/\r?\n/);

  if (!OPENING_DELIMITER.test(lines[0] ?? '')) {
    return {
      present: false,
      data: {},
      raw: '',
      body: source,
      error: null,
    };
  }

  let closingIndex = -1;
  for (let index = 1; index < lines.length; index += 1) {
    if (CLOSING_DELIMITER.test(lines[index])) {
      closingIndex = index;
      break;
    }
  }

  if (closingIndex < 0) {
    return {
      present: false,
      data: {},
      raw: '',
      body: source,
      error: null,
    };
  }

  const raw = lines.slice(1, closingIndex).join('\n');
  const body = lines.slice(closingIndex + 1).join('\n');

  if (!raw.trim()) {
    return {
      present: true,
      data: {},
      raw,
      body,
      error: null,
    };
  }

  try {
    const parsed = parseYaml(raw, { logLevel: 'silent' });
    if (parsed === null || parsed === undefined) {
      return {
        present: true,
        data: {},
        raw,
        body,
        error: null,
      };
    }
    if (!isMapping(parsed)) {
      return {
        present: true,
        data: {},
        raw,
        body,
        error: translate(language, 'frontmatter.invalidMapping'),
      };
    }
    return {
      present: true,
      data: parsed,
      raw,
      body,
      error: null,
    };
  } catch (error) {
    return {
      present: true,
      data: {},
      raw,
      body,
      error: toErrorMessage(error),
    };
  }
}
