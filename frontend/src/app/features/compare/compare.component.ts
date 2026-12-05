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
import { SupabaseService } from '../../core/services/supabase.service';
import { ToastService } from '../../core/services/toast.service';
import { CompareService } from './compare.service';
import { CompareCodeEditorComponent } from './components/compare-code-editor.component';
import {
  CompareAiMessage,
  CompareAiProposal,
  CompareConfirmDialog,
  CompareDocument,
  CompareMode,
  CompareOptions,
  FullscreenEditorTarget,
  InlineDiffResult,
} from './models/compare.models';
import { CompareAiService } from './services/compare-ai.service';
import { CompareDocumentService } from './services/compare-document.service';

@Component({
  selector: 'app-compare',
  standalone: true,
  imports: [FormsModule, CompareCodeEditorComponent],
  templateUrl: './compare.component.html',
  styleUrls: ['./compare.component.scss'],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: {
    '[class.is-fullscreen]': 'isFullScreen()',
  },
})
export class CompareComponent implements OnDestroy {
  readonly docService = inject(CompareDocumentService);
  readonly supabaseService = inject(SupabaseService);
  private readonly compareService = inject(CompareService);
  private readonly aiService = inject(CompareAiService);
  private readonly layoutState = inject(LayoutStateService);
  private readonly toast = inject(ToastService);

  @ViewChild('leftEditor') leftEditor?: CompareCodeEditorComponent;
  @ViewChild('rightEditor') rightEditor?: CompareCodeEditorComponent;
  @ViewChild('splitContainer') splitContainer?: ElementRef<HTMLDivElement>;
  @ViewChild('importFileInput') importFileInput?: ElementRef<HTMLInputElement>;

  // Layout & UI state
  readonly sidebarCollapsed = signal<boolean>(false);
  readonly isFullScreen = this.layoutState.manualFullScreen;
  readonly fullscreenEditor = signal<FullscreenEditorTarget>('none');
  readonly splitRatio = signal<number>(50);
  readonly isResizingSplit = signal<boolean>(false);
  readonly showHistory = signal<boolean>(false);

  // Sidebar accordion states
  readonly myContentsExpanded = signal<boolean>(true);
  readonly controlsExpanded = signal<boolean>(true);
  readonly optionsExpanded = signal<boolean>(true);
  readonly legendExpanded = signal<boolean>(true);
  readonly aiExpanded = signal<boolean>(true);

  // Document menu & inline rename
  readonly openMenuDocId = signal<string | null>(null);
  readonly renamingDocId = signal<string | null>(null);
  readonly renameDraft = signal<string>('');

  // Compare options
  readonly options = signal<CompareOptions>({
    highlightDifferences: true,
    ignoreWhitespace: false,
    ignoreCase: false,
    compareJsonStructures: true,
    syncScroll: true,
  });

  // Active diff navigation
  readonly currentDiffIndex = signal<number>(-1);

  // Import / Export / Confirm modals
  readonly importTarget = signal<'content1' | 'content2'>('content1');
  readonly showImportModal = signal<boolean>(false);
  readonly showExportModal = signal<boolean>(false);
  readonly confirmDialog = signal<CompareConfirmDialog | null>(null);

  // AI Assistant state
  readonly aiPrompt = signal<string>('');
  readonly aiLoading = signal<boolean>(false);
  readonly aiMessages = signal<CompareAiMessage[]>([]);
  readonly activeProposal = signal<CompareAiProposal | null>(null);

  // Derived signals
  readonly activeDoc = this.docService.activeDocument;
  readonly filteredDocs = this.docService.filteredDocuments;
  readonly mode = computed<CompareMode>(() => this.activeDoc().mode);

  readonly diffResult = computed<InlineDiffResult>(() => {
    const doc = this.activeDoc();
    return this.compareService.computeInlineDiff(
      doc.content1,
      doc.content2,
      doc.mode,
      this.options(),
    );
  });

  readonly activeAnchor = computed(() => {
    const idx = this.currentDiffIndex();
    const anchors = this.diffResult().diffAnchors;
    if (idx < 0 || idx >= anchors.length) return null;
    return anchors[idx];
  });

  constructor() {
    effect(() => {
      const anchors = this.diffResult().diffAnchors;
      if (anchors.length === 0) {
        if (this.currentDiffIndex() !== -1) {
          this.currentDiffIndex.set(-1);
        }
      } else if (this.currentDiffIndex() >= anchors.length) {
        this.currentDiffIndex.set(0);
      }
    });
  }

  ngOnDestroy(): void {
    this.layoutState.resetManualFullScreen();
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

    const pct = ((event.clientX - rect.left) / rect.width) * 100;
    this.splitRatio.set(Math.round(Math.max(20, Math.min(80, pct)) * 10) / 10);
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
    this.splitRatio.set(50);
  }

  // ── Document Management ──────────────────────────────────────────────────

  addContent(): void {
    const created = this.docService.createDocument(this.mode());
    this.currentDiffIndex.set(-1);
    this.toast.show('Content Created', `Created "${created.name}".`, 'success');
  }

  selectDocument(doc: CompareDocument): void {
    if (this.renamingDocId() === doc.id) return;
    this.docService.selectDocument(doc.id);
    this.openMenuDocId.set(null);
    this.currentDiffIndex.set(-1);
    this.activeProposal.set(null);
  }

  toggleDocMenu(docId: string, event: MouseEvent): void {
    event.stopPropagation();
    this.openMenuDocId.update((curr) => (curr === docId ? null : docId));
  }

  startRename(doc: CompareDocument, event: MouseEvent): void {
    event.stopPropagation();
    this.openMenuDocId.set(null);
    this.renamingDocId.set(doc.id);
    this.renameDraft.set(doc.name);
  }

  commitRename(docId: string): void {
    const trimmed = this.renameDraft().trim();
    if (trimmed) {
      this.docService.renameDocument(docId, trimmed);
      this.toast.show('Renamed', `Renamed to "${trimmed}".`, 'info');
    }
    this.renamingDocId.set(null);
  }

  cancelRename(): void {
    this.renamingDocId.set(null);
  }

  confirmDeleteDocument(doc: CompareDocument, event: MouseEvent): void {
    event.stopPropagation();
    this.openMenuDocId.set(null);
    this.confirmDialog.set({
      title: 'Delete Saved Comparison',
      message: `Delete "${doc.name}"? This action cannot be undone.`,
      confirmLabel: 'Delete',
      variant: 'danger',
      onConfirm: () => {
        this.docService.deleteDocument(doc.id);
        this.toast.show('Deleted', `Removed "${doc.name}".`, 'info');
        this.confirmDialog.set(null);
      },
    });
  }

  // ── Mode & Content Editing ───────────────────────────────────────────────

  setMode(nextMode: CompareMode): void {
    if (this.mode() === nextMode) return;
    this.docService.updateActiveDocument({ mode: nextMode });
    this.currentDiffIndex.set(-1);
  }

  onContentChange(side: 'content1' | 'content2', value: string): void {
    this.docService.updateActiveDocument({ [side]: value });
  }

  beautifySide(side: 'content1' | 'content2'): void {
    const raw = side === 'content1' ? this.activeDoc().content1 : this.activeDoc().content2;
    const res = this.compareService.beautifyJSON(raw);
    if (res.error) {
      this.toast.show('Beautify Failed', res.error, 'error');
      return;
    }
    this.docService.updateActiveDocument({ [side]: res.formatted ?? raw });
    this.toast.show(
      'JSON Formatted',
      `Formatted ${side === 'content1' ? 'Content 1' : 'Content 2'}.`,
      'success',
    );
  }

  copySide(side: 'content1' | 'content2'): void {
    const text = side === 'content1' ? this.activeDoc().content1 : this.activeDoc().content2;
    if (!text) return;
    navigator.clipboard
      .writeText(text)
      .then(() =>
        this.toast.show(
          'Copied',
          `Copied ${side === 'content1' ? 'Content 1' : 'Content 2'} to clipboard.`,
          'success',
        ),
      )
      .catch(() => this.toast.show('Copy Failed', 'Could not access clipboard.', 'error'));
  }

  clearSide(side: 'content1' | 'content2'): void {
    this.docService.updateActiveDocument({ [side]: '' });
    this.toast.show(
      'Cleared',
      `Cleared ${side === 'content1' ? 'Content 1' : 'Content 2'}.`,
      'info',
    );
  }

  // ── Controls & Diff Navigation ───────────────────────────────────────────

  runCompare(): void {
    if (!this.options().highlightDifferences) {
      this.updateOption('highlightDifferences', true);
    }

    const res = this.diffResult();
    if (res.totalDiffs === 0) {
      this.toast.show('Exact Match', 'Content 1 and Content 2 match 100%.', 'success');
      return;
    }

    this.currentDiffIndex.set(0);
    this.scrollToActiveDiff();
    this.toast.show(
      'Comparison Complete',
      `Found ${res.totalDiffs} difference(s) (${res.matchPercentage}% match).`,
      'info',
    );
  }

  navigateDiff(delta: 1 | -1): void {
    const anchors = this.diffResult().diffAnchors;
    if (anchors.length === 0) return;

    const current = this.currentDiffIndex();
    const next =
      current === -1
        ? delta > 0
          ? 0
          : anchors.length - 1
        : (current + delta + anchors.length) % anchors.length;

    this.currentDiffIndex.set(next);
    this.scrollToActiveDiff();
  }

  private scrollToActiveDiff(): void {
    const anchor = this.activeAnchor();
    if (!anchor) return;
    this.leftEditor?.scrollToLine(anchor.leftLine);
    this.rightEditor?.scrollToLine(anchor.rightLine);
  }

  expandAll(): void {
    this.leftEditor?.expandAll();
    this.rightEditor?.expandAll();
  }

  collapseAll(): void {
    this.leftEditor?.collapseAll();
    this.rightEditor?.collapseAll();
  }

  toggleSidebar(): void {
    this.sidebarCollapsed.update((v) => !v);
  }

  toggleFullScreen(): void {
    this.layoutState.toggleManualFullScreen();
  }

  toggleEditorFullscreen(target: 'left' | 'right'): void {
    this.fullscreenEditor.update((curr) => (curr === target ? 'none' : target));
  }

  toggleHistory(): void {
    this.showHistory.update((v) => !v);
  }

  updateOption<K extends keyof CompareOptions>(key: K, value: CompareOptions[K]): void {
    this.options.update((prev) => ({ ...prev, [key]: value }));
  }

  onLeftScroll(scrollTop: number): void {
    if (this.options().syncScroll) {
      this.rightEditor?.setScrollTop(scrollTop);
    }
  }

  onRightScroll(scrollTop: number): void {
    if (this.options().syncScroll) {
      this.leftEditor?.setScrollTop(scrollTop);
    }
  }

  // ── Import & Export ──────────────────────────────────────────────────────

  openImportModal(): void {
    this.showImportModal.set(true);
  }

  triggerImportFor(side: 'content1' | 'content2'): void {
    this.importTarget.set(side);
    this.showImportModal.set(false);
    this.importFileInput?.nativeElement.click();
  }

  onImportFileSelected(event: Event): void {
    const input = event.target as HTMLInputElement;
    const file = input.files?.[0];
    input.value = '';
    if (!file) return;

    if (file.size > 5 * 1024 * 1024) {
      this.toast.show('File Too Large', 'Please choose a file smaller than 5 MB.', 'error');
      return;
    }

    const ext = file.name.split('.').pop()?.toLowerCase() ?? '';
    if (!['json', 'txt', 'md', 'csv', 'log', 'xml', 'yaml', 'yml'].includes(ext)) {
      this.toast.show(
        'Unsupported File',
        'Please import a JSON or text file (.json, .txt, .md, .log).',
        'error',
      );
      return;
    }

    const targetSide = this.importTarget();
    const reader = new FileReader();
    reader.onload = () => {
      const content = typeof reader.result === 'string' ? reader.result : '';
      if (this.mode() === 'json' || ext === 'json') {
        const err = this.compareService.validateJson(content);
        if (err) {
          this.toast.show('Invalid JSON File', err, 'error');
          return;
        }
        const formatted = JSON.stringify(JSON.parse(content), null, 2);
        this.docService.updateActiveDocument({ [targetSide]: formatted });
      } else {
        this.docService.updateActiveDocument({ [targetSide]: content });
      }

      this.toast.show(
        'File Imported',
        `Loaded "${file.name}" into ${targetSide === 'content1' ? 'Content 1' : 'Content 2'}.`,
        'success',
      );
    };
    reader.onerror = () => {
      this.toast.show('Import Failed', `Unable to read "${file.name}".`, 'error');
    };
    reader.readAsText(file);
  }

  openExportModal(): void {
    this.showExportModal.set(true);
  }

  exportSide(target: 'content1' | 'content2' | 'both'): void {
    this.showExportModal.set(false);
    const doc = this.activeDoc();
    const isJson = doc.mode === 'json';
    const ext = isJson ? 'json' : 'txt';
    const mime = isJson ? 'application/json;charset=utf-8' : 'text/plain;charset=utf-8';
    const base = (doc.name || 'compare')
      .toLowerCase()
      .replace(/[^a-z0-9-_]+/g, '-')
      .replace(/^-+|-+$/g, '');

    if (target === 'content1' || target === 'both') {
      this.downloadTextFile(doc.content1, `${base}-content1.${ext}`, mime);
    }
    if (target === 'content2' || target === 'both') {
      this.downloadTextFile(doc.content2, `${base}-content2.${ext}`, mime);
    }

    const label =
      target === 'both'
        ? 'both Content 1 and Content 2'
        : target === 'content1'
          ? 'Content 1'
          : 'Content 2';
    this.toast.show('Exported', `Downloaded ${label} as .${ext}.`, 'success');
  }

  private downloadTextFile(text: string, filename: string, mime: string): void {
    const blob = new Blob([text], { type: mime });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  }

  closeConfirmDialog(): void {
    this.confirmDialog.set(null);
  }

  // ── AI Assistant ─────────────────────────────────────────────────────────

  async sendAiRequest(): Promise<void> {
    const prompt = this.aiPrompt().trim();
    if (!prompt || this.aiLoading()) return;

    this.aiPrompt.set('');
    const now = new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });

    this.aiMessages.update((list) => [
      ...list,
      {
        id: `cmp-u-${Date.now()}`,
        role: 'user',
        text: prompt,
        timestamp: now,
      },
    ]);

    this.aiLoading.set(true);

    try {
      const history = this.aiMessages()
        .slice(-6)
        .map((m) => ({ role: m.role, content: m.text }));

      const { reply, proposal } = await this.aiService.askAssistant(
        prompt,
        this.activeDoc(),
        history,
      );

      this.aiMessages.update((list) => [
        ...list,
        {
          id: `cmp-a-${Date.now()}`,
          role: 'assistant',
          text: reply,
          timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
          proposal,
        },
      ]);

      if (proposal) {
        this.activeProposal.set(proposal);
      }
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Unable to reach AI assistant.';
      this.aiMessages.update((list) => [
        ...list,
        {
          id: `cmp-err-${Date.now()}`,
          role: 'assistant',
          text: msg,
          timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
          isError: true,
        },
      ]);
    } finally {
      this.aiLoading.set(false);
    }
  }

  applyAiProposal(proposal: CompareAiProposal): void {
    this.docService.updateActiveDocument({
      content1: proposal.content1 !== undefined ? proposal.content1 : this.activeDoc().content1,
      content2: proposal.content2 !== undefined ? proposal.content2 : this.activeDoc().content2,
    });
    this.updateProposalStatus(proposal.id, 'applied');
    this.activeProposal.set(null);
    this.toast.show('AI Changes Applied', 'Updated editor contents.', 'success');
  }

  rejectAiProposal(proposal: CompareAiProposal): void {
    this.updateProposalStatus(proposal.id, 'rejected');
    this.activeProposal.set(null);
    this.toast.show('Changes Rejected', 'Kept your original contents unchanged.', 'info');
  }

  openProposalReview(proposal: CompareAiProposal): void {
    this.activeProposal.set(proposal);
  }

  closeProposalReview(): void {
    this.activeProposal.set(null);
  }

  private updateProposalStatus(id: string, status: 'applied' | 'rejected'): void {
    this.aiMessages.update((list) =>
      list.map((m) =>
        m.proposal && m.proposal.id === id ? { ...m, proposal: { ...m.proposal, status } } : m,
      ),
    );
  }
}
