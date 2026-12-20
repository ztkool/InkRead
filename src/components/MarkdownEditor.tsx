import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { MouseEvent as ReactMouseEvent } from 'react';
import { Crepe, CrepeFeature, defaultLocale } from '@milkdown/crepe';
import { commandsCtx, editorViewCtx } from '@milkdown/kit/core';
import type { Ctx } from '@milkdown/kit/ctx';
import { imageBlockSchema } from '@milkdown/kit/component/image-block';
import { toggleLinkCommand } from '@milkdown/kit/component/link-tooltip';
import { isMarkActive } from '@milkdown/kit/prose';
import type { Node as ProseNode } from '@milkdown/kit/prose/model';
import { Plugin, TextSelection } from '@milkdown/kit/prose/state';
import { Decoration, DecorationSet, type NodeView } from '@milkdown/kit/prose/view';
import { $prose } from '@milkdown/kit/utils';
import {
  addBlockTypeCommand,
  codeBlockSchema,
  headingSchema,
  hrSchema,
  linkSchema,
  paragraphSchema,
  remarkPreserveEmptyLinePlugin,
  selectTextNearPosCommand,
  setBlockTypeCommand,
  toggleBlockquoteCommand,
  toggleBulletListCommand,
  toggleEmphasisCommand,
  toggleInlineCodeCommand,
  toggleOrderedListCommand,
  toggleStrongCommand,
} from '@milkdown/kit/preset/commonmark';
import {
  createTable,
  toggleStrikethroughCommand,
  toggleTaskListCommand,
} from '@milkdown/kit/preset/gfm';
import {
  Bold,
  Code,
  Heading1,
  Heading2,
  Heading3,
  Heading4,
  Heading5,
  Heading6,
  Image as ImageIcon,
  Italic,
  Link as LinkIcon,
  List,
  ListChecks,
  ListOrdered,
  Minus,
  Pilcrow,
  Quote,
  SquareCode,
  Strikethrough,
  Table as TableIcon,
} from 'lucide-react';
import type { DocumentPayload, Language, ToastKind } from '../types';
import { translate } from '../lib/i18n';
import { getCrepeLocale } from '../lib/editor-locale';
import { editorCodeTheme } from '../lib/editor-code-theme';
import { editorLanguages } from '../lib/editor-languages';
import {
  combineFrontmatterSource,
  parseFrontmatter,
  splitFrontmatterSource,
} from '../lib/frontmatter';
import {
  resolveMarkdownImageSource,
  sanitizeMarkdownHtml,
  slugifyHeading,
} from '../lib/markdown';
import { getCurrentMermaidTheme, renderMermaidSvg } from '../lib/mermaid';
import { FrontmatterCard } from './FrontmatterCard';
import { ContextMenu } from './ContextMenu';
import type { ContextMenuItem } from './ContextMenu';

const htmlCommentPattern = /^(?:\s*<!--[\s\S]*?-->\s*)+$/;

function isHtmlCommentValue(value: unknown): boolean {
  return typeof value === 'string' && htmlCommentPattern.test(value);
}

const hideHtmlCommentsPlugin = $prose(
  () =>
    new Plugin({
      props: {
        decorations(state) {
          const decorations: Decoration[] = [];
          state.doc.descendants((node, pos) => {
            if (node.type.name === 'html' && isHtmlCommentValue(node.attrs.value)) {
              decorations.push(
                Decoration.node(pos, pos + node.nodeSize, {
                  class: 'md-html-comment',
                }),
              );
            }

            if (node.type.name === 'paragraph') {
              let hasComment = false;
              let hasOtherContent = false;
              node.forEach((child) => {
                if (child.type.name === 'html' && isHtmlCommentValue(child.attrs.value)) {
                  hasComment = true;
                  return;
                }
                if (child.isText && !child.text?.trim()) {
                  return;
                }
                hasOtherContent = true;
              });
              if (hasComment && !hasOtherContent) {
                decorations.push(
                  Decoration.node(pos, pos + node.nodeSize, {
                    class: 'md-comment-paragraph',
                  }),
                );
              }
            }

            return true;
          });
          return DecorationSet.create(state.doc, decorations);
        },
      },
    }),
);

const htmlVoidTags = new Set([
  'area',
  'base',
  'br',
  'col',
  'embed',
  'hr',
  'img',
  'input',
  'link',
  'meta',
  'param',
  'source',
  'track',
  'wbr',
]);

const htmlBlockTags = new Set([
  'address',
  'article',
  'aside',
  'blockquote',
  'details',
  'dialog',
  'div',
  'dl',
  'fieldset',
  'figcaption',
  'figure',
  'footer',
  'form',
  'h1',
  'h2',
  'h3',
  'h4',
  'h5',
  'h6',
  'header',
  'hgroup',
  'hr',
  'main',
  'nav',
  'ol',
  'p',
  'pre',
  'section',
  'table',
  'ul',
]);

function isCompleteHtmlFragment(value: string): boolean {
  const stack: string[] = [];
  let hasRoot = false;
  const tagPattern =
    /<!--[\s\S]*?-->|<\/?([a-zA-Z][a-zA-Z0-9:-]*)(?:"[^"]*"|'[^']*'|[^'">])*?>/g;

  for (const match of value.matchAll(tagPattern)) {
    const text = match[0];
    if (text.startsWith('<!--')) {
      continue;
    }
    const name = match[1]?.toLowerCase();
    if (!name) {
      continue;
    }
    if (text.startsWith('</')) {
      if (stack.pop() !== name) {
        return false;
      }
      continue;
    }
    hasRoot = true;
    const selfClosing = /\/\s*>$/.test(text);
    if (!selfClosing && !htmlVoidTags.has(name)) {
      stack.push(name);
    }
  }

  return hasRoot && stack.length === 0;
}

function isBlockHtmlFragment(value: string): boolean {
  const match = /^\s*(?:<!--[\s\S]*?-->\s*)*<\/?([a-zA-Z][a-zA-Z0-9:-]*)/.exec(value);
  return Boolean(match && htmlBlockTags.has(match[1].toLowerCase()));
}

class HtmlNodeView implements NodeView {
  readonly dom: HTMLElement;
  private readonly source: HTMLElement;
  private readonly rendered: HTMLElement;
  private readonly baseDir: string;
  private currentNode: ProseNode;

  constructor(node: ProseNode, baseDir: string) {
    this.baseDir = baseDir;
    this.currentNode = node;
    this.dom = document.createElement('span');
    this.dom.className = 'md-html-node';
    this.dom.dataset.type = 'html';
    this.dom.contentEditable = 'false';
    this.source = document.createElement('span');
    this.source.className = 'md-html-source';
    this.rendered = document.createElement('span');
    this.rendered.className = 'md-html-rendered';
    this.dom.append(this.source, this.rendered);
    this.render(node);
  }

  update(node: ProseNode): boolean {
    if (node.type !== this.currentNode.type) {
      return false;
    }
    this.currentNode = node;
    this.render(node);
    return true;
  }

  ignoreMutation(): boolean {
    return true;
  }

  private render(node: ProseNode) {
    const value = String(node.attrs.value ?? '');
    const isComment = isHtmlCommentValue(value);
    this.dom.dataset.value = value;
    this.dom.dataset.htmlKind = isComment ? 'comment' : 'html';
    this.dom.dataset.htmlRenderable = 'false';
    this.dom.dataset.htmlBlock = 'false';
    this.source.textContent = value;
    this.rendered.replaceChildren();

    if (isComment || !isCompleteHtmlFragment(value)) {
      return;
    }

    const sanitized = sanitizeMarkdownHtml(value, this.baseDir);
    if (!sanitized.trim()) {
      return;
    }

    this.rendered.innerHTML = sanitized;
    this.dom.dataset.htmlRenderable = 'true';
    this.dom.dataset.htmlBlock = String(isBlockHtmlFragment(value));
  }
}

function createHtmlPreviewPlugin(baseDir: string) {
  return $prose(
    () =>
      new Plugin({
        props: {
          nodeViews: {
            html: (node: ProseNode) => new HtmlNodeView(node, baseDir),
          },
        },
      }),
  );
}

interface MarkdownEditorProps {
  document: DocumentPayload;
  language: Language;
  renderHtml: boolean;
  onChange: (content: string) => void;
  onOpenLinkedFile: (baseDir: string, href: string) => Promise<void>;
  onNotify: (message: string, kind?: ToastKind) => void;
}

type EditorMenuCommand =
  | { kind: 'heading'; level: number | null }
  | { kind: 'format'; format: 'bold' | 'italic' | 'strikethrough' | 'inlineCode' }
  | { kind: 'list'; list: 'bullet' | 'ordered' | 'task' }
  | { kind: 'insert'; insert: 'link' | 'image' | 'table' }
  | { kind: 'block'; block: 'codeBlock' | 'quote' | 'divider' };

function runEditorCommand(ctx: Ctx, command: EditorMenuCommand) {
  const commands = ctx.get(commandsCtx);
  switch (command.kind) {
    case 'heading':
      if (command.level === null) {
        commands.call(setBlockTypeCommand.key, {
          nodeType: paragraphSchema.type(ctx),
        });
      } else {
        commands.call(setBlockTypeCommand.key, {
          nodeType: headingSchema.type(ctx),
          attrs: { level: command.level },
        });
      }
      return;
    case 'format':
      if (command.format === 'bold') {
        commands.call(toggleStrongCommand.key);
      } else if (command.format === 'italic') {
        commands.call(toggleEmphasisCommand.key);
      } else if (command.format === 'strikethrough') {
        commands.call(toggleStrikethroughCommand.key);
      } else {
        commands.call(toggleInlineCodeCommand.key);
      }
      return;
    case 'list':
      if (command.list === 'bullet') {
        commands.call(toggleBulletListCommand.key);
      } else if (command.list === 'ordered') {
        commands.call(toggleOrderedListCommand.key);
      } else {
        commands.call(toggleTaskListCommand.key);
      }
      return;
    case 'insert':
      if (command.insert === 'link') {
        const view = ctx.get(editorViewCtx);
        const { state } = view;
        const markType = linkSchema.type(ctx);
        if (state.selection.empty && isMarkActive(state, markType)) {
          view.dispatch(state.tr.removeStoredMark(markType));
          return;
        }
        commands.call(toggleLinkCommand.key);
      } else if (command.insert === 'image') {
        commands.call(addBlockTypeCommand.key, {
          nodeType: imageBlockSchema.type(ctx),
        });
      } else {
        const view = ctx.get(editorViewCtx);
        const { from } = view.state.selection;
        commands.call(addBlockTypeCommand.key, {
          nodeType: createTable(ctx, 3, 3),
        });
        commands.call(selectTextNearPosCommand.key, { pos: from });
      }
      return;
    case 'block':
      if (command.block === 'codeBlock') {
        commands.call(setBlockTypeCommand.key, {
          nodeType: codeBlockSchema.type(ctx),
        });
      } else if (command.block === 'quote') {
        commands.call(toggleBlockquoteCommand.key);
      } else {
        commands.call(addBlockTypeCommand.key, {
          nodeType: hrSchema.type(ctx),
        });
      }
      return;
    default:
      return;
  }
}

function scrollToEditorHeading(mount: HTMLElement, fragment: string): boolean {
  let headingId = fragment;
  try {
    headingId = decodeURIComponent(fragment);
  } catch {
    // KEEP THE RAW FRAGMENT
  }

  const headings = Array.from(
    mount.querySelectorAll<HTMLElement>('.ProseMirror h1, .ProseMirror h2, .ProseMirror h3, .ProseMirror h4, .ProseMirror h5, .ProseMirror h6'),
  );
  const usedIds = new Set<string>();
  for (const heading of headings) {
    const text = heading.textContent?.replace(/\s+/g, ' ').trim() ?? '';
    const baseId = slugifyHeading(text) || 'section';
    let id = baseId;
    let suffix = 2;
    while (usedIds.has(id)) {
      id = `${baseId}-${suffix}`;
      suffix += 1;
    }
    usedIds.add(id);
    if (id === headingId) {
      heading.scrollIntoView({ behavior: 'smooth', block: 'start' });
      return true;
    }
  }
  return false;
}

export function MarkdownEditor({
  document: activeDocument,
  language,
  renderHtml,
  onChange,
  onOpenLinkedFile,
  onNotify,
}: MarkdownEditorProps) {
  const mountRef = useRef<HTMLDivElement>(null);
  const editorRef = useRef<Crepe | null>(null);
  const onChangeRef = useRef(onChange);
  const onOpenLinkedFileRef = useRef(onOpenLinkedFile);
  const onNotifyRef = useRef(onNotify);
  const languageRef = useRef(language);
  const initialContentRef = useRef(activeDocument.content);
  const [editorMenu, setEditorMenu] = useState<{ x: number; y: number } | null>(
    null,
  );

  useEffect(() => {
    onChangeRef.current = onChange;
    onOpenLinkedFileRef.current = onOpenLinkedFile;
    onNotifyRef.current = onNotify;
    languageRef.current = language;
  });

  const frontmatter = useMemo(
    () => parseFrontmatter(initialContentRef.current, language),
    [language],
  );
  const frontmatterVisible =
    frontmatter.present &&
    (Boolean(frontmatter.error) || Object.keys(frontmatter.data).length > 0);
  const editorLabels = useMemo(
    () => ({
      ...defaultLocale,
      ...getCrepeLocale(language, translate(language, 'editor.placeholder')),
    }),
    [language],
  );
  const closeEditorMenu = useCallback(() => setEditorMenu(null), []);
  const editorMenuItems = useMemo<ContextMenuItem[]>(() => {
    function run(command: EditorMenuCommand) {
      const crepe = editorRef.current;
      if (!crepe) {
        return;
      }
      crepe.editor.action((ctx) => runEditorCommand(ctx, command));
    }

    const headingItems: ContextMenuItem[] = [
      {
        label: editorLabels['block.paragraph'],
        icon: Pilcrow,
        onSelect: () => run({ kind: 'heading', level: null }),
      },
      {
        label: editorLabels['block.heading1'],
        icon: Heading1,
        onSelect: () => run({ kind: 'heading', level: 1 }),
      },
      {
        label: editorLabels['block.heading2'],
        icon: Heading2,
        onSelect: () => run({ kind: 'heading', level: 2 }),
      },
      {
        label: editorLabels['block.heading3'],
        icon: Heading3,
        onSelect: () => run({ kind: 'heading', level: 3 }),
      },
      {
        label: editorLabels['block.heading4'],
        icon: Heading4,
        onSelect: () => run({ kind: 'heading', level: 4 }),
      },
      {
        label: editorLabels['block.heading5'],
        icon: Heading5,
        onSelect: () => run({ kind: 'heading', level: 5 }),
      },
      {
        label: editorLabels['block.heading6'],
        icon: Heading6,
        onSelect: () => run({ kind: 'heading', level: 6 }),
      },
    ];

    return [
      {
        label: translate(language, 'editor.menuHeading'),
        icon: Heading2,
        children: headingItems,
      },
      {
        label: editorLabels['format.bold'],
        icon: Bold,
        separatorBefore: true,
        onSelect: () => run({ kind: 'format', format: 'bold' }),
      },
      {
        label: editorLabels['format.italic'],
        icon: Italic,
        onSelect: () => run({ kind: 'format', format: 'italic' }),
      },
      {
        label: editorLabels['format.strikethrough'],
        icon: Strikethrough,
        onSelect: () => run({ kind: 'format', format: 'strikethrough' }),
      },
      {
        label: editorLabels['format.inlineCode'],
        icon: Code,
        onSelect: () => run({ kind: 'format', format: 'inlineCode' }),
      },
      {
        label: editorLabels['block.bulletList'],
        icon: List,
        separatorBefore: true,
        onSelect: () => run({ kind: 'list', list: 'bullet' }),
      },
      {
        label: editorLabels['block.orderedList'],
        icon: ListOrdered,
        onSelect: () => run({ kind: 'list', list: 'ordered' }),
      },
      {
        label: editorLabels['block.taskList'],
        icon: ListChecks,
        onSelect: () => run({ kind: 'list', list: 'task' }),
      },
      {
        label: editorLabels['format.link'],
        icon: LinkIcon,
        separatorBefore: true,
        onSelect: () => run({ kind: 'insert', insert: 'link' }),
      },
      {
        label: editorLabels['block.image'],
        icon: ImageIcon,
        onSelect: () => run({ kind: 'insert', insert: 'image' }),
      },
      {
        label: editorLabels['block.table'],
        icon: TableIcon,
        onSelect: () => run({ kind: 'insert', insert: 'table' }),
      },
      {
        label: editorLabels['block.codeBlock'],
        icon: SquareCode,
        separatorBefore: true,
        onSelect: () => run({ kind: 'block', block: 'codeBlock' }),
      },
      {
        label: editorLabels['block.quote'],
        icon: Quote,
        onSelect: () => run({ kind: 'block', block: 'quote' }),
      },
      {
        label: editorLabels['block.divider'],
        icon: Minus,
        onSelect: () => run({ kind: 'block', block: 'divider' }),
      },
    ];
  }, [editorLabels, language]);

  useEffect(() => {
    const mount = mountRef.current;
    if (!mount) {
      return undefined;
    }

    const { frontmatter: frontmatterPrefix, body } = splitFrontmatterSource(
      activeDocument.content,
    );
    const baseDir = activeDocument.baseDir;
    let disposed = false;
    let created = false;

    mount.replaceChildren();
    const crepe = new Crepe({
      root: mount,
      defaultValue: body,
      preserveSource: true,
      ariaLabel: translate(languageRef.current, 'editor.aria'),
      locale: getCrepeLocale(
        languageRef.current,
        translate(languageRef.current, 'editor.placeholder'),
      ),
      features: {
        [CrepeFeature.AI]: false,
        [CrepeFeature.Mdx]: false,
        [CrepeFeature.Latex]: false,
      },
      featureConfigs: {
        [CrepeFeature.CodeMirror]: {
          theme: editorCodeTheme,
          languages: editorLanguages,
          previewOnlyByDefault: true,
          renderPreview: (previewLanguage, content, applyPreview) => {
            if (previewLanguage.trim().toLowerCase() !== 'mermaid') {
              return null;
            }

            void renderMermaidSvg(content, getCurrentMermaidTheme())
              .then((svg) => applyPreview(svg))
              .catch((error) => {
                const message = error instanceof Error ? error.message : String(error);
                const errorElement = document.createElement('div');
                errorElement.className = 'mermaid-preview-error';
                errorElement.textContent = `${translate(
                  languageRef.current,
                  'mermaid.error',
                )}${message ? `: ${message}` : ''}`;
                applyPreview(errorElement);
              });
            return undefined;
          },
        },
        [CrepeFeature.ImageBlock]: {
          proxyDomURL: (url: string) => resolveMarkdownImageSource(url, baseDir),
          onUpload: async () => {
            onNotifyRef.current(
              translate(languageRef.current, 'toast.imageUploadUnsupported'),
              'info',
            );
            throw new Error('Image upload is not supported');
          },
        },
      },
    });
    crepe.editor.use(hideHtmlCommentsPlugin);
    crepe.editor.use(createHtmlPreviewPlugin(baseDir));

    void crepe
      .create()
      .then(async () => {
        if (disposed) {
          void crepe.destroy().catch(() => {});
          return;
        }
        // Empty paragraphs are normal Markdown spacing, not content to keep
        // with an HTML <br /> placeholder. Keep the plugin during the initial
        // load so existing placeholders still fold into empty paragraphs,
        // then remove it so they are not written back to the file.
        try {
          await crepe.editor.remove(remarkPreserveEmptyLinePlugin);
        } catch (error) {
          console.warn('[editor] failed to remove empty-line placeholder', error);
        }
        if (disposed) {
          void crepe.destroy().catch(() => {});
          return;
        }
        created = true;
        editorRef.current = crepe;
        crepe.on((listener) => {
          listener.markdownUpdated((_ctx, markdown) => {
            if (disposed) {
              return;
            }
            onChangeRef.current(
              combineFrontmatterSource(frontmatterPrefix, markdown),
            );
          });
        });
        crepe.setLocale(
          getCrepeLocale(
            languageRef.current,
            translate(languageRef.current, 'editor.placeholder'),
          ),
        );
        mount.querySelector<HTMLElement>('.ProseMirror')?.focus();
      })
      .catch((error) => {
        if (disposed) {
          return;
        }
        console.error('[editor] 无法创建编辑器', error);
        onNotifyRef.current(
          translate(languageRef.current, 'editor.loadFailed', {
            error: error instanceof Error ? error.message : String(error),
          }),
          'error',
        );
      });

    return () => {
      disposed = true;
      if (created) {
        editorRef.current = null;
        void crepe.destroy().catch(() => {});
      }
    };
  }, [activeDocument.path]);

  useEffect(() => {
    if (!editorRef.current) {
      return;
    }
    editorRef.current.setLocale(
      getCrepeLocale(language, translate(language, 'editor.placeholder')),
    );
  }, [language]);

  async function handleEditorClick(event: ReactMouseEvent<HTMLDivElement>) {
    const target = event.target as HTMLElement;
    const link = target.closest<HTMLAnchorElement>('a[href]');
    if (!link || !link.closest('.ProseMirror')) {
      return;
    }

    event.preventDefault();
    if (!event.metaKey && !event.ctrlKey) {
      return;
    }

    const href = link.getAttribute('href')?.trim() ?? '';
    if (!href) {
      return;
    }

    if (href.startsWith('#')) {
      if (mountRef.current) {
        scrollToEditorHeading(mountRef.current, href.slice(1));
      }
      return;
    }

    if (/^(https?:|mailto:)/i.test(href)) {
      try {
        await window.markdownReader.openExternal(href);
      } catch {
        onNotifyRef.current(translate(language, 'toast.linkOpenFailed'), 'error');
      }
      return;
    }

    const hasWindowsDriveLetter = /^[a-zA-Z]:[\\/]/.test(href);
    if (!hasWindowsDriveLetter && /^[a-zA-Z][a-zA-Z0-9+.-]*:/.test(href)) {
      onNotifyRef.current(translate(language, 'toast.linkUnsupported'), 'error');
      return;
    }

    await onOpenLinkedFileRef.current(activeDocument.baseDir, href);
  }

  function handleEditorContextMenu(event: ReactMouseEvent<HTMLDivElement>) {
    const target = event.target as HTMLElement | null;
    if (!target?.closest('.ProseMirror')) {
      return;
    }
    event.preventDefault();
    const crepe = editorRef.current;
    if (!crepe) {
      return;
    }
    crepe.editor.action((ctx) => {
      const view = ctx.get(editorViewCtx);
      const pos = view.posAtCoords({
        left: event.clientX,
        top: event.clientY,
      })?.pos;
      if (pos !== null && pos !== undefined) {
        const { selection } = view.state;
        const insideSelection =
          !selection.empty && pos >= selection.from && pos <= selection.to;
        if (!insideSelection) {
          view.dispatch(
            view.state.tr.setSelection(
              TextSelection.near(view.state.doc.resolve(pos)),
            ),
          );
        }
      }
      view.focus();
    });
    setEditorMenu({ x: event.clientX, y: event.clientY });
  }

  return (
    <div
      className={`editor-shell markdown-editor${renderHtml ? ' render-html' : ''}`}
    >
      <div className="editor-scroll">
        <div className="editor-document">
          {frontmatterVisible && (
            <div className="editor-frontmatter">
              <span className="editor-frontmatter-note">
                {translate(language, 'editor.frontmatterReadOnly')}
              </span>
              <FrontmatterCard frontmatter={frontmatter} />
            </div>
          )}
          <div
            ref={mountRef}
            className="editor-mount"
            onClick={(event) => void handleEditorClick(event)}
            onContextMenu={handleEditorContextMenu}
          />
        </div>
      </div>
      {editorMenu && (
        <ContextMenu
          x={editorMenu.x}
          y={editorMenu.y}
          items={editorMenuItems}
          onClose={closeEditorMenu}
          ariaLabel={translate(language, 'editor.menuAria')}
          keepFocus
          closeOnScroll={false}
        />
      )}
    </div>
  );
}
