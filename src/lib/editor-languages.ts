import { LanguageDescription, LanguageSupport, StreamLanguage } from '@codemirror/language';
import { languages as codeMirrorLanguages } from '@codemirror/language-data';

const mermaidLanguage = LanguageDescription.of({
  name: 'mermaid',
  alias: ['mmd'],
  extensions: ['mmd'],
  support: new LanguageSupport(
    StreamLanguage.define<null>({
      startState: () => null,
      token(stream) {
        stream.skipToEnd();
        return null;
      },
    }),
  ),
});

export const editorLanguages = [...codeMirrorLanguages, mermaidLanguage];
