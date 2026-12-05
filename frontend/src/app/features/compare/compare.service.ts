import { Injectable } from '@angular/core';
import * as Diff from 'diff';
import {
  CompareFoldRange,
  CompareHighlightToken,
  CompareMode,
  CompareOptions,
  DiffAnchor,
  DiffKind,
  InlineDiffResult,
} from './models/compare.models';

export interface DiffLine {
  value: string;
  type: 'match' | 'added' | 'removed';
}

export interface CompareResult {
  diffs: DiffLine[];
  matchPercentage: number;
  mismatches: string[];
}

export interface BeautifyJsonResult {
  formatted: string | null;
  error: string | null;
}

interface JsonAstNode {
  type: 'object' | 'array' | 'primitive';
  value: unknown;
  startLine: number;
  endLine: number;
  children?: Map<string, JsonAstNode>;
  items?: JsonAstNode[];
}

@Injectable({ providedIn: 'root' })
export class CompareService {
  beautifyJSON(content: string): BeautifyJsonResult {
    const trimmedContent = content.trim();

    if (!trimmedContent) {
      return {
        formatted: '',
        error: null,
      };
    }

    try {
      return {
        formatted: JSON.stringify(JSON.parse(trimmedContent), null, 2),
        error: null,
      };
    } catch {
      const repairedContent = this.repairMalformedJson(trimmedContent);

      try {
        return {
          formatted: JSON.stringify(JSON.parse(repairedContent), null, 2),
          error: null,
        };
      } catch {
        return {
          formatted: null,
          error: 'Unable to auto-correct this JSON. Please fix the structure and try again.',
        };
      }
    }
  }

  validateJson(content: string): string | null {
    const trimmed = content.trim();
    if (!trimmed) return null;
    try {
      JSON.parse(trimmed);
      return null;
    } catch (err: unknown) {
      return err instanceof Error ? err.message : 'Invalid JSON syntax';
    }
  }

  private repairMalformedJson(content: string): string {
    let repaired = content;

    repaired = repaired.replace(/([{,]\s*)([A-Za-z_$][\w$-]*)(\s*:)/g, '$1"$2"$3');
    repaired = repaired.replace(
      /:\s*([A-Za-z_$][\w$-]*)(\s*[,}])/g,
      (_match, value: string, suffix: string) => {
        if (this.isJsonKeyword(value)) {
          return `: ${value}${suffix}`;
        }

        return `: "${value}"${suffix}`;
      },
    );

    repaired = repaired.replace(/,\s*([}\]])/g, '$1');

    return repaired;
  }

  private isJsonKeyword(value: string): boolean {
    return value === 'true' || value === 'false' || value === 'null';
  }

  compareText(content1: string, content2: string): CompareResult {
    const changes = Diff.diffLines(content1, content2);
    const diffs: DiffLine[] = [];
    const mismatches: string[] = [];
    let totalChars = 0;
    let matchedChars = 0;

    for (const part of changes) {
      const lines = part.value.split('\n').filter((l, i, arr) => i < arr.length - 1 || l !== '');

      for (const line of lines) {
        totalChars += line.length || 1;

        if (part.added) {
          diffs.push({ value: line, type: 'added' });
          mismatches.push(`+ ${line}`);
        } else if (part.removed) {
          diffs.push({ value: line, type: 'removed' });
          mismatches.push(`- ${line}`);
        } else {
          diffs.push({ value: line, type: 'match' });
          matchedChars += line.length || 1;
        }
      }
    }

    const matchPercentage = totalChars > 0 ? Math.round((matchedChars / totalChars) * 100) : 100;

    return { diffs, matchPercentage, mismatches };
  }

  compareJSON(content1: string, content2: string): CompareResult {
    let obj1: unknown;
    let obj2: unknown;

    try {
      obj1 = JSON.parse(content1);
    } catch {
      return {
        diffs: [{ value: '❌ Content 1 is not valid JSON', type: 'removed' }],
        matchPercentage: 0,
        mismatches: ['Content 1: Invalid JSON'],
      };
    }

    try {
      obj2 = JSON.parse(content2);
    } catch {
      return {
        diffs: [{ value: '❌ Content 2 is not valid JSON', type: 'removed' }],
        matchPercentage: 0,
        mismatches: ['Content 2: Invalid JSON'],
      };
    }

    const formatted1 = JSON.stringify(obj1, null, 2);
    const formatted2 = JSON.stringify(obj2, null, 2);

    return this.compareText(formatted1, formatted2);
  }

  compareMultiple(contents: string[], mode: 'text' | 'json'): CompareResult[] {
    const results: CompareResult[] = [];
    for (let i = 1; i < contents.length; i++) {
      const result =
        mode === 'json'
          ? this.compareJSON(contents[0], contents[i])
          : this.compareText(contents[0], contents[i]);
      results.push(result);
    }
    return results;
  }

  // ── Inline Side-by-Side Diff Engine ──────────────────────────────────────

  computeInlineDiff(
    content1: string,
    content2: string,
    mode: CompareMode,
    options: CompareOptions,
  ): InlineDiffResult {
    const leftJsonError = mode === 'json' ? this.validateJson(content1) : null;
    const rightJsonError = mode === 'json' ? this.validateJson(content2) : null;

    if (!options.highlightDifferences) {
      return {
        leftLineKinds: {},
        rightLineKinds: {},
        diffAnchors: [],
        addedCount: 0,
        removedCount: 0,
        modifiedCount: 0,
        totalDiffs: 0,
        matchPercentage: 100,
        leftJsonError,
        rightJsonError,
      };
    }

    // Structural JSON comparison when in JSON mode, option enabled, and both sides valid JSON
    if (
      mode === 'json' &&
      options.compareJsonStructures &&
      !leftJsonError &&
      !rightJsonError &&
      content1.trim() &&
      content2.trim()
    ) {
      const ast1 = this.parseJsonAst(content1);
      const ast2 = this.parseJsonAst(content2);
      if (ast1 && ast2) {
        return this.diffJsonAsts(ast1, ast2, content1, content2, options);
      }
    }

    return this.diffLinesInline(content1, content2, options, leftJsonError, rightJsonError);
  }

  private diffJsonAsts(
    ast1: JsonAstNode,
    ast2: JsonAstNode,
    content1: string,
    content2: string,
    options: CompareOptions,
  ): InlineDiffResult {
    const leftLineKinds: Record<number, DiffKind> = {};
    const rightLineKinds: Record<number, DiffKind> = {};
    const diffAnchors: DiffAnchor[] = [];
    let addedCount = 0;
    let removedCount = 0;
    let modifiedCount = 0;
    let totalNodes = 0;
    let matchedNodes = 0;

    const markRange = (map: Record<number, DiffKind>, start: number, end: number, kind: DiffKind) => {
      for (let line = start; line <= end; line++) {
        map[line] = kind;
      }
    };

    const compareNodes = (node1: JsonAstNode, node2: JsonAstNode, path: string): void => {
      if (node1.type === 'object' && node2.type === 'object' && node1.children && node2.children) {
        const allKeys = new Set([...node1.children.keys(), ...node2.children.keys()]);
        for (const key of allKeys) {
          const child1 = node1.children.get(key);
          const child2 = node2.children.get(key);
          const childPath = `${path}.${key}`;

          if (child1 && !child2) {
            totalNodes += 1;
            removedCount += 1;
            markRange(leftLineKinds, child1.startLine, child1.endLine, 'removed');
            diffAnchors.push({
              leftLine: child1.startLine,
              rightLine: node2.startLine,
              kind: 'removed',
              label: childPath,
            });
          } else if (!child1 && child2) {
            totalNodes += 1;
            addedCount += 1;
            markRange(rightLineKinds, child2.startLine, child2.endLine, 'added');
            diffAnchors.push({
              leftLine: node1.startLine,
              rightLine: child2.startLine,
              kind: 'added',
              label: childPath,
            });
          } else if (child1 && child2) {
            compareNodes(child1, child2, childPath);
          }
        }
        return;
      }

      if (node1.type === 'array' && node2.type === 'array' && node1.items && node2.items) {
        const maxLen = Math.max(node1.items.length, node2.items.length);
        for (let i = 0; i < maxLen; i++) {
          const item1 = node1.items[i];
          const item2 = node2.items[i];
          const itemPath = `${path}[${i}]`;

          if (item1 && !item2) {
            totalNodes += 1;
            removedCount += 1;
            markRange(leftLineKinds, item1.startLine, item1.endLine, 'removed');
            diffAnchors.push({
              leftLine: item1.startLine,
              rightLine: node2.endLine,
              kind: 'removed',
              label: itemPath,
            });
          } else if (!item1 && item2) {
            totalNodes += 1;
            addedCount += 1;
            markRange(rightLineKinds, item2.startLine, item2.endLine, 'added');
            diffAnchors.push({
              leftLine: node1.endLine,
              rightLine: item2.startLine,
              kind: 'added',
              label: itemPath,
            });
          } else if (item1 && item2) {
            compareNodes(item1, item2, itemPath);
          }
        }
        return;
      }

      totalNodes += 1;
      const isEqual = this.areJsonPrimitivesEqual(node1.value, node2.value, options);
      if (isEqual && node1.type === node2.type) {
        matchedNodes += 1;
      } else {
        modifiedCount += 1;
        markRange(leftLineKinds, node1.startLine, node1.endLine, 'modified');
        markRange(rightLineKinds, node2.startLine, node2.endLine, 'modified');
        diffAnchors.push({
          leftLine: node1.startLine,
          rightLine: node2.startLine,
          kind: 'modified',
          label: path,
        });
      }
    };

    compareNodes(ast1, ast2, '$');

    diffAnchors.sort((a, b) => a.leftLine - b.leftLine || a.rightLine - b.rightLine);
    const totalDiffs = addedCount + removedCount + modifiedCount;
    const matchPercentage =
      totalNodes > 0 ? Math.round((matchedNodes / totalNodes) * 100) : content1 === content2 ? 100 : 0;

    return {
      leftLineKinds,
      rightLineKinds,
      diffAnchors,
      addedCount,
      removedCount,
      modifiedCount,
      totalDiffs,
      matchPercentage,
      leftJsonError: null,
      rightJsonError: null,
    };
  }

  private areJsonPrimitivesEqual(a: unknown, b: unknown, options: CompareOptions): boolean {
    if (typeof a === 'string' && typeof b === 'string') {
      let s1 = a;
      let s2 = b;
      if (options.ignoreWhitespace) {
        s1 = s1.replace(/\s+/g, ' ').trim();
        s2 = s2.replace(/\s+/g, ' ').trim();
      }
      if (options.ignoreCase) {
        s1 = s1.toLowerCase();
        s2 = s2.toLowerCase();
      }
      return s1 === s2;
    }
    return a === b;
  }

  private diffLinesInline(
    content1: string,
    content2: string,
    options: CompareOptions,
    leftJsonError: string | null,
    rightJsonError: string | null,
  ): InlineDiffResult {
    const rawLeft = content1.split('\n');
    const rawRight = content2.split('\n');

    const normalize = (line: string): string => {
      let out = line;
      if (options.ignoreWhitespace) {
        out = out.trim().replace(/\s+/g, ' ');
      }
      if (options.ignoreCase) {
        out = out.toLowerCase();
      }
      return out;
    };

    const norm1 = rawLeft.map(normalize).join('\n');
    const norm2 = rawRight.map(normalize).join('\n');

    const changes = Diff.diffLines(norm1, norm2);
    const leftLineKinds: Record<number, DiffKind> = {};
    const rightLineKinds: Record<number, DiffKind> = {};
    const diffAnchors: DiffAnchor[] = [];

    let leftIdx = 0;
    let rightIdx = 0;
    let addedCount = 0;
    let removedCount = 0;
    let modifiedCount = 0;
    let matchedLines = 0;

    const countLines = (value: string): number => {
      if (!value) return 0;
      const parts = value.split('\n');
      return value.endsWith('\n') ? parts.length - 1 : parts.length;
    };

    for (let i = 0; i < changes.length; i++) {
      const part = changes[i];
      const nextPart = changes[i + 1];

      // Adjacent removed + added block => treat paired lines as modified (yellow)
      if (part.removed && nextPart?.added) {
        const remCount = countLines(part.value);
        const addCount = countLines(nextPart.value);
        const paired = Math.min(remCount, addCount);

        for (let k = 0; k < paired; k++) {
          leftLineKinds[leftIdx + k] = 'modified';
          rightLineKinds[rightIdx + k] = 'modified';
          modifiedCount += 1;
          diffAnchors.push({
            leftLine: leftIdx + k,
            rightLine: rightIdx + k,
            kind: 'modified',
          });
        }

        for (let k = paired; k < remCount; k++) {
          leftLineKinds[leftIdx + k] = 'removed';
          removedCount += 1;
          diffAnchors.push({
            leftLine: leftIdx + k,
            rightLine: Math.max(0, rightIdx + paired - 1),
            kind: 'removed',
          });
        }

        for (let k = paired; k < addCount; k++) {
          rightLineKinds[rightIdx + k] = 'added';
          addedCount += 1;
          diffAnchors.push({
            leftLine: Math.max(0, leftIdx + paired - 1),
            rightLine: rightIdx + k,
            kind: 'added',
          });
        }

        leftIdx += remCount;
        rightIdx += addCount;
        i += 1;
        continue;
      }

      const len = countLines(part.value);
      if (part.removed) {
        for (let k = 0; k < len; k++) {
          leftLineKinds[leftIdx + k] = 'removed';
          removedCount += 1;
          diffAnchors.push({
            leftLine: leftIdx + k,
            rightLine: Math.min(rightIdx, Math.max(0, rawRight.length - 1)),
            kind: 'removed',
          });
        }
        leftIdx += len;
      } else if (part.added) {
        for (let k = 0; k < len; k++) {
          rightLineKinds[rightIdx + k] = 'added';
          addedCount += 1;
          diffAnchors.push({
            leftLine: Math.min(leftIdx, Math.max(0, rawLeft.length - 1)),
            rightLine: rightIdx + k,
            kind: 'added',
          });
        }
        rightIdx += len;
      } else {
        matchedLines += len;
        leftIdx += len;
        rightIdx += len;
      }
    }

    const totalDiffs = addedCount + removedCount + modifiedCount;
    const totalLines = matchedLines + totalDiffs;
    const matchPercentage = totalLines > 0 ? Math.round((matchedLines / totalLines) * 100) : 100;

    return {
      leftLineKinds,
      rightLineKinds,
      diffAnchors,
      addedCount,
      removedCount,
      modifiedCount,
      totalDiffs,
      matchPercentage,
      leftJsonError,
      rightJsonError,
    };
  }

  // ── Lightweight Line-Tracking JSON AST Parser ────────────────────────────

  private parseJsonAst(text: string): JsonAstNode | null {
    let pos = 0;
    let line = 0;
    const len = text.length;

    const skipWs = () => {
      while (pos < len) {
        const ch = text[pos];
        if (ch === '\n') {
          line += 1;
          pos += 1;
        } else if (ch === ' ' || ch === '\t' || ch === '\r') {
          pos += 1;
        } else {
          break;
        }
      }
    };

    const parseString = (): string => {
      pos += 1; // skip opening "
      let raw = '"';
      while (pos < len) {
        const ch = text[pos];
        raw += ch;
        if (ch === '\\') {
          pos += 1;
          if (pos < len) {
            raw += text[pos];
            pos += 1;
          }
          continue;
        }
        pos += 1;
        if (ch === '"') break;
      }
      return JSON.parse(raw) as string;
    };

    const parseValue = (overrideStartLine?: number): JsonAstNode => {
      skipWs();
      const startLine = overrideStartLine ?? line;
      const ch = text[pos];

      if (ch === '{') {
        pos += 1;
        const children = new Map<string, JsonAstNode>();
        skipWs();
        if (text[pos] === '}') {
          pos += 1;
          return { type: 'object', value: {}, startLine, endLine: line, children };
        }
        while (pos < len) {
          skipWs();
          const keyLine = line;
          const key = parseString();
          skipWs();
          if (text[pos] === ':') pos += 1;
          const childNode = parseValue(keyLine);
          children.set(key, childNode);
          skipWs();
          if (text[pos] === ',') {
            pos += 1;
            continue;
          }
          if (text[pos] === '}') {
            pos += 1;
            break;
          }
          break;
        }
        return { type: 'object', value: null, startLine, endLine: line, children };
      }

      if (ch === '[') {
        pos += 1;
        const items: JsonAstNode[] = [];
        skipWs();
        if (text[pos] === ']') {
          pos += 1;
          return { type: 'array', value: [], startLine, endLine: line, items };
        }
        while (pos < len) {
          skipWs();
          const itemNode = parseValue();
          items.push(itemNode);
          skipWs();
          if (text[pos] === ',') {
            pos += 1;
            continue;
          }
          if (text[pos] === ']') {
            pos += 1;
            break;
          }
          break;
        }
        return { type: 'array', value: null, startLine, endLine: line, items };
      }

      if (ch === '"') {
        const strVal = parseString();
        return { type: 'primitive', value: strVal, startLine, endLine: line };
      }

      // number, boolean, null
      const startPos = pos;
      while (pos < len && !/[\s,}\]]/.test(text[pos])) {
        pos += 1;
      }
      const token = text.slice(startPos, pos);
      const parsedVal = JSON.parse(token) as unknown;
      return { type: 'primitive', value: parsedVal, startLine, endLine: line };
    };

    try {
      return parseValue();
    } catch {
      return null;
    }
  }

  // ── JSON Fold Ranges & Syntax Tokenization ───────────────────────────────

  computeJsonFoldRanges(code: string): CompareFoldRange[] {
    if (!code) return [];
    const lines = code.split('\n');
    const stack: Array<{ ch: '{' | '['; startLine: number; depth: number }> = [];
    const ranges: CompareFoldRange[] = [];

    for (let lineIdx = 0; lineIdx < lines.length; lineIdx++) {
      const lineText = lines[lineIdx];
      let inString = false;
      let escaped = false;

      for (let i = 0; i < lineText.length; i++) {
        const ch = lineText[i];
        if (inString) {
          if (escaped) {
            escaped = false;
          } else if (ch === '\\') {
            escaped = true;
          } else if (ch === '"') {
            inString = false;
          }
          continue;
        }

        if (ch === '"') {
          inString = true;
        } else if (ch === '{' || ch === '[') {
          stack.push({ ch, startLine: lineIdx, depth: stack.length });
        } else if ((ch === '}' || ch === ']') && stack.length > 0) {
          const top = stack[stack.length - 1];
          if ((ch === '}' && top.ch === '{') || (ch === ']' && top.ch === '[')) {
            stack.pop();
            if (lineIdx > top.startLine) {
              ranges.push({
                startLine: top.startLine,
                endLine: lineIdx,
                label: top.ch === '{' ? '{...}' : '[...]',
                depth: top.depth,
              });
            }
          }
        }
      }
    }

    return ranges.sort((a, b) => a.startLine - b.startLine);
  }

  tokenizeLine(line: string, mode: CompareMode): CompareHighlightToken[] {
    if (!line) {
      return [{ text: '\u200B', cssClass: 'tok-empty' }];
    }

    if (mode === 'text') {
      return [{ text: line, cssClass: 'tok-text' }];
    }

    const tokens: CompareHighlightToken[] = [];
    const regex =
      /("(?:\\.|[^"\\])*")(\s*:)?|\b(true|false|null)\b|-?\d+(?:\.\d+)?(?:[eE][+-]?\d+)?|[{}[\],:]/g;
    let lastIndex = 0;
    let match: RegExpExecArray | null;

    while ((match = regex.exec(line)) !== null) {
      if (match.index > lastIndex) {
        tokens.push({ text: line.slice(lastIndex, match.index), cssClass: 'tok-text' });
      }

      const full = match[0];
      const strPart = match[1];
      const colonPart = match[2];
      const kwPart = match[3];

      if (strPart !== undefined) {
        if (colonPart) {
          tokens.push({ text: strPart, cssClass: 'tok-json-key' });
          tokens.push({ text: colonPart, cssClass: 'tok-json-punct' });
        } else {
          tokens.push({ text: strPart, cssClass: 'tok-json-string' });
        }
      } else if (kwPart) {
        tokens.push({ text: kwPart, cssClass: 'tok-json-bool' });
      } else if (/^-?\d/.test(full)) {
        tokens.push({ text: full, cssClass: 'tok-json-number' });
      } else {
        tokens.push({ text: full, cssClass: 'tok-json-punct' });
      }

      lastIndex = regex.lastIndex;
    }

    if (lastIndex < line.length) {
      tokens.push({ text: line.slice(lastIndex), cssClass: 'tok-text' });
    }

    return tokens;
  }
}
