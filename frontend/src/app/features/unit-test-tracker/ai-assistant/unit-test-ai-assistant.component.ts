import {
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  ViewChild,
  computed,
  inject,
  output,
  signal,
} from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { UnitTestService } from '../unit-test.service';
import {
  GeneratedTestCaseDraft,
  UnitTestAiService,
  UnitTestChatMessage,
} from './unit-test-ai.service';

type AssistantSubTab = 'chat' | 'generated';

@Component({
  selector: 'app-unit-test-ai-assistant',
  standalone: true,
  imports: [CommonModule, FormsModule],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="ut-ai-shell" [class.sidebar-collapsed]="!historySidebarOpen()">
      <!-- ── LEFT CHAT HISTORY SIDEBAR (Standup AI style) ──────────── -->
      <aside class="history-sidebar">
        <button type="button" class="new-chat-btn" (click)="startNewSession()">
          <span>＋</span>
          @if (historySidebarOpen()) {
            <span>New PRD Chat</span>
          }
        </button>

        @if (historySidebarOpen()) {
          <div class="history-search">
            <input
              type="text"
              [ngModel]="searchQuery()"
              (ngModelChange)="searchQuery.set($event)"
              placeholder="Search PRD sessions..."
            />
          </div>

          <div class="sessions-scroll">
            @for (session of filteredSessions(); track session.id) {
              <div
                class="session-item"
                [class.active]="session.id === aiSvc.activeSessionId()"
                (click)="aiSvc.selectSession(session.id)"
              >
                <div class="session-meta">
                  <span class="session-title">
                    @if (session.pinned) { 📌 } {{ session.title }}
                  </span>
                  <span class="session-sub">
                    {{ session.generatedDrafts.length }} test cases
                    @if (session.prdFileName) { · {{ session.prdFileName }} }
                  </span>
                </div>
                <div class="session-actions" (click)="$event.stopPropagation()">
                  <button
                    type="button"
                    (click)="aiSvc.togglePin(session.id)"
                    [title]="session.pinned ? 'Unpin' : 'Pin'"
                  >
                    📌
                  </button>
                  <button
                    type="button"
                    class="danger"
                    (click)="aiSvc.deleteSession(session.id)"
                    title="Delete session"
                  >
                    🗑️
                  </button>
                </div>
              </div>
            } @empty {
              <div class="empty-history">No PRD sessions yet.</div>
            }
          </div>

          <button type="button" class="clear-history-btn" (click)="clearAllHistory()">
            Clear All History
          </button>
        }

        <button
          type="button"
          class="collapse-btn"
          (click)="historySidebarOpen.set(!historySidebarOpen())"
          [title]="historySidebarOpen() ? 'Collapse sidebar' : 'Expand sidebar'"
        >
          {{ historySidebarOpen() ? '◀ Collapse' : '▶' }}
        </button>
      </aside>

      <!-- ── MAIN ASSISTANT WORKSPACE ──────────────────────────────── -->
      <div class="ai-main">
        <!-- Top Sub-Header & Tabs -->
        <div class="ai-header">
          <div class="ai-tabs">
            <button
              type="button"
              class="sub-tab"
              [class.active]="activeSubTab() === 'chat'"
              (click)="activeSubTab.set('chat')"
            >
              💬 AI Chat &amp; PRD Upload
            </button>
            <button
              type="button"
              class="sub-tab"
              [class.active]="activeSubTab() === 'generated'"
              (click)="activeSubTab.set('generated')"
            >
              📝 Generated Test Cases
              @if (activeSession().generatedDrafts.length > 0) {
                <span class="tab-badge">{{ activeSession().generatedDrafts.length }}</span>
              }
            </button>
          </div>

          <div class="ai-header-controls">
            <label class="auto-sync-toggle" title="Automatically add AI-generated test cases directly into the Test Cases tab">
              <input
                type="checkbox"
                [ngModel]="autoAddToTracker()"
                (ngModelChange)="autoAddToTracker.set($event)"
              />
              <span>Auto-add to Test Cases tab</span>
            </label>

            <button
              type="button"
              class="btn-go-testcases"
              (click)="openTestCasesTab.emit()"
            >
              View Test Cases Tab →
            </button>
          </div>
        </div>

        <!-- ── TAB 1: CHAT & PRD UPLOAD ───────────────────────────── -->
        @if (activeSubTab() === 'chat') {
          <div class="chat-panel">
            <!-- PRD Upload Dropzone Banner -->
            <div
              class="prd-dropzone"
              [class.drag-over]="isDragging()"
              [class.has-file]="!!activeSession().prdFileName"
              (dragover)="onDragOver($event)"
              (dragleave)="isDragging.set(false)"
              (drop)="onDrop($event)"
            >
              <input
                #prdInput
                type="file"
                accept=".pdf,.docx,.txt,.md,.xlsx,.xls,.csv,.json,.html"
                hidden
                (change)="onPrdFileSelected($event)"
              />

              <div class="dropzone-left">
                <span class="drop-icon">📄</span>
                <div>
                  @if (activeSession().prdFileName) {
                    <strong>PRD Loaded: {{ activeSession().prdFileName }}</strong>
                    <p>
                      {{ (activeSession().prdText?.length || 0) | number }} characters ready.
                      Upload another PRD or ask follow-up questions below.
                    </p>
                  } @else {
                    <strong>Upload PRD to Auto-Generate Test Cases</strong>
                    <p>
                      Drag &amp; drop or browse a PRD (.pdf, .docx, .txt, .md, .xlsx, .csv) — AI will create structured test cases directly in your Test Cases tab.
                    </p>
                  }
                </div>
              </div>

              <div class="dropzone-actions">
                <button
                  type="button"
                  class="btn-upload-prd"
                  [disabled]="aiSvc.isExtractingPrd() || aiSvc.isGenerating()"
                  (click)="prdInput.click()"
                >
                  @if (aiSvc.isExtractingPrd()) {
                    ⏳ Reading PRD...
                  } @else {
                    📤 {{ activeSession().prdFileName ? 'Replace PRD' : 'Upload PRD' }}
                  }
                </button>
              </div>
            </div>

            @if (statusBanner()) {
              <div class="status-banner" [class.error]="statusIsError()">
                <span>{{ statusBanner() }}</span>
                @if (!statusIsError() && lastAddedCount() > 0) {
                  <button type="button" class="banner-link" (click)="openTestCasesTab.emit()">
                    Open Test Cases Tab →
                  </button>
                }
              </div>
            }

            <!-- Messages Stream -->
            <div class="messages-container" #messagesBox>
              @if (activeSession().messages.length === 0) {
                <div class="welcome-card">
                  <div class="welcome-icon">🤖</div>
                  <h3>Unit Test Tracker AI Assistant</h3>
                  <p>
                    Upload your PRD above or paste product requirements below. I will analyze user flows, validations, and edge cases, then create ready-to-execute test cases directly in your <strong>Test Cases</strong> tab.
                  </p>
                  <div class="quick-prompts">
                    <button
                      type="button"
                      (click)="sendPrompt('Generate comprehensive functional, negative, and edge-case test cases from the uploaded PRD.')"
                      [disabled]="!activeSession().prdText || aiSvc.isGenerating()"
                    >
                      ✨ Generate Full Test Suite from PRD
                    </button>
                    <button
                      type="button"
                      (click)="sendPrompt('Generate negative, boundary, and error-handling test cases from the PRD.')"
                      [disabled]="!activeSession().prdText || aiSvc.isGenerating()"
                    >
                      🛡️ Edge &amp; Negative Cases
                    </button>
                    <button
                      type="button"
                      (click)="sendPrompt('Generate security, role-permission, and input validation test cases from the PRD.')"
                      [disabled]="!activeSession().prdText || aiSvc.isGenerating()"
                    >
                      🔒 Security &amp; Validation Cases
                    </button>
                  </div>
                </div>
              }

              @for (msg of activeSession().messages; track msg.id) {
                <div class="chat-msg" [class.user]="msg.role === 'user'" [class.assistant]="msg.role === 'assistant'">
                  <div class="msg-avatar">{{ msg.role === 'user' ? '👤' : '🤖' }}</div>
                  <div class="msg-body">
                    @if (msg.attachedFileName) {
                      <div class="file-chip">📄 {{ msg.attachedFileName }}</div>
                    }
                    <div class="msg-content">{{ msg.content }}</div>
                    <div class="msg-footer">
                      <span>{{ msg.timestamp | date: 'shortTime' }}</span>
                      @if (msg.generatedCount) {
                        <span class="badge-gen">✨ {{ msg.generatedCount }} test cases generated</span>
                      }
                      @if (msg.addedCount) {
                        <span class="badge-added">✅ {{ msg.addedCount }} added to Test Cases tab</span>
                      }
                      @if (msg.totalTokens) {
                        <span class="badge-tokens">{{ msg.totalTokens | number }} tokens</span>
                      }
                    </div>
                  </div>
                </div>
              }

              @if (aiSvc.isGenerating()) {
                <div class="chat-msg assistant">
                  <div class="msg-avatar">🤖</div>
                  <div class="msg-body loading-body">
                    <span class="spinner"></span>
                    <span>Analyzing PRD and generating structured test cases...</span>
                  </div>
                </div>
              }
            </div>

            <!-- Chat Input Bar -->
            <div class="chat-input-bar">
              <textarea
                rows="2"
                [ngModel]="userInput()"
                (ngModelChange)="userInput.set($event)"
                (keydown)="onInputKeydown($event)"
                placeholder="Paste PRD text or ask AI to generate / refine test cases (Enter to send)..."
                [disabled]="aiSvc.isGenerating() || aiSvc.isExtractingPrd()"
              ></textarea>
              <button
                type="button"
                class="btn-send"
                [disabled]="aiSvc.isGenerating() || (!userInput().trim() && !activeSession().prdText)"
                (click)="sendPrompt()"
              >
                {{ aiSvc.isGenerating() ? 'Generating...' : 'Generate ✨' }}
              </button>
            </div>
          </div>
        }

        <!-- ── TAB 2: GENERATED TEST CASES REVIEW TABLE ───────────── -->
        @if (activeSubTab() === 'generated') {
          <div class="generated-panel">
            <div class="generated-toolbar">
              <div class="toolbar-info">
                <strong>{{ activeSession().generatedDrafts.length }} Generated Test Cases</strong>
                <span>
                  ({{ inTrackerCount() }} in Test Cases tab · {{ missingCount() }} not in tracker)
                </span>
              </div>
              <div class="toolbar-actions">
                @if (missingCount() > 0) {
                  <button
                    type="button"
                    class="btn-restore-all"
                    (click)="restoreAllMissingToTracker()"
                    title="Restore all generated test cases that are missing from the Test Cases tab"
                  >
                    ♻️ Restore All Missing ({{ missingCount() }})
                  </button>
                }
                <button
                  type="button"
                  class="btn-add-selected"
                  [disabled]="pendingSelectedCount() === 0"
                  (click)="addSelectedDraftsToTracker()"
                >
                  ➕ Add Selected ({{ pendingSelectedCount() }})
                </button>
                <button
                  type="button"
                  class="btn-go-testcases"
                  (click)="openTestCasesTab.emit()"
                >
                  Go to Test Cases Tab →
                </button>
              </div>
            </div>

            @if (statusBanner()) {
              <div class="status-banner" [class.error]="statusIsError()">
                <span>{{ statusBanner() }}</span>
                @if (!statusIsError() && lastAddedCount() > 0) {
                  <button type="button" class="banner-link" (click)="openTestCasesTab.emit()">
                    Open Test Cases Tab →
                  </button>
                }
              </div>
            }

            @if (activeSession().generatedDrafts.length === 0) {
              <div class="empty-generated">
                No test cases generated in this session yet. Upload a PRD in the Chat tab to get started.
              </div>
            } @else {
              <div class="drafts-table-wrap">
                <table class="drafts-table">
                  <thead>
                    <tr>
                      <th style="width: 36px;">
                        <input
                          type="checkbox"
                          [checked]="allPendingSelected()"
                          (change)="toggleSelectAll($event)"
                        />
                      </th>
                      <th style="width: 120px;">Status</th>
                      <th style="width: 130px;">Module</th>
                      <th>Title</th>
                      <th>Steps</th>
                      <th>Expected Result</th>
                      <th style="width: 90px;">Priority</th>
                      <th style="width: 95px;">Action</th>
                    </tr>
                  </thead>
                  <tbody>
                    @for (draft of activeSession().generatedDrafts; track draft.draftId) {
                      <tr [class.synced-row]="isDraftInTracker(draft)">
                        <td>
                          <input
                            type="checkbox"
                            [checked]="draft.selected"
                            [disabled]="isDraftInTracker(draft)"
                            (change)="toggleDraftSelection(draft.draftId)"
                          />
                        </td>
                        <td>
                          @if (isDraftInTracker(draft)) {
                            <span class="status-pill synced">✅ {{ getTrackerIdForDraft(draft) }}</span>
                          } @else if (draft.addedToTracker) {
                            <span class="status-pill missing">Not in Tab</span>
                          } @else {
                            <span class="status-pill pending">Pending</span>
                          }
                        </td>
                        <td><strong>{{ draft.module }}</strong></td>
                        <td>{{ draft.title }}</td>
                        <td class="pre-cell">{{ draft.steps }}</td>
                        <td>{{ draft.expectedResult }}</td>
                        <td>
                          <span class="priority-pill" [ngClass]="draft.priority.toLowerCase()">
                            {{ draft.priority }}
                          </span>
                        </td>
                        <td class="row-actions-cell">
                          @if (!isDraftInTracker(draft)) {
                            <button
                              type="button"
                              class="icon-restore"
                              (click)="restoreSingleDraft(draft)"
                              title="Add / Restore to Test Cases tab"
                            >
                              ♻️
                            </button>
                          }
                          <button
                            type="button"
                            class="icon-del"
                            (click)="removeDraft(draft.draftId)"
                            title="Remove draft"
                          >
                            🗑️
                          </button>
                        </td>
                      </tr>
                    }
                  </tbody>
                </table>
              </div>
            }
          </div>
        }
      </div>
    </div>
  `,
  styleUrl: './unit-test-ai-assistant.component.scss',
})
export class UnitTestAiAssistantComponent {
  readonly aiSvc = inject(UnitTestAiService);
  private readonly unitTestService = inject(UnitTestService);

  readonly openTestCasesTab = output<void>();

  @ViewChild('messagesBox') messagesBox?: ElementRef<HTMLDivElement>;

  readonly historySidebarOpen = signal<boolean>(true);
  readonly activeSubTab = signal<AssistantSubTab>('chat');
  readonly searchQuery = signal<string>('');
  readonly userInput = signal<string>('');
  readonly autoAddToTracker = signal<boolean>(true);
  readonly isDragging = signal<boolean>(false);
  readonly statusBanner = signal<string>('');
  readonly statusIsError = signal<boolean>(false);
  readonly lastAddedCount = signal<number>(0);

  readonly activeSession = computed(() => {
    const id = this.aiSvc.activeSessionId();
    const all = this.aiSvc.sessions();
    return all.find((s) => s.id === id) ?? all[0];
  });

  readonly filteredSessions = computed(() => {
    const q = this.searchQuery().trim().toLowerCase();
    const all = this.aiSvc.sessions();
    const sorted = [...all].sort((a, b) => Number(b.pinned) - Number(a.pinned));
    if (!q) return sorted;
    return sorted.filter(
      (s) =>
        s.title.toLowerCase().includes(q) ||
        (s.prdFileName || '').toLowerCase().includes(q),
    );
  });

  readonly trackerLookup = computed(() => {
    const live = this.unitTestService.testCasesSignal();
    const byId = new Map<string, string>();
    const byTitle = new Map<string, string>();
    for (const tc of live) {
      byId.set(tc.id, tc.id);
      byTitle.set(tc.title.trim().toLowerCase(), tc.id);
    }
    return { byId, byTitle };
  });

  readonly inTrackerCount = computed(
    () => this.activeSession().generatedDrafts.filter((d) => this.isDraftInTracker(d)).length,
  );

  readonly missingCount = computed(
    () => this.activeSession().generatedDrafts.filter((d) => !this.isDraftInTracker(d)).length,
  );

  readonly pendingSelectedCount = computed(
    () =>
      this.activeSession().generatedDrafts.filter((d) => d.selected && !this.isDraftInTracker(d))
        .length,
  );

  readonly allPendingSelected = computed(() => {
    const missing = this.activeSession().generatedDrafts.filter((d) => !this.isDraftInTracker(d));
    return missing.length > 0 && missing.every((d) => d.selected);
  });

  isDraftInTracker(draft: GeneratedTestCaseDraft): boolean {
    const { byId, byTitle } = this.trackerLookup();
    if (draft.assignedTestCaseId && byId.has(draft.assignedTestCaseId)) {
      return true;
    }
    return byTitle.has(draft.title.trim().toLowerCase());
  }

  getTrackerIdForDraft(draft: GeneratedTestCaseDraft): string {
    const { byId, byTitle } = this.trackerLookup();
    if (draft.assignedTestCaseId && byId.has(draft.assignedTestCaseId)) {
      return draft.assignedTestCaseId;
    }
    return byTitle.get(draft.title.trim().toLowerCase()) || draft.assignedTestCaseId || 'Added';
  }

  startNewSession(): void {
    this.statusBanner.set('');
    this.lastAddedCount.set(0);
    this.aiSvc.createSession();
  }

  clearAllHistory(): void {
    if (confirm('Clear all Unit Test AI chat sessions? (Existing test cases in the Test Cases tab will be kept.)')) {
      this.aiSvc.clearAllSessions();
      this.statusBanner.set('');
    }
  }

  onDragOver(event: DragEvent): void {
    event.preventDefault();
    this.isDragging.set(true);
  }

  onDrop(event: DragEvent): void {
    event.preventDefault();
    this.isDragging.set(false);
    const file = event.dataTransfer?.files?.[0];
    if (file) {
      void this.handlePrdUpload(file);
    }
  }

  onPrdFileSelected(event: Event): void {
    const input = event.target as HTMLInputElement;
    const file = input.files?.[0];
    if (file) {
      void this.handlePrdUpload(file);
    }
    input.value = '';
  }

  private async handlePrdUpload(file: File): Promise<void> {
    this.statusBanner.set('');
    this.statusIsError.set(false);
    this.lastAddedCount.set(0);

    try {
      const extracted = await this.aiSvc.extractPrdText(file);
      this.aiSvc.updateActiveSession((s) => ({
        ...s,
        title:
          s.title === 'New PRD Session'
            ? file.name.replace(/\.[^/.]+$/, '')
            : s.title,
        prdFileName: extracted.fileName,
        prdText: extracted.text,
      }));

      // Automatically generate test cases right after PRD upload
      await this.sendPrompt(
        `Analyze the uploaded PRD "${extracted.fileName}" and generate comprehensive QA test cases (functional, positive, negative, validation, and edge cases).`,
        extracted.fileName,
      );
    } catch (err: any) {
      this.statusIsError.set(true);
      this.statusBanner.set(err?.message || 'Failed to read PRD file.');
    }
  }

  async sendPrompt(overridePrompt?: string, attachedFileName?: string): Promise<void> {
    const session = this.activeSession();
    const prompt = (overridePrompt ?? this.userInput()).trim();
    if (!prompt && !session.prdText) return;
    if (this.aiSvc.isGenerating()) return;

    const effectivePrompt =
      prompt || 'Generate comprehensive QA test cases from the uploaded PRD.';

    this.userInput.set('');
    this.statusBanner.set('');
    this.statusIsError.set(false);
    this.lastAddedCount.set(0);

    const userMsg: UnitTestChatMessage = {
      id: `u_${Date.now().toString(36)}`,
      role: 'user',
      content: effectivePrompt,
      timestamp: new Date().toISOString(),
      attachedFileName,
    };

    this.aiSvc.updateActiveSession((s) => ({
      ...s,
      title:
        s.title === 'New PRD Session'
          ? effectivePrompt.slice(0, 32)
          : s.title,
      messages: [...s.messages, userMsg],
    }));
    this.scrollToBottom();

    try {
      const result = await this.aiSvc.generateTestCases({
        message: effectivePrompt,
        prdText: this.activeSession().prdText,
        fileName: this.activeSession().prdFileName,
        history: this.activeSession().messages.slice(0, -1),
        existingTitles: this.unitTestService.getExistingTestCaseTitles(),
      });

      let drafts = result.drafts;
      let addedCount = 0;

      // Auto-sync generated test cases directly into Unit Test Tracker's Test Cases tab
      if (this.autoAddToTracker() && drafts.length > 0) {
        const created = this.unitTestService.addTestCasesBulk(
          drafts.map((d) => ({
            module: d.module,
            title: d.title,
            steps: d.steps,
            expectedResult: d.expectedResult,
            priority: d.priority,
          })),
        );
        addedCount = created.length;
        drafts = drafts.map((d, i) => ({
          ...d,
          addedToTracker: true,
          assignedTestCaseId: created[i]?.id,
        }));
      }

      const aiMsg: UnitTestChatMessage = {
        id: `a_${Date.now().toString(36)}`,
        role: 'assistant',
        content: result.summary,
        timestamp: new Date().toISOString(),
        generatedCount: drafts.length,
        addedCount,
        totalTokens: result.totalTokens,
      };

      this.aiSvc.updateActiveSession((s) => ({
        ...s,
        messages: [...s.messages, aiMsg],
        generatedDrafts: [...drafts, ...s.generatedDrafts],
      }));

      if (addedCount > 0) {
        this.lastAddedCount.set(addedCount);
        this.statusIsError.set(false);
        this.statusBanner.set(
          `✅ ${addedCount} AI-generated test cases were added to the Test Cases tab!`,
        );
      } else if (drafts.length > 0) {
        this.statusBanner.set(
          `✨ Generated ${drafts.length} test cases. Review them in the "Generated Test Cases" tab to add them.`,
        );
      }
    } catch (err: any) {
      const msg = err?.message || 'Failed to generate test cases.';
      this.statusIsError.set(true);
      this.statusBanner.set(msg);

      this.aiSvc.updateActiveSession((s) => ({
        ...s,
        messages: [
          ...s.messages,
          {
            id: `err_${Date.now().toString(36)}`,
            role: 'assistant',
            content: `⚠️ ${msg}`,
            timestamp: new Date().toISOString(),
          },
        ],
      }));
    } finally {
      this.scrollToBottom();
    }
  }

  toggleDraftSelection(draftId: string): void {
    this.aiSvc.updateActiveSession((s) => ({
      ...s,
      generatedDrafts: s.generatedDrafts.map((d) =>
        d.draftId === draftId ? { ...d, selected: !d.selected } : d,
      ),
    }));
  }

  toggleSelectAll(event: Event): void {
    const checked = (event.target as HTMLInputElement).checked;
    this.aiSvc.updateActiveSession((s) => ({
      ...s,
      generatedDrafts: s.generatedDrafts.map((d) =>
        this.isDraftInTracker(d) ? d : { ...d, selected: checked },
      ),
    }));
  }

  removeDraft(draftId: string): void {
    this.aiSvc.updateActiveSession((s) => ({
      ...s,
      generatedDrafts: s.generatedDrafts.filter((d) => d.draftId !== draftId),
    }));
  }

  restoreAllMissingToTracker(): void {
    const missing = this.activeSession().generatedDrafts.filter((d) => !this.isDraftInTracker(d));
    this.pushDraftsToTracker(missing, 'Restored');
  }

  restoreSingleDraft(draft: GeneratedTestCaseDraft): void {
    if (this.isDraftInTracker(draft)) return;
    this.pushDraftsToTracker([draft], 'Restored');
  }

  addSelectedDraftsToTracker(): void {
    const toAdd = this.activeSession().generatedDrafts.filter(
      (d) => d.selected && !this.isDraftInTracker(d),
    );
    this.pushDraftsToTracker(toAdd, 'Added');
  }

  private pushDraftsToTracker(drafts: GeneratedTestCaseDraft[], verb: 'Added' | 'Restored'): void {
    if (drafts.length === 0) return;

    const created = this.unitTestService.addTestCasesBulk(
      drafts.map((d) => ({
        module: d.module,
        title: d.title,
        steps: d.steps,
        expectedResult: d.expectedResult,
        priority: d.priority,
      })),
    );

    const idMap = new Map<string, string>();
    drafts.forEach((d, idx) => {
      if (created[idx]) {
        idMap.set(d.draftId, created[idx].id);
      }
    });

    this.aiSvc.updateActiveSession((s) => ({
      ...s,
      generatedDrafts: s.generatedDrafts.map((d) =>
        idMap.has(d.draftId)
          ? { ...d, selected: true, addedToTracker: true, assignedTestCaseId: idMap.get(d.draftId) }
          : d,
      ),
    }));

    this.lastAddedCount.set(created.length);
    this.statusIsError.set(false);
    this.statusBanner.set(
      `✅ ${verb} ${created.length} test case${created.length === 1 ? '' : 's'} to the Test Cases tab!`,
    );
  }

  onInputKeydown(event: KeyboardEvent): void {
    if (event.key === 'Enter' && !event.shiftKey) {
      event.preventDefault();
      void this.sendPrompt();
    }
  }

  private scrollToBottom(): void {
    setTimeout(() => {
      const el = this.messagesBox?.nativeElement;
      if (el) el.scrollTop = el.scrollHeight;
    }, 30);
  }
}
