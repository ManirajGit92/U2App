import { Injectable } from '@angular/core';
import {
  EditorTab,
  FoldRange,
  HighlightToken,
  HtmlDocument,
  TagSummary,
  ViewMode,
} from '../models/html-viewer.models';

const VOID_TAGS = new Set([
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

const KNOWN_TAG_COLOR_MAP: Record<string, string> = {
  div: 'tag-color-purple',
  header: 'tag-color-pink',
  nav: 'tag-color-sky',
  ul: 'tag-color-orange',
  ol: 'tag-color-orange',
  li: 'tag-color-amber',
  a: 'tag-color-cyan',
  main: 'tag-color-mint',
  section: 'tag-color-teal',
  article: 'tag-color-teal',
  aside: 'tag-color-sky',
  footer: 'tag-color-pink',
  span: 'tag-color-indigo',
  h1: 'tag-color-rose',
  h2: 'tag-color-rose',
  h3: 'tag-color-rose',
  h4: 'tag-color-rose',
  h5: 'tag-color-rose',
  h6: 'tag-color-rose',
  p: 'tag-color-blue',
  button: 'tag-color-lime',
  form: 'tag-color-purple',
  input: 'tag-color-amber',
  label: 'tag-color-indigo',
  img: 'tag-color-cyan',
  table: 'tag-color-teal',
  tr: 'tag-color-sky',
  td: 'tag-color-blue',
  th: 'tag-color-indigo',
  strong: 'tag-color-orange',
  em: 'tag-color-pink',
  style: 'tag-color-violet',
  script: 'tag-color-violet',
};

const TAG_COLOR_PALETTE = [
  'tag-color-purple',
  'tag-color-pink',
  'tag-color-sky',
  'tag-color-orange',
  'tag-color-amber',
  'tag-color-cyan',
  'tag-color-mint',
  'tag-color-teal',
  'tag-color-indigo',
  'tag-color-rose',
  'tag-color-blue',
  'tag-color-lime',
];

@Injectable({ providedIn: 'root' })
export class HtmlParserService {
  getTagColorClass(tagName: string): string {
    const normalized = tagName.toLowerCase();
    const mapped = KNOWN_TAG_COLOR_MAP[normalized];
    if (mapped) {
      return mapped;
    }

    let hash = 0;
    for (let i = 0; i < normalized.length; i++) {
      hash = (hash * 31 + normalized.charCodeAt(i)) >>> 0;
    }
    return TAG_COLOR_PALETTE[hash % TAG_COLOR_PALETTE.length];
  }

  formatHtml(code: string): string {
    const trimmed = code.trim();
    if (!trimmed) {
      return '';
    }

    const tokens = trimmed
      .replace(/>\s+</g, '><')
      .split(/(<!--[\s\S]*?-->|<[^>]+>)/g)
      .map((token) => token.trim())
      .filter(Boolean);

    const lines: string[] = [];
    let indent = 0;

    for (let i = 0; i < tokens.length; i++) {
      const token = tokens[i];

      if (!token.startsWith('<')) {
        lines.push(`${'  '.repeat(indent)}${token}`);
        continue;
      }

      const isComment = /^<!--/.test(token);
      const isDeclaration = /^<![^-]/.test(token);
      const isClosing = /^<\//.test(token);
      const tagNameMatch = token.match(/^<\/?\s*([a-zA-Z][a-zA-Z0-9:-]*)/);
      const tagName = tagNameMatch?.[1]?.toLowerCase() ?? '';
      const isSelfClosing =
        /\/>$/.test(token) || VOID_TAGS.has(tagName) || isComment || isDeclaration;

      if (isClosing) {
        indent = Math.max(indent - 1, 0);
        lines.push(`${'  '.repeat(indent)}${token}`);
        continue;
      }

      // Keep short inline text elements like <span class="eyebrow">Text</span> on one line
      const nextToken = tokens[i + 1];
      const nextNextToken = tokens[i + 2];
      if (
        !isSelfClosing &&
        nextToken &&
        !nextToken.startsWith('<') &&
        nextToken.length <= 60 &&
        nextNextToken &&
        new RegExp(`^<\\/\\s*${this.escapeRegex(tagName)}\\s*>$`, 'i').test(nextNextToken)
      ) {
        lines.push(`${'  '.repeat(indent)}${token}${nextToken}${nextNextToken}`);
        i += 2;
        continue;
      }

      lines.push(`${'  '.repeat(indent)}${token}`);

      if (!isSelfClosing) {
        indent += 1;
      }
    }

    return lines.join('\n');
  }

  extractTags(html: string): TagSummary[] {
    if (!html.trim()) {
      return [];
    }

    // Remove comments before scanning tags
    const withoutComments = html.replace(/<!--[\s\S]*?-->/g, '');
    const counts = new Map<string, number>();
    const openTagRegex = /<([a-zA-Z][a-zA-Z0-9:-]*)(?=[\s/>]|$)(?:[^>"']|"[^"]*"|'[^']*')*>/g;

    let match: RegExpExecArray | null;
    while ((match = openTagRegex.exec(withoutComments)) !== null) {
      const tag = match[1].toLowerCase();
      counts.set(tag, (counts.get(tag) ?? 0) + 1);
    }

    return Array.from(counts.entries())
      .map(([tag, count]) => ({ tag, count }))
      .sort((a, b) => b.count - a.count || a.tag.localeCompare(b.tag));
  }

  deleteAllTags(html: string, targetTag: string): { html: string; removedCount: number } {
    const normalizedTarget = targetTag.trim().toLowerCase().replace(/^<\/?|>$/g, '');
    if (!html || !normalizedTarget) {
      return { html, removedCount: 0 };
    }

    const tokenRegex = /(<!--[\s\S]*?-->|<\/?[a-zA-Z][a-zA-Z0-9:-]*(?:[^>"']|"[^"]*"|'[^']*')*>)/g;
    let result = '';
    let lastIndex = 0;
    let skipDepth = 0;
    let removedCount = 0;
    let match: RegExpExecArray | null;

    while ((match = tokenRegex.exec(html)) !== null) {
      const token = match[0];
      const matchStart = match.index;

      if (skipDepth === 0) {
        result += html.slice(lastIndex, matchStart);
      }

      if (token.startsWith('<!--')) {
        if (skipDepth === 0) {
          result += token;
        }
      } else {
        const isClosing = token.startsWith('</');
        const nameMatch = token.match(/^<\/?\s*([a-zA-Z][a-zA-Z0-9:-]*)/);
        const tagName = nameMatch?.[1]?.toLowerCase() ?? '';
        const isSelfClosing = /\/>$/.test(token) || VOID_TAGS.has(tagName);

        if (tagName === normalizedTarget) {
          if (isClosing) {
            if (skipDepth > 0) {
              skipDepth -= 1;
            }
          } else {
            removedCount += 1;
            if (!isSelfClosing) {
              skipDepth += 1;
            }
          }
        } else if (skipDepth === 0) {
          result += token;
        }
      }

      lastIndex = tokenRegex.lastIndex;
    }

    if (skipDepth === 0) {
      result += html.slice(lastIndex);
    }

    // Clean up extra blank lines left behind by removed blocks
    const cleaned = result.replace(/\n[ \t]*\n[ \t]*\n/g, '\n\n').trim();
    return { html: cleaned, removedCount };
  }

  replaceAllTags(
    html: string,
    sourceTag: string,
    replacementTag: string,
  ): { html: string; replacedCount: number } {
    const src = sourceTag.trim().toLowerCase().replace(/^<\/?|>$/g, '');
    const dest = replacementTag.trim().toLowerCase().replace(/^<\/?|>$/g, '');

    if (!html || !src || !dest || !/^[a-zA-Z][a-zA-Z0-9:-]*$/.test(dest)) {
      return { html, replacedCount: 0 };
    }

    let replacedCount = 0;
    const tokenRegex = /(<!--[\s\S]*?-->)|(<\/?)([a-zA-Z][a-zA-Z0-9:-]*)(?=[\s/>]|$)((?:[^>"']|"[^"]*"|'[^']*')*>)/g;

    const updated = html.replace(
      tokenRegex,
      (fullMatch, comment: string | undefined, bracket: string, tagName: string, rest: string) => {
        if (comment) {
          return comment;
        }
        if (tagName.toLowerCase() === src) {
          if (bracket === '<') {
            replacedCount += 1;
          }
          return `${bracket}${dest}${rest}`;
        }
        return fullMatch;
      },
    );

    return { html: updated, replacedCount };
  }

  computeFoldRanges(code: string, lang: EditorTab): FoldRange[] {
    if (!code) {
      return [];
    }

    if (lang === 'html') {
      return this.computeHtmlFoldRanges(code);
    }
    return this.computeBraceFoldRanges(code);
  }

  private computeHtmlFoldRanges(code: string): FoldRange[] {
    const lines = code.split('\n');
    const stack: Array<{ tag: string; startLine: number; depth: number }> = [];
    const ranges: FoldRange[] = [];
    const tagRegex = /<\/?([a-zA-Z][a-zA-Z0-9:-]*)(?:[^>"']|"[^"]*"|'[^']*')*>/g;

    for (let lineIdx = 0; lineIdx < lines.length; lineIdx++) {
      const line = lines[lineIdx].replace(/<!--[\s\S]*?-->/g, '');
      let match: RegExpExecArray | null;
      tagRegex.lastIndex = 0;

      while ((match = tagRegex.exec(line)) !== null) {
        const fullTag = match[0];
        const tagName = match[1].toLowerCase();
        const isClosing = fullTag.startsWith('</');
        const isSelfClosing = /\/>$/.test(fullTag) || VOID_TAGS.has(tagName);

        if (isSelfClosing) {
          continue;
        }

        if (!isClosing) {
          stack.push({ tag: tagName, startLine: lineIdx, depth: stack.length });
        } else {
          for (let s = stack.length - 1; s >= 0; s--) {
            if (stack[s].tag === tagName) {
              const opener = stack[s];
              stack.splice(s, stack.length - s);
              if (lineIdx > opener.startLine) {
                ranges.push({
                  startLine: opener.startLine,
                  endLine: lineIdx,
                  label: `<${opener.tag}>`,
                  depth: opener.depth,
                });
              }
              break;
            }
          }
        }
      }
    }

    return ranges.sort((a, b) => a.startLine - b.startLine);
  }

  private computeBraceFoldRanges(code: string): FoldRange[] {
    const lines = code.split('\n');
    const stack: Array<{ startLine: number; depth: number }> = [];
    const ranges: FoldRange[] = [];

    for (let lineIdx = 0; lineIdx < lines.length; lineIdx++) {
      const line = lines[lineIdx];
      for (let c = 0; c < line.length; c++) {
        const ch = line[c];
        if (ch === '{') {
          stack.push({ startLine: lineIdx, depth: stack.length });
        } else if (ch === '}' && stack.length > 0) {
          const opener = stack.pop()!;
          if (lineIdx > opener.startLine) {
            ranges.push({
              startLine: opener.startLine,
              endLine: lineIdx,
              label: '{...}',
              depth: opener.depth,
            });
          }
        }
      }
    }

    return ranges.sort((a, b) => a.startLine - b.startLine);
  }

  tokenizeLine(line: string, lang: EditorTab, viewMode: ViewMode): HighlightToken[] {
    if (!line) {
      return [{ text: '\u200B', cssClass: 'tok-empty' }];
    }

    if (lang === 'html') {
      return this.tokenizeHtmlLine(line, viewMode);
    }
    if (lang === 'css') {
      return this.tokenizeCssLine(line);
    }
    return this.tokenizeJsLine(line);
  }

  private tokenizeHtmlLine(line: string, viewMode: ViewMode): HighlightToken[] {
    const tokens: HighlightToken[] = [];
    const regex = /(<!--[\s\S]*?-->|<\/?[a-zA-Z][a-zA-Z0-9:-]*(?:[^>"']|"[^"]*"|'[^']*')*>)/g;
    let lastIndex = 0;
    let match: RegExpExecArray | null;

    while ((match = regex.exec(line)) !== null) {
      if (match.index > lastIndex) {
        tokens.push({
          text: line.slice(lastIndex, match.index),
          cssClass: 'tok-text',
        });
      }

      const raw = match[0];
      if (raw.startsWith('<!--')) {
        tokens.push({ text: raw, cssClass: 'tok-comment' });
      } else {
        this.pushHtmlTagTokens(raw, viewMode, tokens);
      }

      lastIndex = regex.lastIndex;
    }

    if (lastIndex < line.length) {
      tokens.push({
        text: line.slice(lastIndex),
        cssClass: 'tok-text',
      });
    }

    return tokens;
  }

  private pushHtmlTagTokens(rawTag: string, viewMode: ViewMode, out: HighlightToken[]): void {
    const match = rawTag.match(/^(<\/?)([a-zA-Z][a-zA-Z0-9:-]*)([\s\S]*?)(\/?>)$/);
    if (!match) {
      out.push({ text: rawTag, cssClass: 'tok-text' });
      return;
    }

    const [, openBracket, tagName, attrPart, closeBracket] = match;
    const isClosing = openBracket === '</';
    const colorClass = viewMode === 'colored' ? this.getTagColorClass(tagName) : 'tag-color-mono';

    if (isClosing) {
      out.push({
        text: `${openBracket}${tagName}${closeBracket}`,
        cssClass: viewMode === 'colored' ? `tok-tag-pill ${colorClass}` : 'tok-tag-mono',
      });
      return;
    }

    // Opening tag: highlight `<tagName` (or `<tagName>` if no attributes) as a colored pill
    if (!attrPart.trim()) {
      out.push({
        text: `${openBracket}${tagName}${attrPart}${closeBracket}`,
        cssClass: viewMode === 'colored' ? `tok-tag-pill ${colorClass}` : 'tok-tag-mono',
      });
      return;
    }

    out.push({
      text: `${openBracket}${tagName}`,
      cssClass: viewMode === 'colored' ? `tok-tag-pill ${colorClass}` : 'tok-tag-mono',
    });

    // Tokenize attributes inside the opening tag
    const attrRegex = /(\s+)([a-zA-Z_:][-a-zA-Z0-9_:.]*)(?:(\s*=\s*)("[^"]*"|'[^']*'|[^\s>]+))?/g;
    let lastIdx = 0;
    let attrMatch: RegExpExecArray | null;

    while ((attrMatch = attrRegex.exec(attrPart)) !== null) {
      if (attrMatch.index > lastIdx) {
        out.push({ text: attrPart.slice(lastIdx, attrMatch.index), cssClass: 'tok-text' });
      }
      const [, ws, attrName, eq, attrVal] = attrMatch;
      if (ws) {
        out.push({ text: ws, cssClass: 'tok-text' });
      }
      out.push({ text: attrName, cssClass: 'tok-attr-name' });
      if (eq) {
        out.push({ text: eq, cssClass: 'tok-punct' });
      }
      if (attrVal) {
        out.push({ text: attrVal, cssClass: 'tok-attr-value' });
      }
      lastIdx = attrRegex.lastIndex;
    }

    if (lastIdx < attrPart.length) {
      out.push({ text: attrPart.slice(lastIdx), cssClass: 'tok-text' });
    }

    out.push({
      text: closeBracket,
      cssClass: viewMode === 'colored' ? `tok-bracket ${colorClass}-text` : 'tok-tag-mono',
    });
  }

  private tokenizeCssLine(line: string): HighlightToken[] {
    const tokens: HighlightToken[] = [];
    const regex = /(\/\*[\s\S]*?\*\/|@[a-zA-Z-]+|#[0-9a-fA-F]{3,8}\b|"[^"]*"|'[^']*'|[a-zA-Z-]+(?=\s*:)|[0-9.]+(?:px|rem|em|vh|vw|%|deg|s|ms)?|[{}();:,])/g;
    let lastIdx = 0;
    let match: RegExpExecArray | null;

    while ((match = regex.exec(line)) !== null) {
      if (match.index > lastIdx) {
        tokens.push({ text: line.slice(lastIdx, match.index), cssClass: 'tok-css-selector' });
      }
      const raw = match[0];
      let cls = 'tok-text';
      if (raw.startsWith('/*')) cls = 'tok-comment';
      else if (raw.startsWith('@')) cls = 'tok-keyword';
      else if (raw.startsWith('#')) cls = 'tok-attr-value';
      else if (raw.startsWith('"') || raw.startsWith("'")) cls = 'tok-string';
      else if (/^[0-9.]/.test(raw)) cls = 'tok-number';
      else if (/^[{}();:,]$/.test(raw)) cls = 'tok-punct';
      else cls = 'tok-attr-name';

      tokens.push({ text: raw, cssClass: cls });
      lastIdx = regex.lastIndex;
    }

    if (lastIdx < line.length) {
      tokens.push({ text: line.slice(lastIdx), cssClass: 'tok-css-selector' });
    }
    return tokens;
  }

  private tokenizeJsLine(line: string): HighlightToken[] {
    const tokens: HighlightToken[] = [];
    const regex = /(\/\/.*$|\/\*[\s\S]*?\*\/|"(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*'|`(?:\\.|[^`\\])*`|\b(?:const|let|var|function|return|if|else|for|while|switch|case|break|new|class|extends|import|export|async|await|try|catch|true|false|null|undefined|document|window|console)\b|\b[0-9]+(?:\.[0-9]+)?\b|[{}()[\];,.=>+-/*]+)/g;
    let lastIdx = 0;
    let match: RegExpExecArray | null;

    while ((match = regex.exec(line)) !== null) {
      if (match.index > lastIdx) {
        tokens.push({ text: line.slice(lastIdx, match.index), cssClass: 'tok-text' });
      }
      const raw = match[0];
      let cls = 'tok-text';
      if (raw.startsWith('//') || raw.startsWith('/*')) cls = 'tok-comment';
      else if (raw.startsWith('"') || raw.startsWith("'") || raw.startsWith('`')) cls = 'tok-string';
      else if (/^[0-9]/.test(raw)) cls = 'tok-number';
      else if (/^(const|let|var|function|return|if|else|for|while|switch|case|break|new|class|extends|import|export|async|await|try|catch|true|false|null|undefined)$/.test(raw)) {
        cls = 'tok-keyword';
      } else if (/^(document|window|console)$/.test(raw)) {
        cls = 'tok-attr-name';
      } else {
        cls = 'tok-punct';
      }
      tokens.push({ text: raw, cssClass: cls });
      lastIdx = regex.lastIndex;
    }

    if (lastIdx < line.length) {
      tokens.push({ text: line.slice(lastIdx), cssClass: 'tok-text' });
    }
    return tokens;
  }

  buildStandaloneHtml(doc: HtmlDocument): string {
    const css = doc.css.trim();
    const js = doc.js.trim();
    const safeTitle = this.escapeHtml(doc.name || 'HTML Viewer Export');
    const isFullDoc = /<!doctype\s+html/i.test(doc.html) || /<html[\s>]/i.test(doc.html);

    if (isFullDoc) {
      let output = doc.html;
      if (css) {
        const styleBlock = `\n  <style>\n${css}\n  </style>\n`;
        if (/<\/head>/i.test(output)) {
          output = output.replace(/<\/head>/i, `${styleBlock}</head>`);
        } else {
          output = `${styleBlock}${output}`;
        }
      }
      if (js) {
        const scriptBlock = `\n  <script>\n${js}\n  </script>\n`;
        if (/<\/body>/i.test(output)) {
          output = output.replace(/<\/body>/i, `${scriptBlock}</body>`);
        } else {
          output = `${output}${scriptBlock}`;
        }
      }
      return output;
    }

    return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>${safeTitle}</title>
${css ? `  <style>\n${css}\n  </style>\n` : ''}</head>
<body>
${doc.html}
${js ? `  <script>\n${js}\n  </script>\n` : ''}</body>
</html>`;
  }

  buildPreviewSrcdoc(html: string, css: string, js: string): string {
    const trimmedCss = css.trim();
    const trimmedJs = js.trim();

    const fallbackBaseCss = `
      html, body {
        box-sizing: border-box;
      }
      *, *::before, *::after {
        box-sizing: inherit;
      }
    `;

    const errorBridgeScript = `
      (function () {
        function notifyError(msg) {
          try {
            window.parent.postMessage({ source: 'u2-html-preview', type: 'runtime-error', message: String(msg) }, '*');
          } catch (e) {}
        }
        window.addEventListener('error', function (event) {
          notifyError(event.message || 'Runtime JavaScript error');
        });
        window.addEventListener('unhandledrejection', function (event) {
          notifyError(event.reason ? (event.reason.message || event.reason) : 'Unhandled Promise rejection');
        });
      })();
    `;

    const safeJs = trimmedJs.replace(/<\/script>/gi, '<\\/script>');
    const jsInjection = safeJs
      ? `\n  <script>\n    try {\n${safeJs}\n    } catch (err) {\n      window.parent.postMessage({ source: 'u2-html-preview', type: 'runtime-error', message: err && err.message ? err.message : String(err) }, '*');\n    }\n  </script>`
      : '';

    const isFullDoc = /<!doctype\s+html/i.test(html) || /<html[\s>]/i.test(html);

    if (isFullDoc) {
      let output = html;
      const cssInjection = trimmedCss ? `\n  <style>\n${trimmedCss}\n  </style>\n` : '';
      const bridgeInjection = `\n  <script>${errorBridgeScript}</script>\n`;

      if (cssInjection) {
        if (/<\/head>/i.test(output)) {
          output = output.replace(/<\/head>/i, `${cssInjection}</head>`);
        } else if (/<head[^>]*>/i.test(output)) {
          output = output.replace(/<head[^>]*>/i, (m) => `${m}${cssInjection}`);
        } else {
          output = `${cssInjection}${output}`;
        }
      }

      if (/<\/body>/i.test(output)) {
        output = output.replace(/<\/body>/i, `${bridgeInjection}${jsInjection}\n</body>`);
      } else {
        output = `${output}${bridgeInjection}${jsInjection}`;
      }
      return output;
    }

    return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>HTML Viewer Live Preview</title>
  <style>
${fallbackBaseCss}
${trimmedCss}
  </style>
</head>
<body>
${html}
  <script>${errorBridgeScript}</script>${jsInjection}
</body>
</html>`;
  }

  parseImportedHtml(rawContent: string): { html: string; css?: string; js?: string } {
    const content = rawContent.trim();
    if (!content) {
      return { html: '' };
    }

    // Check if it looks like a full HTML document
    const hasBody = /<body[\s>]/i.test(content);
    const hasHead = /<head[\s>]/i.test(content);

    if (!hasBody && !hasHead) {
      return { html: content };
    }

    const styles: string[] = [];
    const scripts: string[] = [];

    let working = content.replace(/<style[^>]*>([\s\S]*?)<\/style>/gi, (_, cssBlock: string) => {
      if (cssBlock.trim()) {
        styles.push(cssBlock.trim());
      }
      return '';
    });

    working = working.replace(/<script(?![^>]*\bsrc=)[^>]*>([\s\S]*?)<\/script>/gi, (_, jsBlock: string) => {
      if (jsBlock.trim()) {
        scripts.push(jsBlock.trim());
      }
      return '';
    });

    const bodyMatch = working.match(/<body[^>]*>([\s\S]*?)<\/body>/i);
    const extractedHtml = bodyMatch ? bodyMatch[1].trim() : working.trim();

    return {
      html: extractedHtml,
      css: styles.length > 0 ? styles.join('\n\n') : undefined,
      js: scripts.length > 0 ? scripts.join('\n\n') : undefined,
    };
  }

  private escapeRegex(value: string): string {
    return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  }

  private escapeHtml(value: string): string {
    return value
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }
}
