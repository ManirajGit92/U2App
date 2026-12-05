import {
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  HostListener,
  OnDestroy,
  ViewChild,
  computed,
  effect,
  inject,
  signal,
} from '@angular/core';
import { FormsModule } from '@angular/forms';
import { LayoutStateService } from '../../core/services/layout-state.service';
import { ToastService } from '../../core/services/toast.service';
import { HtmlCodeEditorComponent } from './components/html-code-editor.component';
import {
  AiAssistantMessage,
  AiCodeProposal,
  ConfirmDialogState,
  EditorTab,
  HtmlDocument,
  LayoutMode,
  TagSummary,
  ViewMode,
} from './models/html-viewer.models';
import { HtmlAiService } from './services/html-ai.service';
import { HtmlDocumentService } from './services/html-document.service';
import { HtmlParserService } from './services/html-parser.service';

const COMMON_REPLACEMENT_TAGS = [
  'section',
  'div',
  'article',
  'main',
  'aside',
  'header',
  'footer',
  'nav',
  'span',
  'p',
  'h1',
  'h2',
  'h3',
  'ul',
  'ol',
  'li',
  'button',
  'a',
];

@Component({
  selector: 'app-html-viewer',
  standalone: true,
  imports: [FormsModule, HtmlCodeEditorComponent],
  templateUrl: './html-viewer.component.html',
  styleUrls: ['./html-viewer.component.scss'],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: {
    '[class.is-fullscreen]': 'isFullScreen()',
  },
})
export class HtmlViewerComponent implements OnDestroy {
  readonly docService = inject(HtmlDocumentService);
  private readonly parser = inject(HtmlParserService);
  private readonly aiService = inject(HtmlAiService);
  private readonly toast = inject(ToastService);
  private readonly layoutState = inject(LayoutStateService);

  @ViewChild(HtmlCodeEditorComponent) codeEditor?: HtmlCodeEditorComponent;
  @ViewChild('fileInput') fileInput?: ElementRef<HTMLInputElement>;
  @ViewChild('splitContainer') splitContainer?: ElementRef<HTMLDivElement>;

  private previewFrameEl?: HTMLIFrameElement;
  private latestPreviewHtml = '';

  @ViewChild('previewFrame')
  set previewFrame(ref: ElementRef<HTMLIFrameElement> | undefined) {
    this.previewFrameEl = ref?.nativeElement;
    if (this.previewFrameEl && this.latestPreviewHtml) {
      this.previewFrameEl.srcdoc = this.latestPreviewHtml;
    }
  }

  // Layout & UI state
  readonly activeTab = signal<EditorTab>('html');
  readonly layoutMode = signal<LayoutMode>('split');
  readonly sidebarCollapsed = signal<boolean>(false);
  readonly isFullScreen = this.layoutState.manualFullScreen;
  readonly splitRatio = signal<number>(52);
  readonly isResizingSplit = signal<boolean>(false);

  // Sidebar accordion states
  readonly myCodesExpanded = signal<boolean>(true);
  readonly controlsExpanded = signal<boolean>(true);
  readonly viewModeExpanded = signal<boolean>(true);
  readonly tagManagerExpanded = signal<boolean>(true);
  readonly aiAssistantExpanded = signal<boolean>(true);
  readonly copied = signal<boolean>(false);

  // Document menu & inline rename state
  readonly openMenuDocId = signal<string | null>(null);
  readonly renamingDocId = signal<string | null>(null);
  readonly renameDraft = signal<string>('');

  // Tag Manager state
  readonly selectedTag = signal<string>('');
  readonly replacementTag = signal<string>('section');
  readonly customReplaceMode = signal<boolean>(false);
  readonly commonTags = COMMON_REPLACEMENT_TAGS;

  // Confirmation modal state
  readonly confirmDialog = signal<ConfirmDialogState | null>(null);

  // Live Preview state
  readonly previewError = signal<string | null>(null);
  private previewDebounceTimer?: ReturnType<typeof setTimeout>;
  private copiedResetTimer?: ReturnType<typeof setTimeout>;

  // AI Assistant state
  readonly aiPrompt = signal<string>('');
  readonly aiLoading = signal<boolean>(false);
  readonly aiError = signal<string | null>(null);
  readonly aiMessages = signal<AiAssistantMessage[]>([]);
  readonly activeProposal = signal<AiCodeProposal | null>(null);
  readonly proposalPreviewTab = signal<EditorTab>('html');

  // Derived signals
  readonly activeDoc = this.docService.activeDocument;
  readonly filteredDocs = this.docService.filteredDocuments;
  readonly viewMode = this.docService.viewMode;

  readonly detectedTags = computed<TagSummary[]>(() =>
    this.parser.extractTags(this.activeDoc().html),
  );

  readonly selectedTagInfo = computed<TagSummary | null>(() => {
    const selected = this.selectedTag();
    return this.detectedTags().find((t) => t.tag === selected) ?? null;
  });

  constructor() {
    // Auto-refresh Live Preview whenever active document's HTML, CSS, or JS changes
    effect(() => {
      const doc = this.activeDoc();
      this.schedulePreviewRefresh(doc.html, doc.css, doc.js);
    });

    // Keep Tag Manager selection valid when HTML changes
    effect(() => {
      const tags = this.detectedTags();
      const current = this.selectedTag();
      if (tags.length === 0) {
        if (current !== '') {
          this.selectedTag.set('');
        }
      } else if (!tags.some((t) => t.tag === current)) {
        this.selectedTag.set(tags[0].tag);
      }
    });
  }

  ngOnDestroy(): void {
    this.layoutState.resetManualFullScreen();
    if (this.previewDebounceTimer) {
      clearTimeout(this.previewDebounceTimer);
    }
    if (this.copiedResetTimer) {
      clearTimeout(this.copiedResetTimer);
    }
  }

  @HostListener('window:message', ['$event'])
  onWindowMessage(event: MessageEvent): void {
    const data = event.data as { source?: string; type?: string; message?: string } | null;
    if (data && data.source === 'u2-html-preview' && data.type === 'runtime-error') {
      this.previewError.set(data.message || 'Runtime JavaScript error in preview.');
    }
  }

  @HostListener('document:click')
  onDocumentClick(): void {
    if (this.openMenuDocId()) {
      this.openMenuDocId.set(null);
    }
  }

  @HostListener('window:mousemove', ['$event'])
  onWindowMouseMove(event: MouseEvent): void {
    if (!this.isResizingSplit()) return;
    const container = this.splitContainer?.nativeElement;
    if (!container) return;

    const rect = container.getBoundingClientRect();
    if (rect.width <= 0) return;

    const percent = ((event.clientX - rect.left) / rect.width) * 100;
    const clamped = Math.max(20, Math.min(80, percent));
    this.splitRatio.set(Math.round(clamped * 10) / 10);
  }

  @HostListener('window:mouseup')
  onWindowMouseUp(): void {
    if (this.isResizingSplit()) {
      this.isResizingSplit.set(false);
    }
  }

  startSplitResize(event: MouseEvent): void {
    event.preventDefault();
    this.isResizingSplit.set(true);
  }

  resetSplitRatio(): void {
    this.splitRatio.set(52);
  }

  // ── Document Management ──────────────────────────────────────────────────

  addHtmlCode(): void {
    const created = this.docService.createDocument();
    this.activeTab.set('html');
    this.toast.show('Document Created', `Created "${created.name}".`, 'success');
  }

  selectDocument(doc: HtmlDocument): void {
    if (this.renamingDocId() === doc.id) return;
    this.docService.selectDocument(doc.id);
    this.openMenuDocId.set(null);
    this.activeProposal.set(null);
  }

  toggleDocMenu(docId: string, event: MouseEvent): void {
    event.stopPropagation();
    this.openMenuDocId.update((curr) => (curr === docId ? null : docId));
  }

  startRename(doc: HtmlDocument, event: MouseEvent): void {
    event.stopPropagation();
    this.openMenuDocId.set(null);
    this.renamingDocId.set(doc.id);
    this.renameDraft.set(doc.name);
  }

  commitRename(docId: string): void {
    const nextName = this.renameDraft().trim();
    if (nextName) {
      this.docService.renameDocument(docId, nextName);
      this.toast.show('Renamed', `Document renamed to "${nextName}".`, 'info');
    }
    this.renamingDocId.set(null);
  }

  cancelRename(): void {
    this.renamingDocId.set(null);
  }

  confirmDeleteDocument(doc: HtmlDocument, event: MouseEvent): void {
    event.stopPropagation();
    this.openMenuDocId.set(null);
    this.confirmDialog.set({
      title: 'Delete HTML Document',
      message: `Are you sure you want to delete "${doc.name}"? This cannot be undone.`,
      confirmLabel: 'Delete',
      variant: 'danger',
      onConfirm: () => {
        this.docService.deleteDocument(doc.id);
        this.toast.show('Deleted', `Removed "${doc.name}".`, 'info');
        this.confirmDialog.set(null);
      },
    });
  }

  // ── Code Editor & Controls ───────────────────────────────────────────────

  onEditorCodeChange(change: { tab: EditorTab; value: string }): void {
    this.docService.updateActiveCode(change.tab, change.value);
  }

  loadSample(): void {
    this.docService.loadSampleIntoActive();
    this.activeTab.set('html');
    this.toast.show('Sample Loaded', 'Loaded Playground Demo sample code.', 'success');
  }

  beautifyHtml(): void {
    const currentHtml = this.activeDoc().html;
    if (!currentHtml.trim()) {
      this.toast.show('Nothing to Beautify', 'HTML editor is currently empty.', 'warning');
      return;
    }
    const formatted = this.parser.formatHtml(currentHtml);
    this.docService.updateActiveCode('html', formatted);
    this.toast.show('HTML Beautified', 'Formatted HTML with clean indentation.', 'success');
  }

  copyAllCode(): void {
    const doc = this.activeDoc();
    const parts = [
      doc.html.trim() ? `<!-- HTML -->\n${doc.html}` : '',
      doc.css.trim() ? `/* CSS */\n${doc.css}` : '',
      doc.js.trim() ? `// JavaScript\n${doc.js}` : '',
    ].filter(Boolean);

    if (parts.length === 0) {
      this.toast.show('Nothing to Copy', 'Current document has no code.', 'warning');
      return;
    }

    navigator.clipboard
      .writeText(parts.join('\n\n'))
      .then(() => {
        this.copied.set(true);
        this.toast.show('Copied', 'Copied HTML, CSS, and JS to clipboard.', 'success');
        if (this.copiedResetTimer) clearTimeout(this.copiedResetTimer);
        this.copiedResetTimer = setTimeout(() => this.copied.set(false), 2000);
      })
      .catch(() => {
        this.toast.show('Copy Failed', 'Unable to access clipboard.', 'error');
      });
  }

  clearCode(): void {
    const doc = this.activeDoc();
    if (!doc.html.trim() && !doc.css.trim() && !doc.js.trim()) {
      return;
    }
    this.confirmDialog.set({
      title: 'Clear Current Document',
      message: `Clear all HTML, CSS, and JavaScript in "${doc.name}"?`,
      confirmLabel: 'Clear All',
      variant: 'danger',
      onConfirm: () => {
        this.docService.clearActiveDocument();
        this.previewError.set(null);
        this.toast.show('Cleared', `Cleared "${doc.name}".`, 'info');
        this.confirmDialog.set(null);
      },
    });
  }

  triggerImportFile(): void {
    this.fileInput?.nativeElement.click();
  }

  onFileSelected(event: Event): void {
    const input = event.target as HTMLInputElement;
    const file = input.files?.[0];
    input.value = '';
    if (!file) return;

    const maxBytes = 2 * 1024 * 1024; // 2 MB limit
    if (file.size > maxBytes) {
      this.toast.show('File Too Large', 'Please select a file smaller than 2 MB.', 'error');
      return;
    }

    const ext = file.name.split('.').pop()?.toLowerCase() ?? '';
    if (!['html', 'htm', 'css', 'js'].includes(ext)) {
      this.toast.show(
        'Unsupported File Type',
        'Please import an .html, .htm, .css, or .js file.',
        'error',
      );
      return;
    }

    const reader = new FileReader();
    reader.onload = () => {
      const content = typeof reader.result === 'string' ? reader.result : '';
      if (ext === 'css') {
        this.docService.updateActiveCode('css', content);
        this.activeTab.set('css');
        this.toast.show('CSS Imported', `Loaded "${file.name}" into CSS tab.`, 'success');
      } else if (ext === 'js') {
        this.docService.updateActiveCode('js', content);
        this.activeTab.set('js');
        this.toast.show('JavaScript Imported', `Loaded "${file.name}" into JS tab.`, 'success');
      } else {
        const parsed = this.parser.parseImportedHtml(content);
        this.docService.updateActiveDocumentBundle({
          html: parsed.html,
          css: parsed.css !== undefined ? parsed.css : this.activeDoc().css,
          js: parsed.js !== undefined ? parsed.js : this.activeDoc().js,
        });
        this.activeTab.set('html');
        this.toast.show('HTML Imported', `Loaded "${file.name}" into "${this.activeDoc().name}".`, 'success');
      }
    };
    reader.onerror = () => {
      this.toast.show('Import Failed', `Could not read "${file.name}".`, 'error');
    };
    reader.readAsText(file);
  }

  exportToFile(): void {
    const doc = this.activeDoc();
    const standalone = this.parser.buildStandaloneHtml(doc);
    const safeName = (doc.name || 'html-viewer')
      .toLowerCase()
      .replace(/[^a-z0-9-_]+/g, '-')
      .replace(/^-+|-+$/g, '');
    const fileName = `${safeName || 'document'}.html`;

    const blob = new Blob([standalone], { type: 'text/html;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = fileName;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);

    this.toast.show('Exported', `Downloaded "${fileName}".`, 'success');
  }

  expandAll(): void {
    this.codeEditor?.expandAll();
  }

  collapseAll(): void {
    this.codeEditor?.collapseAll();
  }

  setLayoutMode(mode: LayoutMode): void {
    this.layoutMode.set(mode);
  }

  setViewMode(mode: ViewMode): void {
    this.docService.setViewMode(mode);
  }

  toggleSidebar(): void {
    this.sidebarCollapsed.update((v) => !v);
  }

  toggleFullScreen(): void {
    this.layoutState.toggleManualFullScreen();
  }

  // ── Tag Manager ──────────────────────────────────────────────────────────

  confirmDeleteAllSelectedTag(): void {
    const info = this.selectedTagInfo();
    if (!info) {
      this.toast.show('No Tag Selected', 'Select a tag from the dropdown first.', 'warning');
      return;
    }

    this.confirmDialog.set({
      title: `Delete all <${info.tag}> tags`,
      message: `Remove all ${info.count} <${info.tag}> element(s) and their nested contents from "${this.activeDoc().name}"?`,
      confirmLabel: `Delete All (${info.count})`,
      variant: 'danger',
      onConfirm: () => {
        const result = this.parser.deleteAllTags(this.activeDoc().html, info.tag);
        this.docService.updateActiveCode('html', result.html);
        this.toast.show(
          'Tags Deleted',
          `Removed ${result.removedCount} <${info.tag}> element(s).`,
          'success',
        );
        this.confirmDialog.set(null);
      },
    });
  }

  confirmReplaceAllSelectedTag(): void {
    const info = this.selectedTagInfo();
    const target = this.replacementTag().trim().toLowerCase().replace(/^<\/?|>$/g, '');

    if (!info) {
      this.toast.show('No Tag Selected', 'Select a tag to replace first.', 'warning');
      return;
    }
    if (!target || !/^[a-zA-Z][a-zA-Z0-9:-]*$/.test(target)) {
      this.toast.show('Invalid Tag Name', 'Enter a valid HTML tag name (e.g. section, article, div).', 'warning');
      return;
    }
    if (target === info.tag) {
      this.toast.show('Same Tag', 'Replacement tag is the same as the selected tag.', 'info');
      return;
    }

    this.confirmDialog.set({
      title: `Replace <${info.tag}> with <${target}>`,
      message: `Replace all ${info.count} occurrence(s) of <${info.tag}> with <${target}> while preserving attributes and child content?`,
      confirmLabel: `Replace All (${info.count})`,
      variant: 'primary',
      onConfirm: () => {
        const result = this.parser.replaceAllTags(this.activeDoc().html, info.tag, target);
        this.docService.updateActiveCode('html', result.html);
        this.selectedTag.set(target);
        this.toast.show(
          'Tags Replaced',
          `Replaced ${result.replacedCount} <${info.tag}> tag(s) with <${target}>.`,
          'success',
        );
        this.confirmDialog.set(null);
      },
    });
  }

  closeConfirmDialog(): void {
    this.confirmDialog.set(null);
  }

  // ── AI Assistant ─────────────────────────────────────────────────────────

  async sendAiRequest(): Promise<void> {
    const prompt = this.aiPrompt().trim();
    if (!prompt || this.aiLoading()) {
      return;
    }

    this.aiError.set(null);
    this.aiPrompt.set('');

    const timestamp = new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
    this.aiMessages.update((msgs) => [
      ...msgs,
      {
        id: `ai-u-${Date.now()}`,
        role: 'user',
        text: prompt,
        timestamp,
      },
    ]);

    this.aiLoading.set(true);

    try {
      const history = this.aiMessages()
        .slice(-6)
        .map((m) => ({ role: m.role, content: m.text }));

      const proposal = await this.aiService.requestCodeModification(
        prompt,
        this.activeDoc(),
        history,
      );

      this.activeProposal.set(proposal);
      this.proposalPreviewTab.set('html');

      this.aiMessages.update((msgs) => [
        ...msgs,
        {
          id: `ai-a-${Date.now()}`,
          role: 'assistant',
          text: proposal.summary,
          timestamp: proposal.createdAt,
          proposal,
        },
      ]);
    } catch (err: unknown) {
      const errorMessage =
        err instanceof Error ? err.message : 'Unable to process AI request right now.';
      this.aiError.set(errorMessage);
      this.aiMessages.update((msgs) => [
        ...msgs,
        {
          id: `ai-err-${Date.now()}`,
          role: 'assistant',
          text: errorMessage,
          timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
          isError: true,
        },
      ]);
    } finally {
      this.aiLoading.set(false);
    }
  }

  applyAiProposal(proposal: AiCodeProposal): void {
    this.docService.updateActiveDocumentBundle({
      html: proposal.html,
      css: proposal.css,
      js: proposal.js,
    });

    this.updateProposalStatus(proposal.id, 'applied');
    this.activeProposal.set(null);
    this.toast.show('AI Changes Applied', 'Updated editor and refreshed Live Preview.', 'success');
  }

  rejectAiProposal(proposal: AiCodeProposal): void {
    this.updateProposalStatus(proposal.id, 'rejected');
    this.activeProposal.set(null);
    this.toast.show('Changes Discarded', 'Your original code was kept unchanged.', 'info');
  }

  openProposalReview(proposal: AiCodeProposal): void {
    this.activeProposal.set(proposal);
    this.proposalPreviewTab.set('html');
  }

  closeProposalReview(): void {
    this.activeProposal.set(null);
  }

  private updateProposalStatus(proposalId: string, status: 'applied' | 'rejected'): void {
    this.aiMessages.update((msgs) =>
      msgs.map((m) =>
        m.proposal && m.proposal.id === proposalId
          ? { ...m, proposal: { ...m.proposal, status } }
          : m,
      ),
    );
  }

  // ── Live Preview Refresh ─────────────────────────────────────────────────

  private schedulePreviewRefresh(html: string, css: string, js: string): void {
    const apply = () => {
      this.previewError.set(null);
      const docHtml = this.parser.buildPreviewSrcdoc(html, css, js);
      this.latestPreviewHtml = docHtml;
      if (this.previewFrameEl) {
        this.previewFrameEl.srcdoc = docHtml;
      }
    };

    if (!this.latestPreviewHtml) {
      apply();
      return;
    }

    if (this.previewDebounceTimer) {
      clearTimeout(this.previewDebounceTimer);
    }
    this.previewDebounceTimer = setTimeout(apply, 100);
  }
}
