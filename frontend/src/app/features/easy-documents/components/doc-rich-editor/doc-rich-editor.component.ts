import {
  AfterViewInit,
  Component,
  ElementRef,
  EventEmitter,
  Input,
  OnChanges,
  Output,
  SimpleChanges,
  ViewChild,
  signal,
} from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';

@Component({
  selector: 'app-doc-rich-editor',
  standalone: true,
  imports: [CommonModule, FormsModule],
  template: `
    <div class="rich-editor-shell" [class.is-fullscreen]="isFullscreen()">
      <!-- Toolbar -->
      <div class="rich-toolbar" (mousedown)="$event.preventDefault()">
        <!-- Row 1: History, Block, Font, Size, Weight, Style, Colors, Alignment, Spacing, Lists -->
        <div class="toolbar-row">
          <div class="tool-group">
            <button type="button" class="tb-btn" (click)="exec('undo')" title="Undo (Ctrl+Z)">↶</button>
            <button type="button" class="tb-btn" (click)="exec('redo')" title="Redo (Ctrl+Y)">↷</button>
          </div>

          <span class="tb-sep"></span>

          <div class="tool-group">
            <select
              class="tb-select"
              [ngModel]="activeBlock()"
              (mousedown)="saveSelection()"
              (ngModelChange)="applyBlockFormat($event)"
              title="Block Format"
            >
              <option value="p">Paragraph</option>
              <option value="h1">Heading 1</option>
              <option value="h2">Heading 2</option>
              <option value="h3">Heading 3</option>
              <option value="h4">Heading 4</option>
              <option value="pre">Preformatted</option>
            </select>

            <select
              class="tb-select"
              [ngModel]="activeFontFamily()"
              (mousedown)="saveSelection()"
              (ngModelChange)="applyFontFamily($event)"
              title="Font Family"
            >
              <option value="Segoe UI">Segoe UI</option>
              <option value="Inter, sans-serif">Inter</option>
              <option value="Arial, sans-serif">Arial</option>
              <option value="Georgia, serif">Georgia</option>
              <option value="Times New Roman, serif">Times New Roman</option>
              <option value="Verdana, sans-serif">Verdana</option>
              <option value="Courier New, monospace">Courier New</option>
            </select>

            <select
              class="tb-select tb-select-sm"
              [ngModel]="activeFontSize()"
              (mousedown)="saveSelection()"
              (ngModelChange)="applyFontSize($event)"
              title="Font Size"
            >
              <option value="12px">12 px</option>
              <option value="14px">14 px</option>
              <option value="16px">16 px</option>
              <option value="18px">18 px</option>
              <option value="20px">20 px</option>
              <option value="24px">24 px</option>
              <option value="28px">28 px</option>
              <option value="32px">32 px</option>
              <option value="36px">36 px</option>
            </select>

            <select
              class="tb-select tb-select-sm"
              [ngModel]="activeFontWeight()"
              (mousedown)="saveSelection()"
              (ngModelChange)="applyFontWeight($event)"
              title="Font Weight"
            >
              <option value="400">Regular</option>
              <option value="500">Medium</option>
              <option value="600">SemiBold</option>
              <option value="700">Bold</option>
              <option value="800">ExtraBold</option>
            </select>
          </div>

          <span class="tb-sep"></span>

          <div class="tool-group">
            <button type="button" class="tb-btn" [class.active]="isCmdActive('bold')" (click)="exec('bold')" title="Bold (Ctrl+B)"><b>B</b></button>
            <button type="button" class="tb-btn" [class.active]="isCmdActive('italic')" (click)="exec('italic')" title="Italic (Ctrl+I)"><i>I</i></button>
            <button type="button" class="tb-btn" [class.active]="isCmdActive('underline')" (click)="exec('underline')" title="Underline (Ctrl+U)"><u>U</u></button>
            <button type="button" class="tb-btn" [class.active]="isCmdActive('strikeThrough')" (click)="exec('strikeThrough')" title="Strikethrough"><s>S</s></button>
            <button type="button" class="tb-btn" [class.active]="isCmdActive('superscript')" (click)="exec('superscript')" title="Superscript">x²</button>
            <button type="button" class="tb-btn" [class.active]="isCmdActive('subscript')" (click)="exec('subscript')" title="Subscript">x₂</button>
          </div>

          <span class="tb-sep"></span>

          <div class="tool-group">
            <label class="color-btn" title="Text Color" (mousedown)="saveSelection()">
              <span class="color-letter" [style.border-bottom-color]="textColor()">A</span>
              <input type="color" [value]="textColor()" (input)="applyTextColor($event)" />
            </label>
            <label class="color-btn" title="Highlight / Background Color" (mousedown)="saveSelection()">
              <span class="color-letter" [style.border-bottom-color]="highlightColor()">🖍️</span>
              <input type="color" [value]="highlightColor()" (input)="applyHighlightColor($event)" />
            </label>
          </div>

          <span class="tb-sep"></span>

          <div class="tool-group">
            <button type="button" class="tb-btn" [class.active]="isCmdActive('justifyLeft')" (click)="exec('justifyLeft')" title="Align Left">≡</button>
            <button type="button" class="tb-btn" [class.active]="isCmdActive('justifyCenter')" (click)="exec('justifyCenter')" title="Align Center">≣</button>
            <button type="button" class="tb-btn" [class.active]="isCmdActive('justifyRight')" (click)="exec('justifyRight')" title="Align Right">⫶</button>
            <button type="button" class="tb-btn" [class.active]="isCmdActive('justifyFull')" (click)="exec('justifyFull')" title="Justify">▤</button>
          </div>

          <span class="tb-sep"></span>

          <div class="tool-group">
            <select
              class="tb-select tb-select-xs"
              [ngModel]="activeLineHeight()"
              (mousedown)="saveSelection()"
              (ngModelChange)="applyLineHeight($event)"
              title="Line Spacing"
            >
              <option value="1.0">1.0×</option>
              <option value="1.15">1.15×</option>
              <option value="1.5">1.5×</option>
              <option value="1.75">1.75×</option>
              <option value="2.0">2.0×</option>
              <option value="2.5">2.5×</option>
            </select>

            <button type="button" class="tb-btn" [class.active]="isCmdActive('insertUnorderedList')" (click)="exec('insertUnorderedList')" title="Bulleted List">•≡</button>
            <button type="button" class="tb-btn" [class.active]="isCmdActive('insertOrderedList')" (click)="exec('insertOrderedList')" title="Numbered List">1≡</button>
            <button type="button" class="tb-btn" (click)="exec('outdent')" title="Decrease Indent">⇤</button>
            <button type="button" class="tb-btn" (click)="exec('indent')" title="Increase Indent">⇥</button>
          </div>
        </div>

        <!-- Row 2: Insertions, Code, Symbols, Clear Formatting, Source & Fullscreen -->
        <div class="toolbar-row toolbar-row-bottom">
          <div class="tool-group">
            <button type="button" class="tb-btn" (click)="insertLink()" title="Insert Link">🔗</button>
            <button type="button" class="tb-btn" (click)="exec('unlink')" title="Remove Link">⛓️‍💥</button>
            <button type="button" class="tb-btn" (click)="insertImage()" title="Insert Image URL">🖼️</button>
            <button type="button" class="tb-btn" (click)="insertTable()" title="Insert Table">⊞</button>
            <button type="button" class="tb-btn" (click)="insertBlockquote()" title="Blockquote">❝</button>
            <button type="button" class="tb-btn" (click)="insertInlineCode()" title="Inline Code">&lt;/&gt;</button>
            <button type="button" class="tb-btn" (click)="insertHorizontalRule()" title="Divider Line">―</button>

            <select
              class="tb-select tb-select-xs"
              [ngModel]="''"
              (mousedown)="saveSelection()"
              (ngModelChange)="insertSymbol($event)"
              title="Insert Symbol"
            >
              <option value="" disabled>Ω</option>
              <option value="•">• Bullet</option>
              <option value="→">→ Arrow</option>
              <option value="✓">✓ Check</option>
              <option value="⚠️">⚠️ Warning</option>
              <option value="©">© Copyright</option>
              <option value="®">® Registered</option>
              <option value="™">™ Trademark</option>
              <option value="°">° Degree</option>
              <option value="±">± Plus/Minus</option>
              <option value="×">× Multiply</option>
              <option value="≤">≤ Less/Equal</option>
              <option value="≥">≥ Greater/Equal</option>
              <option value="≠">≠ Not Equal</option>
              <option value="★">★ Star</option>
            </select>

            <button type="button" class="tb-btn" (click)="clearFormatting()" title="Clear Formatting">Tₓ</button>
          </div>

          <div class="tool-group">
            <button
              type="button"
              class="tb-btn"
              [class.active]="isFullscreen()"
              (click)="toggleFullscreen()"
              title="Toggle Editor Fullscreen"
            >
              ⛶
            </button>
            <button
              type="button"
              class="tb-btn tb-source-btn"
              [class.active]="isSourceMode()"
              (click)="toggleSourceMode()"
              title="View / Edit HTML Source"
            >
              &lt;/&gt; Source
            </button>
          </div>
        </div>
      </div>

      <!-- WYSIWYG Editing Surface -->
      <div
        *ngIf="!isSourceMode()"
        #editorSurface
        class="rich-surface"
        contenteditable="true"
        (input)="onSurfaceInput()"
        (keyup)="onSelectionActivity()"
        (mouseup)="onSelectionActivity()"
        (blur)="saveSelection()"
        [attr.data-placeholder]="placeholder"
      ></div>

      <!-- HTML Source Mode -->
      <textarea
        *ngIf="isSourceMode()"
        class="source-textarea"
        [ngModel]="value"
        (ngModelChange)="onSourceInput($event)"
        rows="12"
        placeholder="<p>Write or paste HTML content...</p>"
      ></textarea>
    </div>
  `,
  styles: [`
    .rich-editor-shell {
      border: 1px solid var(--border-color);
      border-radius: 12px;
      background: var(--bg-card);
      overflow: hidden;
      display: flex;
      flex-direction: column;
    }

    .rich-editor-shell.is-fullscreen {
      position: fixed;
      inset: 0;
      z-index: 2600;
      border-radius: 0;
      border: none;
    }

    .rich-toolbar {
      background: rgba(148, 163, 184, 0.06);
      border-bottom: 1px solid var(--border-color);
      padding: 6px 10px;
      display: flex;
      flex-direction: column;
      gap: 6px;
      user-select: none;
    }

    .toolbar-row {
      display: flex;
      align-items: center;
      flex-wrap: wrap;
      gap: 4px;
    }

    .toolbar-row-bottom {
      justify-content: space-between;
      border-top: 1px solid var(--border-color);
      padding-top: 6px;
    }

    .tool-group {
      display: inline-flex;
      align-items: center;
      gap: 3px;
      flex-wrap: wrap;
    }

    .tb-sep {
      width: 1px;
      height: 20px;
      background: var(--border-color);
      margin: 0 4px;
    }

    .tb-btn {
      min-width: 28px;
      height: 28px;
      padding: 0 7px;
      border-radius: 6px;
      border: 1px solid transparent;
      background: transparent;
      color: var(--text-primary);
      font-size: 0.84rem;
      cursor: pointer;
      display: inline-flex;
      align-items: center;
      justify-content: center;
      transition: all 0.15s;
    }

    .tb-btn:hover {
      background: rgba(99, 102, 241, 0.12);
      border-color: rgba(99, 102, 241, 0.28);
    }

    .tb-btn.active {
      background: rgba(99, 102, 241, 0.18);
      border-color: rgba(99, 102, 241, 0.45);
      color: var(--accent-primary, #6366f1);
    }

    .tb-source-btn {
      font-weight: 600;
      font-size: 0.78rem;
      border-color: var(--border-color);
      background: var(--bg-card);
      gap: 4px;
    }

    .tb-select {
      height: 28px;
      padding: 0 8px;
      border-radius: 6px;
      border: 1px solid var(--border-color);
      background: var(--bg-card);
      color: var(--text-primary);
      font-size: 0.8rem;
      font-weight: 500;
      cursor: pointer;
      outline: none;
    }

    .tb-select-sm {
      max-width: 96px;
    }

    .tb-select-xs {
      max-width: 74px;
    }

    .color-btn {
      position: relative;
      min-width: 30px;
      height: 28px;
      padding: 0 6px;
      border-radius: 6px;
      border: 1px solid transparent;
      display: inline-flex;
      align-items: center;
      justify-content: center;
      cursor: pointer;
    }

    .color-btn:hover {
      background: rgba(99, 102, 241, 0.12);
      border-color: rgba(99, 102, 241, 0.28);
    }

    .color-letter {
      font-weight: 800;
      font-size: 0.88rem;
      line-height: 1;
      padding-bottom: 2px;
      border-bottom: 3px solid #ef4444;
    }

    .color-btn input[type='color'] {
      position: absolute;
      inset: 0;
      opacity: 0;
      width: 100%;
      height: 100%;
      cursor: pointer;
    }

    .rich-surface {
      min-height: 240px;
      max-height: 420px;
      overflow-y: auto;
      padding: 14px 16px;
      outline: none;
      font-size: 16px;
      line-height: 1.6;
      color: var(--text-primary);
      background: var(--bg-card);
      resize: vertical;
    }

    .rich-editor-shell.is-fullscreen .rich-surface,
    .rich-editor-shell.is-fullscreen .source-textarea {
      max-height: none;
      flex: 1;
      height: 100%;
    }

    .rich-surface:empty::before {
      content: attr(data-placeholder);
      color: var(--text-secondary);
      opacity: 0.65;
      pointer-events: none;
    }

    .rich-surface :is(h1, h2, h3, h4) {
      margin: 0.5em 0 0.3em;
      font-weight: 700;
    }

    .rich-surface blockquote {
      border-left: 4px solid var(--accent-primary, #6366f1);
      margin: 8px 0;
      padding: 6px 12px;
      background: rgba(99, 102, 241, 0.06);
      border-radius: 0 8px 8px 0;
    }

    .rich-surface table {
      border-collapse: collapse;
      width: 100%;
      margin: 8px 0;
    }

    .rich-surface th,
    .rich-surface td {
      border: 1px solid var(--border-color);
      padding: 6px 10px;
    }

    .rich-surface code {
      background: rgba(148, 163, 184, 0.18);
      padding: 2px 5px;
      border-radius: 4px;
      font-family: monospace;
      font-size: 0.9em;
    }

    .source-textarea {
      width: 100%;
      min-height: 240px;
      padding: 14px 16px;
      border: none;
      outline: none;
      resize: vertical;
      font-family: 'Courier New', monospace;
      font-size: 0.9rem;
      line-height: 1.5;
      background: #0f172a;
      color: #e2e8f0;
      box-sizing: border-box;
    }
  `],
})
export class DocRichEditorComponent implements AfterViewInit, OnChanges {
  @Input() value = '';
  @Input() placeholder = 'Write rich content here...';
  @Output() valueChange = new EventEmitter<string>();

  @ViewChild('editorSurface') editorSurface?: ElementRef<HTMLDivElement>;

  readonly isSourceMode = signal<boolean>(false);
  readonly isFullscreen = signal<boolean>(false);
  readonly activeBlock = signal<string>('p');
  readonly activeFontFamily = signal<string>('Segoe UI');
  readonly activeFontSize = signal<string>('16px');
  readonly activeFontWeight = signal<string>('400');
  readonly activeLineHeight = signal<string>('1.5');
  readonly textColor = signal<string>('#dc2626');
  readonly highlightColor = signal<string>('#fef08a');

  private savedRange: Range | null = null;
  private lastEmittedValue = '';

  ngAfterViewInit(): void {
    this.syncSurfaceFromInput();
  }

  ngOnChanges(changes: SimpleChanges): void {
    if (changes['value'] && !changes['value'].firstChange) {
      if (this.value !== this.lastEmittedValue) {
        this.syncSurfaceFromInput();
      }
    }
  }

  private syncSurfaceFromInput(): void {
    const el = this.editorSurface?.nativeElement;
    if (!el) return;
    if (el.innerHTML !== (this.value || '')) {
      el.innerHTML = this.value || '';
    }
    this.lastEmittedValue = this.value || '';
  }

  onSurfaceInput(): void {
    const el = this.editorSurface?.nativeElement;
    if (!el) return;
    const html = el.innerHTML;
    this.lastEmittedValue = html;
    this.valueChange.emit(html);
  }

  onSourceInput(html: string): void {
    this.lastEmittedValue = html;
    this.valueChange.emit(html);
  }

  toggleSourceMode(): void {
    const next = !this.isSourceMode();
    this.isSourceMode.set(next);
    if (!next) {
      setTimeout(() => this.syncSurfaceFromInput(), 0);
    }
  }

  toggleFullscreen(): void {
    this.isFullscreen.update((v) => !v);
  }

  saveSelection(): void {
    const sel = window.getSelection();
    const surface = this.editorSurface?.nativeElement;
    if (!sel || sel.rangeCount === 0 || !surface) return;
    const range = sel.getRangeAt(0);
    if (surface.contains(range.commonAncestorContainer)) {
      this.savedRange = range.cloneRange();
    }
  }

  private restoreSelection(): void {
    const surface = this.editorSurface?.nativeElement;
    if (!surface) return;
    surface.focus();
    if (this.savedRange) {
      const sel = window.getSelection();
      if (sel) {
        sel.removeAllRanges();
        sel.addRange(this.savedRange);
      }
    }
  }

  onSelectionActivity(): void {
    this.saveSelection();
  }

  isCmdActive(cmd: string): boolean {
    if (this.isSourceMode()) return false;
    try {
      return document.queryCommandState(cmd);
    } catch {
      return false;
    }
  }

  exec(cmd: string, value?: string): void {
    if (this.isSourceMode()) return;
    this.restoreSelection();
    document.execCommand(cmd, false, value);
    this.saveSelection();
    this.onSurfaceInput();
  }

  applyBlockFormat(tag: string): void {
    this.activeBlock.set(tag);
    this.exec('formatBlock', `<${tag}>`);
  }

  applyFontFamily(family: string): void {
    this.activeFontFamily.set(family);
    this.applyInlineStyle({ fontFamily: family });
  }

  applyFontSize(size: string): void {
    this.activeFontSize.set(size);
    this.applyInlineStyle({ fontSize: size });
  }

  applyFontWeight(weight: string): void {
    this.activeFontWeight.set(weight);
    this.applyInlineStyle({ fontWeight: weight });
  }

  applyLineHeight(lineHeight: string): void {
    this.activeLineHeight.set(lineHeight);
    if (this.isSourceMode()) return;
    this.restoreSelection();
    const sel = window.getSelection();
    const surface = this.editorSurface?.nativeElement;
    if (!sel || sel.rangeCount === 0 || !surface) return;

    let node: Node | null = sel.getRangeAt(0).commonAncestorContainer;
    while (node && node !== surface) {
      if (
        node instanceof HTMLElement &&
        ['P', 'DIV', 'H1', 'H2', 'H3', 'H4', 'LI', 'BLOCKQUOTE', 'PRE'].includes(node.tagName)
      ) {
        node.style.lineHeight = lineHeight;
        this.onSurfaceInput();
        return;
      }
      node = node.parentNode;
    }

    // If text sits directly inside the surface, wrap selection in a span with line-height
    this.applyInlineStyle({ lineHeight, display: 'inline-block' });
  }

  applyTextColor(event: Event): void {
    const color = (event.target as HTMLInputElement).value;
    if (!color) return;
    this.textColor.set(color);
    this.exec('foreColor', color);
  }

  applyHighlightColor(event: Event): void {
    const color = (event.target as HTMLInputElement).value;
    if (!color) return;
    this.highlightColor.set(color);
    this.exec('hiliteColor', color);
  }

  insertLink(): void {
    this.saveSelection();
    const url = prompt('Enter link URL:', 'https://');
    if (url && url.trim()) {
      this.exec('createLink', url.trim());
    }
  }

  insertImage(): void {
    this.saveSelection();
    const url = prompt('Enter image URL:', 'https://');
    if (url && url.trim()) {
      const safeUrl = url.trim().replace(/"/g, '&quot;');
      this.exec(
        'insertHTML',
        `<img src="${safeUrl}" alt="Embedded image" style="max-width:100%;height:auto;border-radius:8px;margin:8px 0;" />`,
      );
    }
  }

  insertTable(): void {
    this.saveSelection();
    const tableHtml = `
      <table>
        <thead>
          <tr><th>Column 1</th><th>Column 2</th><th>Column 3</th></tr>
        </thead>
        <tbody>
          <tr><td>Value 1</td><td>Value 2</td><td>Value 3</td></tr>
          <tr><td>Value 4</td><td>Value 5</td><td>Value 6</td></tr>
        </tbody>
      </table><p><br></p>`;
    this.exec('insertHTML', tableHtml);
  }

  insertBlockquote(): void {
    this.exec('formatBlock', '<blockquote>');
  }

  insertInlineCode(): void {
    if (this.isSourceMode()) return;
    this.restoreSelection();
    const sel = window.getSelection();
    const selectedText = sel ? sel.toString() : '';
    const escaped = (selectedText || 'code')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;');
    this.exec('insertHTML', `<code>${escaped}</code>`);
  }

  insertHorizontalRule(): void {
    this.exec('insertHorizontalRule');
  }

  insertSymbol(symbol: string): void {
    if (!symbol) return;
    this.exec('insertText', symbol);
  }

  clearFormatting(): void {
    this.exec('removeFormat');
  }

  private applyInlineStyle(styles: Partial<CSSStyleDeclaration>): void {
    if (this.isSourceMode()) return;
    this.restoreSelection();
    const sel = window.getSelection();
    const surface = this.editorSurface?.nativeElement;
    if (!sel || sel.rangeCount === 0 || !surface) return;

    const range = sel.getRangeAt(0);
    if (!surface.contains(range.commonAncestorContainer)) return;

    const span = document.createElement('span');
    Object.assign(span.style, styles);

    if (range.collapsed) {
      span.innerHTML = '&#8203;';
      range.insertNode(span);
      const nextRange = document.createRange();
      nextRange.setStart(span.firstChild || span, 1);
      nextRange.collapse(true);
      sel.removeAllRanges();
      sel.addRange(nextRange);
    } else {
      const contents = range.extractContents();
      span.appendChild(contents);
      range.insertNode(span);
      const nextRange = document.createRange();
      nextRange.selectNodeContents(span);
      sel.removeAllRanges();
      sel.addRange(nextRange);
    }

    this.saveSelection();
    this.onSurfaceInput();
  }
}
