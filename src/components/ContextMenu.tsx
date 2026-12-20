import { Fragment, useEffect, useLayoutEffect, useRef, useState } from 'react';
import type { MouseEvent as ReactMouseEvent } from 'react';
import { createPortal } from 'react-dom';
import { ChevronRight } from 'lucide-react';
import type { LucideIcon } from 'lucide-react';
import { useI18n } from '../lib/i18n-react';

export interface ContextMenuItem {
  label: string;
  icon?: LucideIcon;
  onSelect?: () => void;
  danger?: boolean;
  separatorBefore?: boolean;
  children?: ContextMenuItem[];
}

interface ContextMenuProps {
  x: number;
  y: number;
  items: ContextMenuItem[];
  onClose: () => void;
  ariaLabel?: string;
  keepFocus?: boolean;
  closeOnScroll?: boolean;
}

interface SubmenuState {
  index: number;
  side: 'left' | 'right';
}

export function ContextMenu({
  x,
  y,
  items,
  onClose,
  ariaLabel,
  keepFocus = false,
  closeOnScroll = true,
}: ContextMenuProps) {
  const { t } = useI18n();
  const menuRef = useRef<HTMLDivElement>(null);
  const [position, setPosition] = useState({ left: x, top: y });
  const [openSubmenu, setOpenSubmenu] = useState<SubmenuState | null>(null);

  useLayoutEffect(() => {
    const menu = menuRef.current;
    if (!menu) {
      return;
    }
    const rect = menu.getBoundingClientRect();
    const left = Math.min(Math.max(8, x), Math.max(8, window.innerWidth - rect.width - 8));
    const top = Math.min(Math.max(8, y), Math.max(8, window.innerHeight - rect.height - 8));
    setPosition({ left, top });
    setOpenSubmenu(null);
    if (!keepFocus) {
      menu.querySelector<HTMLButtonElement>('button:not(:disabled)')?.focus();
    }
  }, [items.length, keepFocus, x, y]);

  useEffect(() => {
    const handlePointerDown = (event: PointerEvent) => {
      if (menuRef.current && !menuRef.current.contains(event.target as Node)) {
        onClose();
      }
    };
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        event.stopPropagation();
        onClose();
      }
    };
    const handleClose = () => onClose();
    const handleScroll = () => {
      if (closeOnScroll) {
        onClose();
      }
    };

    window.addEventListener('pointerdown', handlePointerDown, true);
    window.addEventListener('keydown', handleKeyDown, true);
    window.addEventListener('blur', handleClose);
    window.addEventListener('resize', handleClose);
    window.addEventListener('scroll', handleScroll, true);
    return () => {
      window.removeEventListener('pointerdown', handlePointerDown, true);
      window.removeEventListener('keydown', handleKeyDown, true);
      window.removeEventListener('blur', handleClose);
      window.removeEventListener('resize', handleClose);
      window.removeEventListener('scroll', handleScroll, true);
    };
  }, [closeOnScroll, onClose]);

  const preventFocusLoss = keepFocus
    ? (event: ReactMouseEvent<HTMLButtonElement>) => event.preventDefault()
    : undefined;

  function openSubmenuFor(index: number, trigger: HTMLButtonElement) {
    const rect = trigger.getBoundingClientRect();
    const side = window.innerWidth - rect.right >= 220 ? 'right' : 'left';
    setOpenSubmenu({ index, side });
  }

  return createPortal(
    <div
      ref={menuRef}
      className="context-menu"
      role="menu"
      aria-label={ariaLabel ?? t('menu.contextAria')}
      style={{ left: position.left, top: position.top }}
      onContextMenu={(event) => event.preventDefault()}
      onMouseLeave={() => setOpenSubmenu(null)}
    >
      {items.map((item, index) => {
        const Icon = item.icon;
        const children = item.children ?? [];
        const hasChildren = children.length > 0;
        return (
          <Fragment key={`${item.label}-${index}`}>
            {item.separatorBefore && index > 0 && (
              <div className="context-menu-separator" role="separator" />
            )}
            <div
              className="context-menu-entry"
              onMouseEnter={() => {
                if (!hasChildren) {
                  setOpenSubmenu(null);
                }
              }}
            >
              <button
                type="button"
                role="menuitem"
                className={`context-menu-item ${item.danger ? 'is-danger' : ''}`}
                aria-haspopup={hasChildren ? 'menu' : undefined}
                aria-expanded={
                  hasChildren ? openSubmenu?.index === index : undefined
                }
                onMouseDown={preventFocusLoss}
                onMouseEnter={(event) => {
                  if (hasChildren) {
                    openSubmenuFor(index, event.currentTarget);
                  }
                }}
                onClick={(event) => {
                  if (hasChildren) {
                    openSubmenuFor(index, event.currentTarget);
                    return;
                  }
                  onClose();
                  item.onSelect?.();
                }}
              >
                {Icon && (
                  <span className="context-menu-icon" aria-hidden="true">
                    <Icon size={15} strokeWidth={1.8} />
                  </span>
                )}
                <span>{item.label}</span>
                {hasChildren && (
                  <ChevronRight
                    className="context-menu-chevron"
                    size={14}
                    strokeWidth={1.8}
                    aria-hidden="true"
                  />
                )}
              </button>
              {hasChildren && openSubmenu?.index === index && (
                <div
                  className={`context-menu context-submenu is-${openSubmenu.side}`}
                  role="menu"
                >
                  {children.map((child, childIndex) => {
                    const ChildIcon = child.icon;
                    return (
                      <Fragment key={`${child.label}-${childIndex}`}>
                        {child.separatorBefore && childIndex > 0 && (
                          <div
                            className="context-menu-separator"
                            role="separator"
                          />
                        )}
                        <button
                          type="button"
                          role="menuitem"
                          className={`context-menu-item ${
                            child.danger ? 'is-danger' : ''
                          }`}
                          onMouseDown={preventFocusLoss}
                          onClick={() => {
                            onClose();
                            child.onSelect?.();
                          }}
                        >
                          {ChildIcon && (
                            <span
                              className="context-menu-icon"
                              aria-hidden="true"
                            >
                              <ChildIcon size={15} strokeWidth={1.8} />
                            </span>
                          )}
                          <span>{child.label}</span>
                        </button>
                      </Fragment>
                    );
                  })}
                </div>
              )}
            </div>
          </Fragment>
        );
      })}
    </div>,
    document.body,
  );
}
