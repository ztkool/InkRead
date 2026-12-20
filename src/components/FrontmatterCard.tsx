import type { ReactNode } from 'react';
import type { FrontmatterResult, Language } from '../types';
import { translate } from '../lib/i18n';
import { useI18n } from '../lib/i18n-react';

interface FrontmatterCardProps {
  frontmatter: FrontmatterResult;
}

const FIELD_LABELS: Record<Language, Record<string, string>> = {
  zh: {
    title: '标题',
    subtitle: '副标题',
    author: '作者',
    authors: '作者',
    date: '日期',
    created: '创建',
    updated: '更新',
    modified: '修改',
    description: '摘要',
    summary: '摘要',
    excerpt: '摘要',
    tags: '标签',
    tag: '标签',
    keywords: '关键词',
    categories: '分类',
    category: '分类',
    draft: '草稿',
    status: '状态',
    slug: '标识',
    cover: '封面',
    lang: '语言',
    language: '语言',
    license: '许可',
  },
  en: {
    title: 'Title',
    subtitle: 'Subtitle',
    author: 'Author',
    authors: 'Authors',
    date: 'Date',
    created: 'Created',
    updated: 'Updated',
    modified: 'Modified',
    description: 'Description',
    summary: 'Summary',
    excerpt: 'Excerpt',
    tags: 'Tags',
    tag: 'Tag',
    keywords: 'Keywords',
    categories: 'Categories',
    category: 'Category',
    draft: 'Draft',
    status: 'Status',
    slug: 'Slug',
    cover: 'Cover',
    lang: 'Language',
    language: 'Language',
    license: 'License',
  },
};

const WIDE_FIELDS = new Set(['title', 'subtitle', 'description', 'summary', 'excerpt']);

function isEmptyValue(value: unknown): boolean {
  if (value === null || value === undefined) {
    return true;
  }
  if (typeof value === 'string') {
    return value.trim() === '';
  }
  if (Array.isArray(value)) {
    return value.length === 0;
  }
  if (typeof value === 'object') {
    return Object.keys(value).length === 0;
  }
  return false;
}

function isPrimitive(value: unknown): value is string | number | boolean {
  return ['string', 'number', 'boolean'].includes(typeof value);
}

function formatPrimitive(value: string | number | boolean, language: Language): string {
  if (typeof value === 'boolean') {
    return translate(language, value ? 'frontmatter.yes' : 'frontmatter.no');
  }
  return String(value);
}

function stringifyComplex(value: unknown, language: Language): string {
  try {
    const text = JSON.stringify(value, null, 2) ?? String(value);
    return text.length > 4000 ? `${text.slice(0, 4000)}\n…` : text;
  } catch {
    return translate(language, 'frontmatter.serializeError');
  }
}

function renderFrontmatterValue(value: unknown, language: Language): ReactNode {
  if (Array.isArray(value)) {
    if (value.every(isPrimitive)) {
      return (
        <span className="frontmatter-chips">
          {value.map((item, index) => (
            <span className="frontmatter-chip" key={`${JSON.stringify(item)}-${index}`}>
              {formatPrimitive(item, language)}
            </span>
          ))}
        </span>
      );
    }
    return <pre className="frontmatter-code">{stringifyComplex(value, language)}</pre>;
  }

  if (value && typeof value === 'object') {
    return <pre className="frontmatter-code">{stringifyComplex(value, language)}</pre>;
  }

  if (isPrimitive(value)) {
    return <span className="frontmatter-text">{formatPrimitive(value, language)}</span>;
  }

  return null;
}

export function FrontmatterCard({ frontmatter }: FrontmatterCardProps) {
  const { language, t } = useI18n();

  if (!frontmatter.present) {
    return null;
  }

  const entries = Object.entries(frontmatter.data).filter(([, value]) => !isEmptyValue(value));

  if (!frontmatter.error && entries.length === 0) {
    return null;
  }

  return (
    <section className="frontmatter-card" aria-label={t('frontmatter.aria')}>
      <div className="frontmatter-header">
        <span className="frontmatter-kicker">FRONTMATTER</span>
        <span className="frontmatter-title">{t('frontmatter.title')}</span>
        {entries.length > 0 && (
          <span className="frontmatter-count">
            {t(entries.length === 1 ? 'frontmatter.countOne' : 'frontmatter.countOther', {
              count: entries.length,
            })}
          </span>
        )}
      </div>

      {frontmatter.error ? (
        <p className="frontmatter-error">
          {t('frontmatter.parseError', { error: frontmatter.error })}
        </p>
      ) : (
        <dl className="frontmatter-grid">
          {entries.map(([key, value]) => {
            const normalizedKey = key.toLowerCase();
            return (
              <div
                className={`frontmatter-entry ${WIDE_FIELDS.has(normalizedKey) ? 'is-wide' : ''}`}
                key={key}
              >
                <dt title={key}>{FIELD_LABELS[language][normalizedKey] ?? key}</dt>
                <dd>{renderFrontmatterValue(value, language)}</dd>
              </div>
            );
          })}
        </dl>
      )}
    </section>
  );
}
