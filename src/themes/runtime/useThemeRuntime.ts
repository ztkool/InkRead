import { useEffect, useMemo, useRef, useState } from 'react';
import type { Settings } from '../../types';
import type { ThemeDescriptor } from '../types';
import { computeThemePlan } from './theme-plan';

export interface ThemeRuntimeState {
  ready: boolean;
  error: boolean;
}

type ThemeLayerElement = HTMLLinkElement | HTMLStyleElement;

export function useThemeRuntime(
  settings: Settings | null,
  themes: ThemeDescriptor[] | null,
): ThemeRuntimeState {
  const [systemDark, setSystemDark] = useState(
    () => window.matchMedia('(prefers-color-scheme: dark)').matches,
  );
  const [ready, setReady] = useState(false);
  const [error, setError] = useState(false);
  const activeElementsRef = useRef<ThemeLayerElement[]>([]);
  const initialReadyRef = useRef(false);
  const generationRef = useRef(0);

  useEffect(() => {
    const mediaQuery = window.matchMedia('(prefers-color-scheme: dark)');
    const handleChange = () => setSystemDark(mediaQuery.matches);
    mediaQuery.addEventListener('change', handleChange);
    return () => mediaQuery.removeEventListener('change', handleChange);
  }, []);

  const plan = useMemo(() => {
    if (!settings || !themes) {
      return null;
    }
    return computeThemePlan(settings, themes, systemDark);
  }, [settings?.theme, settings?.globalTheme, settings?.partThemes, themes, systemDark]);

  const scheme = plan?.scheme ?? null;

  useEffect(() => {
    if (!scheme) {
      return;
    }
    document.documentElement.dataset.theme = scheme;
    document.documentElement.style.colorScheme = scheme;
  }, [scheme]);

  useEffect(() => {
    return () => {
      generationRef.current += 1;
      for (const element of activeElementsRef.current) {
        element.remove();
      }
      activeElementsRef.current = [];
      document.documentElement.removeAttribute('data-theme-ready');
    };
  }, []);

  useEffect(() => {
    if (!plan) {
      return undefined;
    }

    const hasBaseTheme =
      Boolean(plan.baseTheme) && plan.layers.some((layer) => layer.kind === 'base');
    if (!hasBaseTheme) {
      if (!initialReadyRef.current) {
        setError(true);
      }
      return undefined;
    }

    const generation = ++generationRef.current;
    let cancelled = false;
    let committed = false;
    const previousElements = activeElementsRef.current;
    const createdElements: ThemeLayerElement[] = [];

    const pending = plan.layers.map((layer) => {
      if (layer.cssText !== undefined) {
        const style = document.createElement('style');
        style.dataset.themeLayer = layer.kind;
        style.dataset.themePart = layer.partId;
        style.dataset.themeId = layer.themeId;
        style.textContent = layer.cssText;
        document.head.appendChild(style);
        createdElements.push(style);
        return { loaded: Promise.resolve(true), kind: layer.kind };
      }
      const link = document.createElement('link');
      link.rel = 'stylesheet';
      link.href = layer.url ?? '';
      link.dataset.themeLayer = layer.kind;
      link.dataset.themePart = layer.partId;
      link.dataset.themeId = layer.themeId;
      const loaded = new Promise<boolean>((resolve) => {
        if (!layer.url) {
          resolve(false);
          return;
        }
        link.addEventListener('load', () => resolve(true), { once: true });
        link.addEventListener(
          'error',
          () => {
            console.warn('[themes] 无法加载主题样式', layer.url);
            resolve(false);
          },
          { once: true },
        );
      });
      document.head.appendChild(link);
      createdElements.push(link);
      return { loaded, kind: layer.kind };
    });

    void Promise.all(pending.map((item) => item.loaded))
      .then((results) => {
        if (cancelled || generation !== generationRef.current) {
          return;
        }
        const baseFailed = results.some(
          (loaded, index) => !loaded && pending[index].kind === 'base',
        );
        if (baseFailed) {
          for (const element of createdElements) {
            element.remove();
          }
          if (!initialReadyRef.current) {
            setError(true);
          }
          return;
        }

        for (const element of previousElements) {
          element.remove();
        }
        activeElementsRef.current = createdElements;
        committed = true;
        if (!initialReadyRef.current) {
          initialReadyRef.current = true;
          document.documentElement.dataset.themeReady = 'true';
          setReady(true);
        }
      })
      .catch(() => {
        if (!cancelled && !initialReadyRef.current) {
          setError(true);
        }
      });

    return () => {
      cancelled = true;
      if (!committed) {
        for (const element of createdElements) {
          element.remove();
        }
      }
    };
  }, [plan]);

  return { ready, error };
}
