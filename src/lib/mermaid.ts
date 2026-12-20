import type { Mermaid, MermaidConfig } from 'mermaid';

export type MermaidTheme = 'light' | 'dark';

let mermaidPromise: Promise<Mermaid> | null = null;
let renderQueue: Promise<unknown> = Promise.resolve();
let renderCounter = 0;

async function loadMermaid(): Promise<Mermaid> {
  if (mermaidPromise) {
    return mermaidPromise;
  }

  mermaidPromise = import('mermaid').then((module) => {
    const mermaid = module.default;
    mermaid.initialize({
      startOnLoad: false,
      securityLevel: 'strict',
      suppressErrorRendering: true,
    });
    return mermaid;
  });

  try {
    return await mermaidPromise;
  } catch (error) {
    mermaidPromise = null;
    throw error;
  }
}

export function getCurrentMermaidTheme(): MermaidTheme {
  return document.documentElement.dataset.theme === 'dark' ? 'dark' : 'light';
}

function currentFontFamily(): string {
  const fontFamily = getComputedStyle(document.documentElement)
    .getPropertyValue('--font-ui')
    .trim();
  return fontFamily || 'sans-serif';
}

function currentConfig(theme: MermaidTheme): MermaidConfig {
  return {
    theme: theme === 'dark' ? 'dark' : 'default',
    fontFamily: currentFontFamily(),
    securityLevel: 'strict',
    suppressErrorRendering: true,
  };
}

export function renderMermaidSvg(source: string, theme: MermaidTheme): Promise<string> {
  const result = renderQueue.then(async () => {
    const mermaid = await loadMermaid();
    const id = `mermaid-diagram-${++renderCounter}`;

    try {
      const { svg } = await mermaid.render(id, source, {
        config: currentConfig(theme),
      });
      return svg;
    } finally {
      document.getElementById(id)?.remove();
      document.getElementById(`d${id}`)?.remove();
    }
  });

  renderQueue = result.catch(() => undefined);
  return result;
}
