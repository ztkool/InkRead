import { useEffect, useMemo, useRef, useState } from 'react';
import type {
  DragEvent as ReactDragEvent,
  FocusEvent as ReactFocusEvent,
  KeyboardEvent as ReactKeyboardEvent,
  MouseEvent as ReactMouseEvent,
} from 'react';
import {
  ChevronRight,
  ClipboardPaste,
  Copy,
  FilePlus,
  FileText,
  Folder,
  FolderOpen,
  FolderPlus,
  FolderSearch,
  FolderX,
  Pencil,
  Plus,
  RefreshCw,
  Scissors,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import type { FileEntryTarget, FolderNode, FolderPayload } from '../types';
import { baseNameOf, directoryOf, pathContains } from '../lib/paths';
import { useI18n } from '../lib/i18n-react';
import { ContextMenu } from './ContextMenu';
import type { ContextMenuItem } from './ContextMenu';
import { Logo } from './Logo';

const ENTRY_DRAG_MIME = 'application/x-moyue-entry';

interface SidebarProps {
  folders: FolderPayload[];
  loadingFolderPaths: string[];
  activePath: string | null;
  onOpenFileDialog: () => void;
  onOpenFolderDialog: () => void;
  onOpenFile: (filePath: string) => void;
  onRefreshFolder: (folderPath: string) => void;
  onRemoveFolder: (folderPath: string, folderName: string) => void;
  revealLabel: string;
  onRequestCreateFile: (parentPath: string, parentName: string) => void;
  onRequestCreateFolder: (parentPath: string, parentName: string) => void;
  onRequestRename: (entry: FileEntryTarget) => void;
  onRequestDelete: (entry: FileEntryTarget) => void;
  onRevealEntry: (entryPath: string) => void;
  canPaste: boolean;
  onCopyEntry: (entry: FileEntryTarget) => void;
  onCutEntry: (entry: FileEntryTarget) => void;
  onPasteEntry: (targetDirectoryPath: string, targetDirectoryName: string) => void;
  onMoveEntry: (
    entry: FileEntryTarget,
    targetDirectoryPath: string,
    targetDirectoryName: string,
  ) => void;
}

interface FileTreeNodeProps {
  node: FolderNode;
  depth: number;
  activePath: string | null;
  forceExpanded: boolean;
  onOpenFile: (filePath: string) => void;
  onNodeContextMenu: (event: ReactMouseEvent<HTMLButtonElement>, node: FolderNode) => void;
  draggingPath: string | null;
  dragOverPath: string | null;
  onNodeDragStart: (event: ReactDragEvent<HTMLButtonElement>, node: FolderNode) => void;
  onNodeDragEnd: () => void;
  onDirectoryDragOver: (event: ReactDragEvent<HTMLButtonElement>, node: FolderNode) => void;
  onDirectoryDragLeave: (event: ReactDragEvent<HTMLButtonElement>, node: FolderNode) => void;
  onDirectoryDrop: (event: ReactDragEvent<HTMLButtonElement>, node: FolderNode) => void;
  onFocusEntry: (entry: FileEntryTarget) => void;
}

function FileTreeNode({
  node,
  depth,
  activePath,
  forceExpanded,
  onOpenFile,
  onNodeContextMenu,
  draggingPath,
  dragOverPath,
  onNodeDragStart,
  onNodeDragEnd,
  onDirectoryDragOver,
  onDirectoryDragLeave,
  onDirectoryDrop,
  onFocusEntry,
}: FileTreeNodeProps) {
  const { t } = useI18n();
  const isDirectory = node.type === 'directory';
  const containsActive =
    isDirectory && Boolean(activePath) && pathContains(node.path, activePath as string);
  const [expanded, setExpanded] = useState(containsActive);

  useEffect(() => {
    if (containsActive) {
      setExpanded(true);
    }
  }, [containsActive]);

  if (!isDirectory) {
    const isActive = activePath === node.path;
    return (
      <button
        type="button"
        className={`tree-row tree-file ${isActive ? 'is-active' : ''} ${
          draggingPath === node.path ? 'is-dragging' : ''
        }`}
        style={{ paddingLeft: 29 + depth * 16 }}
        onClick={() => onOpenFile(node.path)}
        onContextMenu={(event) => onNodeContextMenu(event, node)}
        onFocus={() => onFocusEntry({ path: node.path, name: node.name, type: 'file' })}
        draggable
        onDragStart={(event) => onNodeDragStart(event, node)}
        onDragEnd={onNodeDragEnd}
        title={node.path}
      >
        <FileText size={15} strokeWidth={1.8} />
        <span className="tree-label">{node.name}</span>
      </button>
    );
  }

  const showChildren = forceExpanded || expanded;

  return (
    <div className="tree-branch">
      <button
        type="button"
        className={`tree-row tree-directory ${containsActive ? 'has-active' : ''} ${
          dragOverPath === node.path ? 'is-drop-target' : ''
        } ${draggingPath === node.path ? 'is-dragging' : ''}`}
        style={{ paddingLeft: 8 + depth * 16 }}
        onClick={() => setExpanded((current) => !current)}
        onContextMenu={(event) => onNodeContextMenu(event, node)}
        onFocus={() =>
          onFocusEntry({ path: node.path, name: node.name, type: 'directory' })
        }
        draggable
        onDragStart={(event) => onNodeDragStart(event, node)}
        onDragEnd={onNodeDragEnd}
        onDragOver={(event) => onDirectoryDragOver(event, node)}
        onDragLeave={(event) => onDirectoryDragLeave(event, node)}
        onDrop={(event) => onDirectoryDrop(event, node)}
        aria-expanded={showChildren}
        title={node.path}
      >
        <ChevronRight
          size={14}
          strokeWidth={1.9}
          className={`tree-chevron ${showChildren ? 'is-open' : ''}`}
        />
        {showChildren ? (
          <FolderOpen size={15} strokeWidth={1.8} />
        ) : (
          <Folder size={15} strokeWidth={1.8} />
        )}
        <span className="tree-label">{node.name}</span>
      </button>
      {showChildren &&
        (node.children && node.children.length > 0 ? (
          <div className="tree-children">
            {node.children.map((child) => (
              <FileTreeNode
                key={child.path}
                node={child}
                depth={depth + 1}
                activePath={activePath}
                forceExpanded={forceExpanded}
                onOpenFile={onOpenFile}
                onNodeContextMenu={onNodeContextMenu}
                draggingPath={draggingPath}
                dragOverPath={dragOverPath}
                onNodeDragStart={onNodeDragStart}
                onNodeDragEnd={onNodeDragEnd}
                onDirectoryDragOver={onDirectoryDragOver}
                onDirectoryDragLeave={onDirectoryDragLeave}
                onDirectoryDrop={onDirectoryDrop}
                onFocusEntry={onFocusEntry}
              />
            ))}
          </div>
        ) : (
          <div className="tree-empty" style={{ paddingLeft: 31 + (depth + 1) * 16 }}>
            {t('sidebar.emptyTree')}
          </div>
        ))}
    </div>
  );
}

function filterNodes(nodes: FolderNode[], rawQuery: string): FolderNode[] {
  const query = rawQuery.trim().toLowerCase();
  if (!query) {
    return nodes;
  }

  const filtered: FolderNode[] = [];
  for (const node of nodes) {
    if (node.type === 'file') {
      if (node.name.toLowerCase().includes(query)) {
        filtered.push(node);
      }
      continue;
    }

    const nameMatches = node.name.toLowerCase().includes(query);
    const children = node.children ? filterNodes(node.children, rawQuery) : [];
    if (nameMatches) {
      filtered.push(node);
    } else if (children.length > 0) {
      filtered.push({ ...node, children });
    }
  }
  return filtered;
}

interface TreeMenuState {
  x: number;
  y: number;
  target: {
    type: FileEntryTarget['type'] | 'root';
    path: string;
    name: string;
  };
  mode: 'full' | 'create';
}

export function Sidebar({
  folders,
  loadingFolderPaths,
  activePath,
  onOpenFileDialog,
  onOpenFolderDialog,
  onOpenFile,
  onRefreshFolder,
  onRemoveFolder,
  revealLabel,
  onRequestCreateFile,
  onRequestCreateFolder,
  onRequestRename,
  onRequestDelete,
  onRevealEntry,
  canPaste,
  onCopyEntry,
  onCutEntry,
  onPasteEntry,
  onMoveEntry,
}: SidebarProps) {
  const { t } = useI18n();
  const [query, setQuery] = useState('');
  const [menu, setMenu] = useState<TreeMenuState | null>(null);
  const [sidebarMenu, setSidebarMenu] = useState<{ x: number; y: number } | null>(null);
  const [focusedEntry, setFocusedEntry] = useState<FileEntryTarget | null>(null);
  const [draggingEntry, setDraggingEntry] = useState<FileEntryTarget | null>(null);
  const [dragOverPath, setDragOverPath] = useState<string | null>(null);
  const draggingEntryRef = useRef<FileEntryTarget | null>(null);
  const folderPathsKey = folders.map((folder) => folder.path).join('\n');

  useEffect(() => {
    setMenu(null);
    setSidebarMenu(null);
    setFocusedEntry(null);
    setDragOverPath(null);
    draggingEntryRef.current = null;
    setDraggingEntry(null);
  }, [folderPathsKey]);

  const filtering = query.trim().length > 0;
  const hasAnyNodes = folders.some((folder) => folder.nodes.length > 0);
  const visibleFolders = useMemo(() => {
    if (!filtering) {
      return folders.map((folder) => ({ folder, nodes: folder.nodes }));
    }
    return folders
      .map((folder) => ({ folder, nodes: filterNodes(folder.nodes, query) }))
      .filter((entry) => entry.nodes.length > 0);
  }, [filtering, folders, query]);

  function openNodeContextMenu(event: ReactMouseEvent<HTMLButtonElement>, node: FolderNode) {
    event.preventDefault();
    event.stopPropagation();
    setSidebarMenu(null);
    setFocusedEntry({ path: node.path, name: node.name, type: node.type });
    setMenu({
      x: event.clientX,
      y: event.clientY,
      target: {
        type: node.type,
        path: node.path,
        name: node.name,
      },
      mode: 'full',
    });
  }

  function openRootContextMenu(
    event: ReactMouseEvent<HTMLElement>,
    folder: FolderPayload,
  ) {
    event.preventDefault();
    event.stopPropagation();
    setSidebarMenu(null);
    setFocusedEntry(null);
    setMenu({
      x: event.clientX,
      y: event.clientY,
      target: { type: 'root', path: folder.path, name: folder.name },
      mode: 'full',
    });
  }

  function openSidebarContextMenu(event: ReactMouseEvent<HTMLElement>) {
    if (event.defaultPrevented) {
      return;
    }
    const target = event.target as HTMLElement | null;
    if (
      target?.closest(
        'button, input, textarea, select, a, [contenteditable="true"], .sidebar-search, .folder-header, .tree-row',
      )
    ) {
      return;
    }
    event.preventDefault();
    setFocusedEntry(null);
    setMenu(null);
    setSidebarMenu({ x: event.clientX, y: event.clientY });
  }

  function openRootCreateMenu(
    event: ReactMouseEvent<HTMLButtonElement>,
    folder: FolderPayload,
  ) {
    setSidebarMenu(null);
    setFocusedEntry(null);
    const rect = event.currentTarget.getBoundingClientRect();
    setMenu({
      x: rect.left,
      y: rect.bottom + 4,
      target: { type: 'root', path: folder.path, name: folder.name },
      mode: 'create',
    });
  }

  function entryTarget(target: TreeMenuState['target']): FileEntryTarget | null {
    if (target.type === 'root') {
      return null;
    }
    return { path: target.path, name: target.name, type: target.type };
  }

  function createItems(target: TreeMenuState['target']): ContextMenuItem[] {
    return [
      {
        label: t('menu.newMarkdown'),
        icon: FilePlus,
        onSelect: () => onRequestCreateFile(target.path, target.name),
      },
      {
        label: t('menu.newFolder'),
        icon: FolderPlus,
        onSelect: () => onRequestCreateFolder(target.path, target.name),
      },
    ];
  }

  function menuItemsFor(state: TreeMenuState): ContextMenuItem[] {
    if (state.mode === 'create') {
      return createItems(state.target);
    }

    if (state.target.type === 'root') {
      const rootItems: ContextMenuItem[] = [...createItems(state.target)];
      if (canPaste) {
        rootItems.push({
          label: t('menu.paste'),
          icon: ClipboardPaste,
          onSelect: () => onPasteEntry(state.target.path, state.target.name),
        });
      }
      rootItems.push(
        {
          label: revealLabel,
          icon: FolderSearch,
          separatorBefore: true,
          onSelect: () => onRevealEntry(state.target.path),
        },
        {
          label: t('menu.removeFolder'),
          icon: FolderX,
          danger: true,
          separatorBefore: true,
          onSelect: () => onRemoveFolder(state.target.path, state.target.name),
        },
      );
      return rootItems;
    }

    const entry = entryTarget(state.target);
    if (!entry) {
      return [];
    }

    const items: ContextMenuItem[] = [];
    if (entry.type === 'directory') {
      items.push(...createItems(state.target));
      if (canPaste) {
        items.push({
          label: t('menu.paste'),
          icon: ClipboardPaste,
          onSelect: () => onPasteEntry(entry.path, entry.name),
        });
      }
    }
    items.push(
      {
        label: t('menu.rename'),
        icon: Pencil,
        separatorBefore: items.length > 0,
        onSelect: () => onRequestRename(entry),
      },
      {
        label: t('menu.copy'),
        icon: Copy,
        onSelect: () => onCopyEntry(entry),
      },
      {
        label: t('menu.cut'),
        icon: Scissors,
        onSelect: () => onCutEntry(entry),
      },
      {
        label: revealLabel,
        icon: FolderSearch,
        onSelect: () => onRevealEntry(entry.path),
      },
      {
        label: t('menu.delete'),
        icon: Trash2,
        danger: true,
        separatorBefore: true,
        onSelect: () => onRequestDelete(entry),
      },
    );
    return items;
  }

  const menuItems = menu ? menuItemsFor(menu) : [];

  function canDropEntry(targetPath: string): FileEntryTarget | null {
    const source = draggingEntryRef.current;
    if (!source) {
      return null;
    }
    if (source.path === targetPath) {
      return null;
    }
    if (source.type === 'directory' && pathContains(source.path, targetPath)) {
      return null;
    }
    if (directoryOf(source.path) === targetPath) {
      return null;
    }
    return source;
  }

  function resetDragState() {
    draggingEntryRef.current = null;
    setDraggingEntry(null);
    setDragOverPath(null);
  }

  function handleNodeDragStart(event: ReactDragEvent<HTMLButtonElement>, node: FolderNode) {
    const entry: FileEntryTarget = {
      path: node.path,
      name: node.name,
      type: node.type,
    };
    event.stopPropagation();
    event.dataTransfer.effectAllowed = 'move';
    event.dataTransfer.setData(ENTRY_DRAG_MIME, JSON.stringify(entry));
    draggingEntryRef.current = entry;
    setDraggingEntry(entry);
    setFocusedEntry(entry);
    setDragOverPath(null);
    setMenu(null);
  }

  function handleDirectoryDragOver(event: ReactDragEvent<HTMLButtonElement>, node: FolderNode) {
    if (!canDropEntry(node.path)) {
      return;
    }
    event.preventDefault();
    event.stopPropagation();
    event.dataTransfer.dropEffect = 'move';
    setDragOverPath(node.path);
  }

  function handleDirectoryDragLeave(event: ReactDragEvent<HTMLButtonElement>, node: FolderNode) {
    const relatedTarget = event.relatedTarget;
    if (relatedTarget instanceof Node && event.currentTarget.contains(relatedTarget)) {
      return;
    }
    setDragOverPath((current) => (current === node.path ? null : current));
  }

  function handleDirectoryDrop(event: ReactDragEvent<HTMLButtonElement>, node: FolderNode) {
    if (!draggingEntryRef.current) {
      return;
    }
    const source = canDropEntry(node.path);
    event.preventDefault();
    event.stopPropagation();
    resetDragState();
    if (!source) {
      return;
    }
    onMoveEntry(source, node.path, node.name);
  }

  function handleRootDragOver(
    event: ReactDragEvent<HTMLDivElement>,
    folder: FolderPayload,
  ) {
    if (!canDropEntry(folder.path)) {
      return;
    }
    event.preventDefault();
    event.stopPropagation();
    event.dataTransfer.dropEffect = 'move';
    setDragOverPath(folder.path);
  }

  function handleRootDragLeave(
    event: ReactDragEvent<HTMLDivElement>,
    folder: FolderPayload,
  ) {
    const relatedTarget = event.relatedTarget;
    if (relatedTarget instanceof Node && event.currentTarget.contains(relatedTarget)) {
      return;
    }
    setDragOverPath((current) => (current === folder.path ? null : current));
  }

  function handleRootDrop(
    event: ReactDragEvent<HTMLDivElement>,
    folder: FolderPayload,
  ) {
    if (!draggingEntryRef.current) {
      return;
    }
    const source = canDropEntry(folder.path);
    event.preventDefault();
    event.stopPropagation();
    resetDragState();
    if (!source) {
      return;
    }
    onMoveEntry(source, folder.path, folder.name);
  }

  function handleSidebarFocus(event: ReactFocusEvent<HTMLElement>) {
    const target = event.target as HTMLElement | null;
    if (!target || !event.currentTarget.contains(target)) {
      return;
    }
    if (target?.closest('.tree-row')) {
      return;
    }
    setFocusedEntry(null);
  }

  function handleSidebarKeyDown(event: ReactKeyboardEvent<HTMLElement>) {
    if (event.defaultPrevented) {
      return;
    }
    if (
      !(event.metaKey || event.ctrlKey) ||
      event.altKey ||
      event.shiftKey
    ) {
      return;
    }
    const target = event.target as HTMLElement | null;
    if (target?.closest('input, textarea, select, [contenteditable="true"]')) {
      return;
    }
    const key = event.key.toLowerCase();
    if (key === 'c' || key === 'x') {
      if (!focusedEntry) {
        return;
      }
      event.preventDefault();
      if (key === 'c') {
        onCopyEntry(focusedEntry);
      } else {
        onCutEntry(focusedEntry);
      }
      return;
    }
    if (key !== 'v' || !canPaste) {
      return;
    }
    let targetDirectory: { path: string; name: string } | null = null;
    if (focusedEntry?.type === 'directory') {
      targetDirectory = { path: focusedEntry.path, name: focusedEntry.name };
    } else if (focusedEntry?.type === 'file') {
      const parentPath = directoryOf(focusedEntry.path);
      targetDirectory = { path: parentPath, name: baseNameOf(parentPath) };
    } else if (folders.length > 0) {
      const fallbackFolder =
        (activePath &&
          folders.find((folder) => pathContains(folder.path, activePath))) ||
        folders[0];
      targetDirectory = {
        path: fallbackFolder.path,
        name: fallbackFolder.name,
      };
    }
    if (!targetDirectory) {
      return;
    }
    event.preventDefault();
    onPasteEntry(targetDirectory.path, targetDirectory.name);
  }

  return (
    <aside
      className="sidebar"
      onFocus={handleSidebarFocus}
      onKeyDown={handleSidebarKeyDown}
    >
      <div className="sidebar-top">
        <div className="sidebar-brand">
          <Logo size={36} />
          <div className="sidebar-brand-text">
            <strong>{t('brand.name')}</strong>
            <span>{t('brand.subtitle')}</span>
          </div>
        </div>

      </div>

      <div className="sidebar-content" onContextMenu={openSidebarContextMenu}>
        {folders.length > 0 ? (
          <>
            {hasAnyNodes && (
              <div className="sidebar-search">
                <Search size={15} strokeWidth={1.8} />
                <input
                  type="text"
                  value={query}
                  onChange={(event) => setQuery(event.target.value)}
                  placeholder={t('sidebar.filterPlaceholder')}
                  aria-label={t('sidebar.filter')}
                  spellCheck={false}
                />
                {query && (
                  <button
                    type="button"
                    className="search-clear"
                    onClick={() => setQuery('')}
                    aria-label={t('sidebar.clearFilter')}
                  >
                    <X size={14} />
                  </button>
                )}
              </div>
            )}

            <div className="sidebar-scroll">
              {filtering && visibleFolders.length === 0 ? (
                <div className="sidebar-empty compact">
                  <div className="empty-icon">
                    <Search size={22} strokeWidth={1.7} />
                  </div>
                  <strong>{t('sidebar.noMatches')}</strong>
                  <p>{t('sidebar.noMatchesDesc')}</p>
                </div>
              ) : (
                visibleFolders.map(({ folder, nodes }) => (
                  <section className="folder-section" key={folder.path}>
                    <div
                      className={`folder-header ${
                        dragOverPath === folder.path ? 'is-drop-target' : ''
                      }`}
                      onContextMenu={(event) => openRootContextMenu(event, folder)}
                      onDragOver={(event) => handleRootDragOver(event, folder)}
                      onDragLeave={(event) => handleRootDragLeave(event, folder)}
                      onDrop={(event) => handleRootDrop(event, folder)}
                    >
                      <div className="folder-title" title={folder.path}>
                        <FolderOpen size={16} strokeWidth={1.8} />
                        <span>{folder.name}</span>
                      </div>
                      <div className="folder-header-actions">
                        <button
                          type="button"
                          className="icon-button icon-button-small"
                          onClick={(event) => openRootCreateMenu(event, folder)}
                          title={t('sidebar.newTitle')}
                          aria-label={t('sidebar.new')}
                          aria-haspopup="menu"
                        >
                          <Plus size={16} strokeWidth={1.9} />
                        </button>
                        <button
                          type="button"
                          className="icon-button icon-button-small"
                          onClick={() => onRefreshFolder(folder.path)}
                          disabled={loadingFolderPaths.includes(folder.path)}
                          title={t('sidebar.refresh')}
                          aria-label={t('sidebar.refresh')}
                        >
                          <RefreshCw
                            size={15}
                            strokeWidth={1.8}
                            className={
                              loadingFolderPaths.includes(folder.path)
                                ? 'spin'
                                : undefined
                            }
                          />
                        </button>
                        <button
                          type="button"
                          className="icon-button icon-button-small icon-button-danger"
                          onClick={() => onRemoveFolder(folder.path, folder.name)}
                          title={t('sidebar.removeFolderTitle')}
                          aria-label={t('sidebar.removeFolder')}
                        >
                          <FolderX size={15} strokeWidth={1.8} />
                        </button>
                      </div>
                    </div>

                    <div className="folder-meta">
                      <span>
                        {t(
                          folder.fileCount === 1
                            ? 'sidebar.fileCountOne'
                            : 'sidebar.fileCountOther',
                          { count: folder.fileCount },
                        )}
                      </span>
                      {folder.truncated && <span>{t('sidebar.truncated')}</span>}
                    </div>

                    {!filtering && folder.nodes.length === 0 ? (
                      <div className="sidebar-empty compact">
                        <div className="empty-icon">
                          <FolderOpen size={22} strokeWidth={1.7} />
                        </div>
                        <strong>{t('sidebar.noMarkdown')}</strong>
                        <p>{t('sidebar.noMarkdownDesc')}</p>
                      </div>
                    ) : nodes.length > 0 ? (
                      <div className="tree" role="tree" aria-label={t('sidebar.treeAria')}>
                        {nodes.map((node) => (
                          <FileTreeNode
                            key={node.path}
                            node={node}
                            depth={0}
                            activePath={activePath}
                            forceExpanded={filtering}
                            onOpenFile={onOpenFile}
                            onNodeContextMenu={openNodeContextMenu}
                            draggingPath={draggingEntry?.path ?? null}
                            dragOverPath={dragOverPath}
                            onNodeDragStart={handleNodeDragStart}
                            onNodeDragEnd={resetDragState}
                            onDirectoryDragOver={handleDirectoryDragOver}
                            onDirectoryDragLeave={handleDirectoryDragLeave}
                            onDirectoryDrop={handleDirectoryDrop}
                            onFocusEntry={(entry) => setFocusedEntry(entry)}
                          />
                        ))}
                      </div>
                    ) : null}
                  </section>
                ))
              )}
            </div>
          </>
        ) : (
          <div className="sidebar-empty">
            <div className="empty-icon">
              <FolderOpen size={26} strokeWidth={1.6} />
            </div>
            <strong>{t('sidebar.noFolder')}</strong>
            <p>{t('sidebar.noFolderDesc')}</p>
            <button type="button" className="secondary-button compact" onClick={onOpenFolderDialog}>
              <FolderOpen size={16} />
              {t('sidebar.chooseFolder')}
            </button>
          </div>
        )}
      </div>

      <div className="sidebar-footer">
        <span className="local-dot" />
        <span>{t('sidebar.footer')}</span>
      </div>

      {menu && (
        <ContextMenu
          x={menu.x}
          y={menu.y}
          items={menuItems}
          onClose={() => setMenu(null)}
          ariaLabel={t(menu.mode === 'create' ? 'menu.createAria' : 'menu.fileAria')}
        />
      )}

      {sidebarMenu && (
        <ContextMenu
          x={sidebarMenu.x}
          y={sidebarMenu.y}
          items={[
            {
              label: t('sidebar.openFile'),
              icon: FileText,
              onSelect: onOpenFileDialog,
            },
            {
              label: t('sidebar.openFolder'),
              icon: FolderOpen,
              onSelect: onOpenFolderDialog,
            },
          ]}
          onClose={() => setSidebarMenu(null)}
          ariaLabel={t('menu.sidebarAria')}
        />
      )}
    </aside>
  );
}
