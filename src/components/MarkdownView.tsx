import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { MouseEvent } from 'react';
import { ArrowUp, FileText } from 'lucide-react';
import type { DocumentPayload, FrontmatterResult, ToastKind } from '../types';
import { formatDateTime, formatNumber } from '../lib/format';
import { getReadingStats } from '../lib/markdown';
import { getCurrentMermaidTheme, renderMermaidSvg } from '../lib/mermaid';
import { directoryOf } from '../lib/paths';
import { useI18n } from '../lib/i18n-react';
import { FrontmatterCard } from './FrontmatterCard';

interface MarkdownViewProps {
  activeDocument: DocumentPayload;
  html: string;
  frontmatter: FrontmatterResult;
  onSaveScroll: (filePath: string, ratio: number) => void;
  onActiveHeading: (headingId: string | null) => void;
  onOpenLinkedFile: (baseDir: string, href: string) => Promise<void>;
  onNotify: (message: string, kind?: ToastKind) => void;
}

interface PendingSave {
  path: string;
  ratio: number;
}

export function MarkdownView({
  activeDocument,
  html,
  frontmatter,
  onSaveScroll,
  onActiveHeading,
  onOpenLinkedFile,
  onNotify,
}: MarkdownViewProps) {
  const { language, t } = useI18n();
  const scrollRef = useRef<HTMLDivElement>(null);
  const articleRef = useRef<HTMLElement>(null);
  const frameRef = useRef<number | null>(null);
  const timerRef = useRef<number | null>(null);
  const pendingSaveRef = useRef<PendingSave | null>(null);
  const restoringRef = useRef(false);
  const [progress, setProgress] = useState(0);
  const [mermaidThemeVersion, setMermaidThemeVersion] = useState(0);

  const stats = useMemo(
    () => getReadingStats(frontmatter.body),
    [frontmatter.body],
  );

  const updateActiveHeading = useCallback(() => {
    const scrollElement = scrollRef.current;
    const articleElement = articleRef.current;
    if (!scrollElement || !articleElement) {
      return;
    }

    const headings = Array.from(
      articleElement.querySelectorAll<HTMLElement>('h1[id], h2[id], h3[id], h4[id]'),
    );
    if (headings.length === 0) {
      onActiveHeading(null);
      return;
    }

    const containerTop = scrollElement.getBoundingClientRect().top;
    let activeId = headings[0].id;
    for (const heading of headings) {
      const relativeTop = heading.getBoundingClientRect().top - containerTop;
      if (relativeTop <= 132) {
        activeId = heading.id;
      } else {
        break;
      }
    }
    onActiveHeading(activeId);
  }, [onActiveHeading]);

  const flushPendingSave = useCallback(() => {
    if (timerRef.current !== null) {
      window.clearTimeout(timerRef.current);
      timerRef.current = null;
    }
    const pending = pendingSaveRef.current;
    if (!pending) {
      return;
    }
    pendingSaveRef.current = null;
    onSaveScroll(pending.path, pending.ratio);
  }, [onSaveScroll]);

  const handleScroll = useCallback(() => {
    if (frameRef.current !== null) {
      return;
    }
    frameRef.current = requestAnimationFrame(() => {
      frameRef.current = null;
      const scrollElement = scrollRef.current;
      if (!scrollElement) {
        return;
      }

      const maxScroll = scrollElement.scrollHeight - scrollElement.clientHeight;
      const ratio =
        maxScroll > 0 ? Math.min(1, Math.max(0, scrollElement.scrollTop / maxScroll)) : 0;
      setProgress(ratio);
      updateActiveHeading();

      if (restoringRef.current) {
        return;
      }

      pendingSaveRef.current = {
        path: activeDocument.path,
        ratio,
      };
      if (timerRef.current === null) {
        timerRef.current = window.setTimeout(() => {
          timerRef.current = null;
          const pending = pendingSaveRef.current;
          if (!pending) {
            return;
          }
          pendingSaveRef.current = null;
          onSaveScroll(pending.path, pending.ratio);
        }, 550);
      }
    });
  }, [activeDocument.path, onSaveScroll, updateActiveHeading]);

  useEffect(() => {
    const scrollElement = scrollRef.current;
    if (!scrollElement) {
      return undefined;
    }

    restoringRef.current = true;
    let cancelled = false;
    let settleFrame: number | null = null;

    const prepareFrame = requestAnimationFrame(() => {
      if (cancelled) {
        return;
      }

      const maxScroll = scrollElement.scrollHeight - scrollElement.clientHeight;
      const ratio = Math.min(1, Math.max(0, activeDocument.scrollRatio || 0));
      const anchoredElement = activeDocument.anchor
        ? document.getElementById(activeDocument.anchor)
        : null;

      if (anchoredElement) {
        anchoredElement.scrollIntoView({ block: 'start' });
      } else {
        scrollElement.scrollTop = ratio * Math.max(0, maxScroll);
      }

      settleFrame = requestAnimationFrame(() => {
        if (!cancelled) {
          restoringRef.current = false;
          updateActiveHeading();
        }
      });
    });

    return () => {
      cancelled = true;
      cancelAnimationFrame(prepareFrame);
      if (settleFrame !== null) {
        cancelAnimationFrame(settleFrame);
      }
      restoringRef.current = false;
    };
  }, [
    activeDocument.anchor,
    activeDocument.modifiedAt,
    activeDocument.path,
    activeDocument.scrollRatio,
    updateActiveHeading,
  ]);

  useEffect(() => {
    return () => {
      if (frameRef.current !== null) {
        cancelAnimationFrame(frameRef.current);
        frameRef.current = null;
      }
      flushPendingSave();
    };
  }, [flushPendingSave]);

  useEffect(() => {
    return () => {
      flushPendingSave();
    };
  }, [activeDocument.path, flushPendingSave]);

  useEffect(() => {
    const observer = new MutationObserver(() => {
      setMermaidThemeVersion((version) => version + 1);
    });
    observer.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ['data-theme'],
    });
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    const article = articleRef.current;
    if (!article) {
      return undefined;
    }
    const blocks = Array.from(article.querySelectorAll<HTMLElement>('.mermaid-block'));
    if (blocks.length === 0) {
      return undefined;
    }

    let cancelled = false;
    const theme = getCurrentMermaidTheme();

    void (async () => {
      for (const block of blocks) {
        if (cancelled) {
          return;
        }
        const diagram = block.querySelector<HTMLElement>('.mermaid-diagram');
        const errorBox = block.querySelector<HTMLElement>('.mermaid-error');
        const sourceElement = block.querySelector<HTMLElement>('.mermaid-source');
        const source = sourceElement?.querySelector('code')?.textContent ?? '';
        if (!diagram || !errorBox || !sourceElement) {
          continue;
        }

        try {
          const svg = await renderMermaidSvg(source, theme);
          if (cancelled) {
            return;
          }
          diagram.innerHTML = svg;
          errorBox.hidden = true;
          errorBox.textContent = '';
          sourceElement.hidden = true;
          block.dataset.mermaidState = 'ready';
        } catch (error) {
          if (cancelled) {
            return;
          }
          diagram.replaceChildren();
          const detail = error instanceof Error ? error.message : String(error);
          errorBox.textContent = `${t('mermaid.error')}${detail ? `: ${detail}` : ''}`;
          errorBox.title = detail;
          errorBox.hidden = false;
          sourceElement.hidden = false;
          block.dataset.mermaidState = 'error';
        }
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [html, language, mermaidThemeVersion, t]);

  async function handleArticleClick(event: MouseEvent<HTMLElement>) {
    const target = event.target as HTMLElement;

    const copyButton = target.closest<HTMLButtonElement>('button.code-copy');
    if (copyButton) {
      event.preventDefault();
      const codeElement = copyButton.closest('.code-block')?.querySelector('code');
      const code = codeElement?.textContent ?? '';
      try {
        await window.markdownReader.copyText(code);
        onNotify(t('toast.codeCopied'), 'success');
      } catch {
        onNotify(t('toast.copyFailed'), 'error');
      }
      return;
    }

    const link = target.closest<HTMLAnchorElement>('a[href]');
    if (!link) {
      return;
    }
    event.preventDefault();

    const href = link.getAttribute('href')?.trim() ?? '';
    if (!href) {
      return;
    }

    if (href.startsWith('#')) {
      let headingId = href.slice(1);
      try {
        headingId = decodeURIComponent(headingId);
      } catch {
        // 保留原始片段作为标题 id
      }
      document.getElementById(headingId)?.scrollIntoView({ behavior: 'smooth', block: 'start' });
      return;
    }

    if (/^(https?:|mailto:)/i.test(href)) {
      try {
        await window.markdownReader.openExternal(href);
      } catch {
        onNotify(t('toast.linkOpenFailed'), 'error');
      }
      return;
    }

    const hasWindowsDriveLetter = /^[a-zA-Z]:[\\/]/.test(href);
    if (!hasWindowsDriveLetter && /^[a-zA-Z][a-zA-Z0-9+.-]*:/.test(href)) {
      onNotify(t('toast.linkUnsupported'), 'error');
      return;
    }

    await onOpenLinkedFile(activeDocument.baseDir, href);
  }

  function scrollToTop() {
    scrollRef.current?.scrollTo({ top: 0, behavior: 'smooth' });
  }

  return (
    <div className="reader-shell">
      <div className="reader-scroll" ref={scrollRef} onScroll={handleScroll}>
        <div className="reading-progress" aria-hidden="true">
          <span style={{ transform: `scaleX(${progress})` }} />
        </div>

        <div className="document-wrap">
          <div className="document-meta">
            <div className="document-meta-main">
              <FileText size={15} strokeWidth={1.8} />
              <span className="document-name" title={activeDocument.path}>
                {activeDocument.name}
              </span>
              <span className="document-meta-separator">/</span>
              <span className="document-directory" title={activeDocument.path}>
                {directoryOf(activeDocument.path) || '.'}
              </span>
            </div>
            <div className="document-meta-sub">
              <span>
                {t('doc.updated', {
                  date: formatDateTime(activeDocument.modifiedAt, language),
                })}
              </span>
              <span className="meta-dot">·</span>
              <span>
                {t(stats.characters === 1 ? 'doc.charactersOne' : 'doc.charactersOther', {
                  count: formatNumber(stats.characters, language),
                })}
              </span>
              <span className="meta-dot">·</span>
              <span>{t('doc.readingTime', { minutes: stats.minutes })}</span>
            </div>
          </div>

          <FrontmatterCard frontmatter={frontmatter} />

          <article
            className="markdown-body"
            ref={articleRef}
            onClick={(event) => void handleArticleClick(event)}
            dangerouslySetInnerHTML={{ __html: html }}
          />
        </div>

        {progress > 0.04 && (
          <button
            type="button"
            className="back-to-top"
            onClick={scrollToTop}
            aria-label={t('doc.backToTop')}
            title={t('doc.backToTop')}
          >
            <ArrowUp size={17} strokeWidth={1.9} />
          </button>
        )}
      </div>
    </div>
  );
}
