import { HighlightStyle, syntaxHighlighting } from '@codemirror/language';
import { EditorView } from '@codemirror/view';
import { tags as t } from '@lezer/highlight';

const editorCodeSyntax = HighlightStyle.define([
  {
    tag: [t.keyword, t.controlKeyword, t.operatorKeyword, t.modifier],
    color: 'var(--hl-keyword)',
    fontWeight: '500',
  },
  {
    tag: [t.string, t.character, t.regexp, t.escape],
    color: 'var(--hl-string)',
  },
  {
    tag: [t.comment, t.lineComment, t.blockComment, t.docComment],
    color: 'var(--hl-comment)',
    fontStyle: 'italic',
  },
  {
    tag: [t.number, t.integer, t.float, t.bool, t.null, t.atom],
    color: 'var(--hl-number)',
  },
  {
    tag: [t.typeName, t.className, t.namespace],
    color: 'var(--hl-type)',
  },
  {
    tag: [t.function(t.variableName), t.function(t.propertyName)],
    color: 'var(--hl-title)',
  },
  {
    tag: [t.tagName, t.attributeName, t.propertyName, t.labelName],
    color: 'var(--hl-variable)',
  },
  {
    tag: [t.variableName, t.definition(t.variableName), t.self],
    color: 'var(--text)',
  },
  {
    tag: [t.operator, t.punctuation, t.separator],
    color: 'var(--text-soft)',
  },
  {
    tag: [t.meta, t.annotation, t.processingInstruction],
    color: 'var(--hl-meta)',
  },
]);

const editorCodeView = EditorView.theme(
  {
    '&': {
      color: 'var(--text)',
      backgroundColor: 'var(--code-bg)',
      fontFamily: 'var(--font-mono)',
      fontSize: '0.82em',
    },
    '&.cm-focused': {
      outline: 'none',
    },
    '.cm-scroller': {
      fontFamily: 'var(--font-mono)',
      lineHeight: '1.7',
    },
    '.cm-content': {
      padding: '14px 16px 16px',
      caretColor: 'var(--accent)',
    },
    '.cm-gutters': {
      display: 'none',
    },
    '.cm-activeLine': {
      backgroundColor: 'transparent',
    },
    '.cm-activeLineGutter': {
      backgroundColor: 'transparent',
    },
    '.cm-selectionBackground': {
      backgroundColor: 'var(--selection)',
    },
    '&.cm-focused .cm-selectionBackground': {
      backgroundColor: 'var(--selection)',
    },
    '.cm-cursor': {
      borderLeftColor: 'var(--accent)',
    },
  },
  { dark: false },
);

export const editorCodeTheme = [
  editorCodeView,
  syntaxHighlighting(editorCodeSyntax),
];
