import {
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  HostListener,
  ViewChild,
  computed,
  effect,
  inject,
  input,
  output,
  signal,
} from '@angular/core';
import { CompareService } from '../compare.service';
import {
  CompareFoldRange,
  CompareHighlightToken,
  CompareMode,
  DiffKind,
} from '../models/compare.models';

export interface CompareRenderedLine {
  lineIndex: number;
  lineNumber: number;
  rawText: string;
  tokens: CompareHighlightToken[];
  diffKind?: DiffKind;
  isActiveDiff: boolean;
  foldRange?: CompareFoldRange;
  isCollapsed: boolean;
  hiddenLineCount: number;
}

@Component({
  selector: 'app-compare-code-editor',
  standalone: true,
  templateUrl: './compare-code-editor.component.html',
  styleUrls: ['./compare-code-editor.component.scss'],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class CompareCodeEditorComponent {
  private readonly compareService = inject(CompareService);

  @ViewChild('codeTextarea') codeTextarea?: ElementRef<HTMLTextAreaElement>;
  @ViewChild('highlightLayer') highlightLayer?: ElementRef<HTMLDivElement>;
  @ViewChild('gutterLayer') gutterLayer?: ElementRef<HTMLDivElement>;

  readonly title = input.required<string>();
  readonly content = input.required<string>();
  readonly mode = input.required<CompareMode>();
  readonly documentId = input<string>('');
  readonly lineDiffKinds = input<Record<number, DiffKind>>({});
  readonly activeDiffLine = input<number | null>(null);
  readonly jsonError = input<string | null>(null);
  readonly isEditorFullscreen = input<boolean>(false);

  readonly contentChange = output<string>();
  readonly toggleFullscreen = output<void>();
  readonly beautifyRequested = output<void>();
  readonly importRequested = output<void>();
  readonly exportRequested = output<void>();
  readonly copyRequested = output<void>();
  readonly clearRequested = output<void>();
  readonly scrollTopChange = output<number>();

  readonly collapsedStartLines = signal<ReadonlySet<number>>(new Set());
  readonly menuOpen = signal<boolean>(false);

  private isApplyingExternalScroll = false;

  readonly rawLines = computed<string[]>(() => {
    const val = this.content();
    return val ? val.split('\n') : [''];
  });

  readonly lineCount = computed<number>(() => this.rawLines().length);

  readonly textMetrics = computed(() => {
    const text = this.content();
    const chars = text.length;
    const words = text.trim() ? text.trim().split(/\s+/).length : 0;
    return { chars, words, lines: this.lineCount() };
  });

  readonly foldRanges = computed<CompareFoldRange[]>(() => {
    if (this.mode() !== 'json') return [];
    return this.compareService.computeJsonFoldRanges(this.content());
  });

  readonly foldRangeByStart = computed<Map<number, CompareFoldRange>>(() => {
    const map = new Map<number, CompareFoldRange>();
    for (const range of this.foldRanges()) {
      const existing = map.get(range.startLine);
      if (!existing || range.endLine > existing.endLine) {
        map.set(range.startLine, range);
      }
    }
    return map;
  });

  readonly hasCollapsedBlocks = computed<boolean>(() => this.collapsedStartLines().size > 0);

  readonly visibleLines = computed<CompareRenderedLine[]>(() => {
    const lines = this.rawLines();
    const currentMode = this.mode();
    const diffMap = this.lineDiffKinds();
    const activeLine = this.activeDiffLine();
    const ranges = this.foldRangeByStart();
    const collapsed = this.collapsedStartLines();

    const result: CompareRenderedLine[] = [];
    let skipUntil = -1;

    for (let i = 0; i < lines.length; i++) {
      if (i <= skipUntil) continue;

      const rawText = lines[i];
      const foldRange = ranges.get(i);
      const isCollapsed = Boolean(foldRange && collapsed.has(i));
      const hiddenLineCount = isCollapsed && foldRange ? foldRange.endLine - foldRange.startLine : 0;

      if (isCollapsed && foldRange) {
        skipUntil = foldRange.endLine;
      }

      result.push({
        lineIndex: i,
        lineNumber: i + 1,
        rawText,
        tokens: this.compareService.tokenizeLine(rawText, currentMode),
        diffKind: diffMap[i],
        isActiveDiff: activeLine === i,
        foldRange,
        isCollapsed,
        hiddenLineCount,
      });
    }

    return result;
  });

  constructor() {
    effect(() => {
      this.documentId();
      this.mode();
      this.collapsedStartLines.set(new Set());
    });
  }

  @HostListener('document:click')
  onDocumentClick(): void {
    if (this.menuOpen()) {
      this.menuOpen.set(false);
    }
  }

  toggleMenu(event: MouseEvent): void {
    event.stopPropagation();
    this.menuOpen.update((v) => !v);
  }

  onMenuAction(action: 'beautify' | 'import' | 'export' | 'copy' | 'clear', event: MouseEvent): void {
    event.stopPropagation();
    this.menuOpen.set(false);
    if (action === 'beautify') this.beautifyRequested.emit();
    else if (action === 'import') this.importRequested.emit();
    else if (action === 'export') this.exportRequested.emit();
    else if (action === 'copy') this.copyRequested.emit();
    else if (action === 'clear') this.clearRequested.emit();
  }

  toggleFold(lineIndex: number, event?: MouseEvent): void {
    event?.stopPropagation();
    if (!this.foldRangeByStart().has(lineIndex)) return;

    this.collapsedStartLines.update((prev) => {
      const next = new Set(prev);
      if (next.has(lineIndex)) next.delete(lineIndex);
      else next.add(lineIndex);
      return next;
    });
  }

  expandAll(): void {
    this.collapsedStartLines.set(new Set());
  }

  collapseAll(): void {
    const ranges = this.foldRanges();
    if (ranges.length === 0) return;

    const minDepth = Math.min(...ranges.map((r) => r.depth));
    const rootRanges = ranges.filter((r) => r.depth === minDepth);
    const targetRanges =
      rootRanges.length === 1 && ranges.some((r) => r.depth === minDepth + 1)
        ? ranges.filter((r) => r.depth === minDepth + 1)
        : rootRanges;

    this.collapsedStartLines.set(new Set(targetRanges.map((r) => r.startLine)));
  }

  setScrollTop(top: number): void {
    this.isApplyingExternalScroll = true;
    const textarea = this.codeTextarea?.nativeElement;
    const highlight = this.highlightLayer?.nativeElement;
    const gutter = this.gutterLayer?.nativeElement;

    if (textarea) textarea.scrollTop = top;
    if (highlight) highlight.scrollTop = top;
    if (gutter) gutter.scrollTop = top;

    requestAnimationFrame(() => {
      this.isApplyingExternalScroll = false;
    });
  }

  scrollToLine(lineIndex: number): void {
    const targetTop = Math.max(0, lineIndex * 24 - 96);
    this.setScrollTop(targetTop);
  }

  onTextareaInput(event: Event): void {
    const target = event.target as HTMLTextAreaElement;
    this.contentChange.emit(target.value);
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

    if (!this.isApplyingExternalScroll) {
      this.scrollTopChange.emit(textarea.scrollTop);
    }
  }

  onFoldedScroll(): void {
    const highlight = this.highlightLayer?.nativeElement;
    if (!highlight) return;
    if (this.gutterLayer?.nativeElement) {
      this.gutterLayer.nativeElement.scrollTop = highlight.scrollTop;
    }
    if (!this.isApplyingExternalScroll) {
      this.scrollTopChange.emit(highlight.scrollTop);
    }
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
          this.applyEdit(textarea, updated, Math.max(lineStart, start - 2), Math.max(lineStart, end - 2));
        }
      } else {
        const updated = value.slice(0, start) + '  ' + value.slice(end);
        this.applyEdit(textarea, updated, start + 2, start + 2);
      }
      return;
    }

    if (event.key === 'Enter') {
      event.preventDefault();
      const lineStart = value.lastIndexOf('\n', start - 1) + 1;
      const currentLine = value.slice(lineStart, start);
      const indent = currentLine.match(/^(\s*)/)?.[1] ?? '';
      const trimmed = currentLine.trimEnd();
      const extraIndent = trimmed.endsWith('{') || trimmed.endsWith('[') ? '  ' : '';
      const insertion = '\n' + indent + extraIndent;
      const updated = value.slice(0, start) + insertion + value.slice(end);
      const pos = start + insertion.length;
      this.applyEdit(textarea, updated, pos, pos);
    }
  }

  focusLineForEditing(lineIndex: number): void {
    this.expandAll();
    requestAnimationFrame(() => {
      const textarea = this.codeTextarea?.nativeElement;
      if (!textarea) return;
      const lines = this.content().split('\n');
      let offset = 0;
      for (let i = 0; i < Math.min(lineIndex, lines.length); i++) {
        offset += lines[i].length + 1;
      }
      textarea.focus();
      textarea.setSelectionRange(offset, offset);
      textarea.scrollTop = Math.max(0, lineIndex * 24 - 96);
      this.onTextareaScroll();
    });
  }

  private applyEdit(
    textarea: HTMLTextAreaElement,
    nextValue: string,
    selStart: number,
    selEnd: number,
  ): void {
    textarea.value = nextValue;
    this.contentChange.emit(nextValue);
    requestAnimationFrame(() => {
      textarea.setSelectionRange(selStart, selEnd);
    });
  }
}
