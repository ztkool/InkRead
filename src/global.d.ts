import type { MarkdownReaderApi } from './types';

declare global {
  interface Window {
    markdownReader: MarkdownReaderApi;
  }
}

export {};
