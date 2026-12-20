import { useEffect, useRef } from 'react';
import type { DocumentPayload, Language } from '../types';
import { translate } from '../lib/i18n';

interface MarkdownSourceEditorProps {
  document: DocumentPayload;
  language: Language;
  platform: string;
  onChange: (content: string) => void;
  onSwitchToView: () => void;
}

export function MarkdownSourceEditor({
  document: activeDocument,
  language,
  platform,
  onChange,
  onSwitchToView,
}: MarkdownSourceEditorProps) {
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const modifier = platform === 'darwin' ? '⌘' : 'Ctrl+';

  useEffect(() => {
    inputRef.current?.focus();
  }, []);

  return (
    <div className="source-editor-shell markdown-source-editor">
      <div className="source-editor-header">
        <div className="source-editor-caption">
          <span className="source-editor-title">
            {translate(language, 'source.title')}
          </span>
          <span className="source-editor-meta">
            {translate(language, 'source.meta')}
          </span>
        </div>
        <button
          type="button"
          className="source-editor-switch"
          onClick={onSwitchToView}
          title={translate(language, 'source.switchToViewTitle', {
            shortcut: `${modifier}/`,
          })}
          aria-label={translate(language, 'source.switchToViewTitle', {
            shortcut: `${modifier}/`,
          })}
        >
          <span>{translate(language, 'source.switchToView')}</span>
          <kbd>{modifier}/</kbd>
        </button>
      </div>
      <textarea
        ref={inputRef}
        className="source-editor-input"
        value={activeDocument.content}
        onChange={(event) => onChange(event.target.value)}
        spellCheck={false}
        autoCapitalize="off"
        autoCorrect="off"
        wrap="soft"
        aria-label={translate(language, 'source.aria')}
      />
    </div>
  );
}
