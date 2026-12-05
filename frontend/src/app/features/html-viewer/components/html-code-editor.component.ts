import {
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  ViewChild,
  computed,
  effect,
  inject,
  input,
  output,
  signal,
} from '@angular/core';
import { EditorTab, FoldRange, HighlightToken, ViewMode } from '../models/html-viewer.models';
import { HtmlParserService } from '../services/html-parser.service';

export interface RenderedCodeLine {
  lineIndex: number;
  lineNumber: number;
  rawText: string;
  tokens: HighlightToken[];
  foldRange?: FoldRange;
  isCollapsed: boolean;
  hiddenLineCount: number;
  indentGuides: number[];
}

@Component({
  selector: 'app-html-code-editor',
  standalone: true,
  templateUrl: './html-code-editor.component.html',
  styleUrls: ['./html-code-editor.component.scss'],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class HtmlCodeEditorComponent {
  private readonly parser = inject(HtmlParserService);

  @ViewChild('codeTextarea') codeTextarea?: ElementRef<HTMLTextAreaElement>;
  @ViewChild('highlightLayer') highlightLayer?: ElementRef<HTMLDivElement>;
  @ViewChild('gutterLayer') gutterLayer?: ElementRef<HTMLDivElement>;

  readonly htmlCode = input.required<string>();
  readonly cssCode = input.required<string>();
  readonly jsCode = input.required<string>();
  readonly activeTab = input.required<EditorTab>();
  readonly viewMode = input.required<ViewMode>();
  readonly documentId = input<string>('');

  readonly activeTabChange = output<EditorTab>();
  readonly codeChange = output<{ tab: EditorTab; value: string }>();

  readonly collapsedStartLines = signal<ReadonlySet<number>>(new Set());
  readonly activeLineIndex = signal<number>(0);

  readonly activeCode = computed<string>(() => {
    const tab = this.activeTab();
    if (tab === 'html') return this.htmlCode();
    if (tab === 'css') return this.cssCode();
    return this.jsCode();
  });

  readonly rawLines = computed<string[]>(() => {
    const code = this.activeCode();
    return code ? code.split('\n') : [''];
  });

  readonly foldRanges = computed<FoldRange[]>(() =>
    this.parser.computeFoldRanges(this.activeCode(), this.activeTab()),
  );

  readonly foldRangeByStart = computed<Map<number, FoldRange>>(() => {
    const map = new Map<number, FoldRange>();
    for (const range of this.foldRanges()) {
      const existing = map.get(range.startLine);
      if (!existing || range.endLine > existing.endLine) {
        map.set(range.startLine, range);
      }
    }
    return map;
  });

  readonly hasCollapsedBlocks = computed<boolean>(() => this.collapsedStartLines().size > 0);

  readonly visibleLines = computed<RenderedCodeLine[]>(() => {
    const lines = this.rawLines();
    const lang = this.activeTab();
    const mode = this.viewMode();
    const ranges = this.foldRangeByStart();
    const collapsed = this.collapsedStartLines();

    const result: RenderedCodeLine[] = [];
    let skipUntil = -1;

    for (let i = 0; i < lines.length; i++) {
      if (i <= skipUntil) {
        continue;
      }

      const rawText = lines[i];
      const foldRange = ranges.get(i);
      const isCollapsed = Boolean(foldRange && collapsed.has(i));
      const hiddenLineCount = isCollapsed && foldRange ? foldRange.endLine - foldRange.startLine : 0;

      if (isCollapsed && foldRange) {
        skipUntil = foldRange.endLine;
      }

      const leadingSpaces = rawText.match(/^(\s*)/)?.[1].replace(/\t/g, '  ').length ?? 0;
      const guideCount = Math.floor(leadingSpaces / 2);
      const indentGuides = Array.from({ length: guideCount }, (_, idx) => idx);

      result.push({
        lineIndex: i,
        lineNumber: i + 1,
        rawText,
        tokens: this.parser.tokenizeLine(rawText, lang, mode),
        foldRange,
        isCollapsed,
        hiddenLineCount,
        indentGuides,
      });
    }

    return result;
  });

  readonly placeholderText = computed<string>(() => {
    const tab = this.activeTab();
    if (tab === 'html') return '<!-- Write or paste your HTML here -->';
    if (tab === 'css') return '/* Write your CSS styles here */';
    return '// Write your JavaScript here';
  });

  constructor() {
    // Reset collapsed blocks when switching document or tab
    effect(() => {
      this.documentId();
      this.activeTab();
      this.collapsedStartLines.set(new Set());
    });
  }

  selectTab(tab: EditorTab): void {
    this.activeTabChange.emit(tab);
  }

  toggleFold(lineIndex: number, event?: MouseEvent): void {
    event?.stopPropagation();
    const range = this.foldRangeByStart().get(lineIndex);
    if (!range) return;

    this.collapsedStartLines.update((prev) => {
      const next = new Set(prev);
      if (next.has(lineIndex)) {
        next.delete(lineIndex);
      } else {
        next.add(lineIndex);
      }
      return next;
    });
  }

  expandAll(): void {
    this.collapsedStartLines.set(new Set());
  }

  collapseAll(): void {
    const ranges = this.foldRanges();
    if (ranges.length === 0) return;

    // Collapse outermost foldable blocks (or second-level if single root wrapper)
    const minDepth = Math.min(...ranges.map((r) => r.depth));
    const rootRanges = ranges.filter((r) => r.depth === minDepth);

    // If there is just one root wrapper covering almost the whole file, collapse its direct children
    // so the user sees a useful collapsed outline (like <header>, <main>)
    const targetRanges =
      rootRanges.length === 1 && ranges.some((r) => r.depth === minDepth + 1)
        ? ranges.filter((r) => r.depth === minDepth + 1)
        : rootRanges;

    this.collapsedStartLines.set(new Set(targetRanges.map((r) => r.startLine)));
  }

  onTextareaInput(event: Event): void {
    const target = event.target as HTMLTextAreaElement;
    this.updateActiveLineFromTextarea(target);
    this.codeChange.emit({ tab: this.activeTab(), value: target.value });
  }

  onTextareaScroll(): void {
    const textarea = this.codeTextarea?.nativeElement;
    if (!textarea) return;

    if (this.highlightLayer?.nativeElement) {
      this.highlightLayer.nativeElement.scrollTop = textarea.scrollTop;
      this.highlightLayer.nativeElement.scrollLeft = textarea.scrollLeft;
    }
    if (this.gutterLayer?.nativeElement) {
      this.gutterLayer.nativeElement.scrollTop = textarea.scrollTop;
    }
  }

  onTextareaKeyup(event: Event): void {
    this.updateActiveLineFromTextarea(event.target as HTMLTextAreaElement);
  }

  onTextareaClick(event: Event): void {
    this.updateActiveLineFromTextarea(event.target as HTMLTextAreaElement);
  }

  onTextareaKeydown(event: KeyboardEvent): void {
    const textarea = event.target as HTMLTextAreaElement;
    const value = textarea.value;
    const start = textarea.selectionStart;
    const end = textarea.selectionEnd;

    if (event.key === 'Tab') {
      event.preventDefault();
      if (event.shiftKey) {
        const lineStart = value.lastIndexOf('\n', start - 1) + 1;
        if (value.slice(lineStart, lineStart + 2) === '  ') {
          const updated = value.slice(0, lineStart) + value.slice(lineStart + 2);
          this.applyTextareaEdit(textarea, updated, Math.max(lineStart, start - 2), Math.max(lineStart, end - 2));
        }
      } else {
        const updated = value.slice(0, start) + '  ' + value.slice(end);
        this.applyTextareaEdit(textarea, updated, start + 2, start + 2);
      }
      return;
    }

    if (event.key === 'Enter') {
      event.preventDefault();
      const lineStart = value.lastIndexOf('\n', start - 1) + 1;
      const currentLine = value.slice(lineStart, start);
      const indent = currentLine.match(/^(\s*)/)?.[1] ?? '';
      const trimmedBefore = currentLine.trimEnd();
      const extraIndent =
        trimmedBefore.endsWith('{') ||
        (this.activeTab() === 'html' &&
          /<[a-zA-Z][^/>]*>$/.test(trimmedBefore) &&
          !/^<\//.test(trimmedBefore))
          ? '  '
          : '';

      const insertion = '\n' + indent + extraIndent;
      const updated = value.slice(0, start) + insertion + value.slice(end);
      const newCursor = start + insertion.length;
      this.applyTextareaEdit(textarea, updated, newCursor, newCursor);
    }
  }

  focusLineForEditing(lineIndex: number): void {
    this.expandAll();
    this.activeLineIndex.set(lineIndex);

    requestAnimationFrame(() => {
      const textarea = this.codeTextarea?.nativeElement;
      if (!textarea) return;

      const lines = this.activeCode().split('\n');
      let offset = 0;
      for (let i = 0; i < Math.min(lineIndex, lines.length); i++) {
        offset += lines[i].length + 1;
      }

      textarea.focus();
      textarea.setSelectionRange(offset, offset);
      const targetScrollTop = Math.max(0, lineIndex * 24 - 96);
      textarea.scrollTop = targetScrollTop;
      this.onTextareaScroll();
    });
  }

  private applyTextareaEdit(
    textarea: HTMLTextAreaElement,
    nextValue: string,
    selStart: number,
    selEnd: number,
  ): void {
    textarea.value = nextValue;
    this.codeChange.emit({ tab: this.activeTab(), value: nextValue });

    requestAnimationFrame(() => {
      textarea.setSelectionRange(selStart, selEnd);
      this.updateActiveLineFromTextarea(textarea);
    });
  }

  private updateActiveLineFromTextarea(textarea: HTMLTextAreaElement): void {
    const pos = textarea.selectionStart ?? 0;
    const lineIdx = textarea.value.slice(0, pos).split('\n').length - 1;
    this.activeLineIndex.set(lineIdx);
  }
}
