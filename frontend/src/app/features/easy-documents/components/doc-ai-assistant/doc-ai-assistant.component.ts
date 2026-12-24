import { Component, ElementRef, ViewChild, computed, inject, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { EasyDocumentsService, DocSection } from '../../easy-documents.service';
import {
  AiAssistantService,
  AiModel,
  ChatMessage,
} from '../../../standup-note/ai-assistant/ai-assistant.service';
import { ThemeService } from '../../../../core/services/theme.service';

export type EasyDocApplyMode = 'new_page' | 'append_current' | 'replace_current';

export interface ProposedEasyDocContent {
  pageName: string;
  mode: EasyDocApplyMode;
  sections: DocSection[];
  status: 'pending' | 'applied' | 'rejected';
  appliedSummary?: string;
}

export interface EasyDocAiMessage {
  id: string;
  role: 'user' | 'assistant';
  text: string;
  timestamp: string;
  tokens?: number;
  proposal?: ProposedEasyDocContent;
}

interface AiEasyDocJsonResponse {
  reply?: string;
  pageName?: string;
  mode?: EasyDocApplyMode;
  sections?: Array<{
    uniqueId?: string;
    category?: string;
    subcategory?: string;
    content?: string;
    note?: string;
    code?: string;
    mermaid?: string;
    carouselImage?: string;
    iframe?: string;
  }>;
}

@Component({
  selector: 'app-doc-ai-assistant',
  standalone: true,
  imports: [CommonModule, FormsModule],
  template: `
    <div
      class="ai-fullscreen-overlay"
      [class.dark-mode]="docService.isDarkMode()"
      [class.theme-jarvis]="themeService.isJarvis()"
    >
      <div class="ai-fullscreen-shell">
        <!-- Header -->
        <header class="ai-header">
          <div class="ai-header-left">
            <div class="ai-logo-badge">✨</div>
            <div>
              <h2>Easy Documents AI Assistant</h2>
              <p>
                Ask AI to generate structured documentation with categories, rich HTML, code snippets,
                notes, diagrams, media embeds, and carousels — review &amp; approve before applying.
              </p>
            </div>
          </div>

          <div class="ai-header-actions">
            <div class="model-select-wrap">
              <label for="easy-doc-ai-model">Model</label>
              <select
                id="easy-doc-ai-model"
                [ngModel]="currentModel()"
                (ngModelChange)="onModelChange($event)"
              >
                <option value="gpt-5.6-luna">GPT-5.6 Luna (Foundry)</option>
                <option value="gpt-4o">GPT-4o</option>
                <option value="gpt-4o-mini">GPT-4o Mini</option>
                <option value="gemini-2.0-flash">Gemini 2.0 Flash</option>
                <option value="claude-3-5-sonnet-20241022">Claude 3.5 Sonnet</option>
              </select>
            </div>

            <button type="button" class="btn-header" (click)="clearChat()" [disabled]="isProcessing()">
              🗑️ Clear Chat
            </button>

            <button type="button" class="btn-close-modal" (click)="close()" title="Close AI Assistant">
              ✕ Close
            </button>
          </div>
        </header>

        <!-- Main Chat Area -->
        <div class="ai-chat-body" #chatScroll>
          @if (messages().length === 0) {
            <div class="ai-empty-state">
              <div class="empty-hero-icon">📘✨</div>
              <h3>Create Easy Documents Content with AI</h3>
              <p>
                Describe any topic and AI will generate a complete Easy Document structure including
                <strong>Categories</strong>, <strong>Subcategories</strong>, <strong>Rich HTML Content</strong>,
                <strong>Highlight Notes</strong>, <strong>Code Snippets</strong>, <strong>Mermaid Diagrams</strong>,
                and <strong>Media/Image</strong> fields. Nothing is added until you approve it.
              </p>

              <div class="prompt-chips">
                @for (prompt of quickPrompts; track prompt) {
                  <button type="button" class="prompt-chip" (click)="useQuickPrompt(prompt)">
                    {{ prompt }}
                  </button>
                }
              </div>
            </div>
          }

          @for (msg of messages(); track msg.id) {
            <div class="chat-row" [class.user-row]="msg.role === 'user'" [class.assistant-row]="msg.role === 'assistant'">
              <div class="chat-avatar">{{ msg.role === 'user' ? '👤' : '🤖' }}</div>
              <div class="chat-bubble-wrap">
                <div class="chat-bubble">
                  <div class="bubble-text">{{ msg.text }}</div>
                  <div class="bubble-meta">
                    <span>{{ msg.timestamp }}</span>
                    @if (msg.tokens) {
                      <span class="token-pill">⚡ {{ msg.tokens }} tokens</span>
                    }
                  </div>
                </div>

                @if (msg.proposal; as proposal) {
                  <div class="proposal-card" [class.applied]="proposal.status === 'applied'" [class.rejected]="proposal.status === 'rejected'">
                    <div class="proposal-header">
                      <div class="proposal-title-wrap">
                        <span class="proposal-badge">
                          @if (proposal.status === 'pending') {
                            ⏳ Pending Approval
                          } @else if (proposal.status === 'applied') {
                            ✅ Applied to Easy Documents
                          } @else {
                            ❌ Rejected
                          }
                        </span>
                        <h4>Proposed Easy Document Content ({{ proposal.sections.length }} section{{ proposal.sections.length === 1 ? '' : 's' }})</h4>
                      </div>

                      @if (proposal.status === 'pending') {
                        <div class="proposal-actions">
                          <button type="button" class="btn-reject" (click)="rejectProposal(msg.id)">
                            ✕ Reject
                          </button>
                          <button type="button" class="btn-approve" (click)="approveProposal(msg.id)">
                            ✓ Approve &amp; Apply
                          </button>
                        </div>
                      } @else if (proposal.status === 'applied') {
                        <button type="button" class="btn-view-doc" (click)="close()">
                          📄 View in Easy Documents →
                        </button>
                      }
                    </div>

                    @if (proposal.status === 'pending') {
                      <div class="proposal-target-bar">
                        <div class="target-field">
                          <label>Apply Action</label>
                          <select [(ngModel)]="proposal.mode">
                            <option value="new_page">Create New Page</option>
                            <option value="append_current">Add to Current Page ({{ currentPageName() }})</option>
                            <option value="replace_current">Replace Current Page ({{ currentPageName() }})</option>
                          </select>
                        </div>

                        @if (proposal.mode === 'new_page') {
                          <div class="target-field flex-1">
                            <label>New Page Name</label>
                            <input type="text" [(ngModel)]="proposal.pageName" placeholder="Enter page/tab name" />
                          </div>
                        }
                      </div>
                    }

                    @if (proposal.appliedSummary) {
                      <div class="applied-banner">
                        {{ proposal.appliedSummary }}
                      </div>
                    }

                    <div class="proposal-sections-grid">
                      @for (sec of proposal.sections; track sec.uniqueId; let idx = $index) {
                        <div class="proposal-section-item">
                          <div class="sec-top-bar">
                            <span class="sec-num">#{{ idx + 1 }}</span>
                            <span class="sec-id-pill">{{ sec.uniqueId }}</span>
                            @if (sec.category) {
                              <span class="sec-cat-pill">📁 {{ sec.category }}</span>
                            }
                            @if (sec.subcategory) {
                              <span class="sec-sub-pill">📄 {{ sec.subcategory }}</span>
                            }
                          </div>

                          @if (sec.content) {
                            <div class="sec-content-preview" [innerHTML]="sec.content"></div>
                          }

                          <div class="sec-extras">
                            @if (sec.note) {
                              <div class="extra-chip note-chip">
                                <strong>Note:</strong> {{ sec.note }}
                              </div>
                            }
                            @if (sec.code) {
                              <div class="extra-code">
                                <div class="extra-label">💻 Code Snippet</div>
                                <pre>{{ sec.code }}</pre>
                              </div>
                            }
                            @if (sec.mermaid) {
                              <div class="extra-code">
                                <div class="extra-label">📊 Mermaid Diagram</div>
                                <pre>{{ sec.mermaid }}</pre>
                              </div>
                            }
                            @if (sec.carouselImage) {
                              <div class="extra-chip">
                                <strong>🖼️ Carousel Images:</strong> {{ sec.carouselImage }}
                              </div>
                            }
                            @if (sec.iframe) {
                              <div class="extra-chip">
                                <strong>🎬 Media Embed:</strong> {{ sec.iframe }}
                              </div>
                            }
                          </div>
                        </div>
                      }
                    </div>
                  </div>
                }
              </div>
            </div>
          }

          @if (isProcessing()) {
            <div class="chat-row assistant-row">
              <div class="chat-avatar">🤖</div>
              <div class="chat-bubble-wrap">
                <div class="chat-bubble loading-bubble">
                  <span class="typing-dots">
                    <span></span><span></span><span></span>
                  </span>
                  <span>Generating Easy Document content...</span>
                </div>
              </div>
            </div>
          }

          @if (errorMessage()) {
            <div class="ai-error-banner">
              <span>⚠️ {{ errorMessage() }}</span>
              <button type="button" (click)="errorMessage.set(null)">✕</button>
            </div>
          }
        </div>

        <!-- Input Bar -->
        <footer class="ai-footer">
          <div class="ai-input-wrap">
            <textarea
              [(ngModel)]="promptInput"
              (keydown)="onKeyDown($event)"
              rows="2"
              placeholder="Ask AI to create Easy Document content for any topic (e.g., 'Create a complete Angular Signals guide with code examples, notes, and a flowchart')..."
              [disabled]="isProcessing()"
            ></textarea>
            <button
              type="button"
              class="btn-send"
              (click)="sendPrompt()"
              [disabled]="isProcessing() || !promptInput.trim()"
            >
              {{ isProcessing() ? 'Generating...' : 'Send ✨' }}
            </button>
          </div>
          <div class="ai-footer-hint">
            Press <kbd>Enter</kbd> to send, <kbd>Shift + Enter</kbd> for a new line.
            Current active page: <strong>{{ currentPageName() }}</strong>
          </div>
        </footer>
      </div>
    </div>
  `,
  styles: [`
    .ai-fullscreen-overlay {
      position: fixed;
      inset: 0;
      width: 100vw;
      height: 100vh;
      z-index: 2500;
      background: #f8fafc;
      color: #1e293b;
      display: flex;
      flex-direction: column;
    }

    .ai-fullscreen-overlay.dark-mode {
      background: #0f172a;
      color: #f1f5f9;
      --ai-card-bg: #1e293b;
      --ai-border: #334155;
      --ai-muted: #94a3b8;
      --ai-surface: #0b1220;
    }

    .ai-fullscreen-overlay:not(.dark-mode):not(.theme-jarvis) {
      --ai-card-bg: #ffffff;
      --ai-border: #e2e8f0;
      --ai-muted: #64748b;
      --ai-surface: #f1f5f9;
    }

    .ai-fullscreen-overlay.theme-jarvis {
      background: #010915;
      color: #c8eeff;
      --ai-card-bg: rgba(2, 14, 32, 0.92);
      --ai-border: rgba(0, 210, 255, 0.35);
      --ai-muted: #5fb4d8;
      --ai-surface: rgba(0, 210, 255, 0.06);
    }

    .ai-fullscreen-shell {
      display: flex;
      flex-direction: column;
      width: 100%;
      height: 100%;
    }

    .ai-header {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 16px;
      padding: 14px 24px;
      background: var(--ai-card-bg);
      border-bottom: 1px solid var(--ai-border);
      flex-shrink: 0;
    }

    .ai-header-left {
      display: flex;
      align-items: center;
      gap: 14px;
      min-width: 0;
    }

    .ai-logo-badge {
      width: 42px;
      height: 42px;
      border-radius: 12px;
      background: linear-gradient(135deg, #6366f1 0%, #8b5cf6 100%);
      color: #ffffff;
      display: flex;
      align-items: center;
      justify-content: center;
      font-size: 1.25rem;
      flex-shrink: 0;
      box-shadow: 0 4px 12px rgba(99, 102, 241, 0.35);
    }

    .ai-header-left h2 {
      margin: 0;
      font-size: 1.15rem;
      font-weight: 700;
    }

    .ai-header-left p {
      margin: 2px 0 0;
      font-size: 0.82rem;
      color: var(--ai-muted);
    }

    .ai-header-actions {
      display: flex;
      align-items: center;
      gap: 10px;
      flex-shrink: 0;
    }

    .model-select-wrap {
      display: flex;
      align-items: center;
      gap: 6px;
      font-size: 0.82rem;
      color: var(--ai-muted);
    }

    .model-select-wrap select {
      padding: 7px 10px;
      border-radius: 8px;
      border: 1px solid var(--ai-border);
      background: var(--ai-surface);
      color: inherit;
      font-size: 0.82rem;
      font-weight: 600;
    }

    .btn-header,
    .btn-close-modal {
      padding: 8px 14px;
      border-radius: 8px;
      border: 1px solid var(--ai-border);
      background: var(--ai-surface);
      color: inherit;
      font-weight: 600;
      font-size: 0.84rem;
      cursor: pointer;
      transition: all 0.2s;
    }

    .btn-close-modal {
      background: #ef4444;
      border-color: #ef4444;
      color: #ffffff;
    }

    .btn-close-modal:hover {
      background: #dc2626;
    }

    .btn-header:hover:not(:disabled) {
      border-color: #6366f1;
    }

    .ai-chat-body {
      flex: 1;
      overflow-y: auto;
      padding: 24px 32px;
      display: flex;
      flex-direction: column;
      gap: 20px;
    }

    .ai-empty-state {
      max-width: 780px;
      margin: auto;
      text-align: center;
      padding: 32px 20px;
    }

    .empty-hero-icon {
      font-size: 3rem;
      margin-bottom: 12px;
    }

    .ai-empty-state h3 {
      margin: 0 0 10px;
      font-size: 1.45rem;
      font-weight: 800;
    }

    .ai-empty-state p {
      margin: 0 0 22px;
      color: var(--ai-muted);
      line-height: 1.6;
      font-size: 0.95rem;
    }

    .prompt-chips {
      display: flex;
      flex-wrap: wrap;
      justify-content: center;
      gap: 10px;
    }

    .prompt-chip {
      padding: 10px 16px;
      border-radius: 999px;
      border: 1px solid var(--ai-border);
      background: var(--ai-card-bg);
      color: inherit;
      font-size: 0.85rem;
      font-weight: 600;
      cursor: pointer;
      transition: all 0.2s;
    }

    .prompt-chip:hover {
      border-color: #6366f1;
      color: #6366f1;
      transform: translateY(-1px);
    }

    .chat-row {
      display: flex;
      gap: 12px;
      max-width: 1120px;
      width: 100%;
      margin: 0 auto;
    }

    .chat-row.user-row {
      flex-direction: row-reverse;
    }

    .chat-avatar {
      width: 36px;
      height: 36px;
      border-radius: 10px;
      background: var(--ai-card-bg);
      border: 1px solid var(--ai-border);
      display: flex;
      align-items: center;
      justify-content: center;
      flex-shrink: 0;
      font-size: 1.1rem;
    }

    .chat-bubble-wrap {
      flex: 1;
      min-width: 0;
      display: flex;
      flex-direction: column;
      gap: 12px;
    }

    .user-row .chat-bubble-wrap {
      align-items: flex-end;
    }

    .chat-bubble {
      background: var(--ai-card-bg);
      border: 1px solid var(--ai-border);
      border-radius: 14px;
      padding: 14px 18px;
      max-width: 100%;
      box-shadow: 0 2px 8px rgba(15, 23, 42, 0.04);
    }

    .user-row .chat-bubble {
      background: linear-gradient(135deg, #6366f1 0%, #7c3aed 100%);
      color: #ffffff;
      border-color: transparent;
      max-width: 78%;
    }

    .bubble-text {
      white-space: pre-wrap;
      line-height: 1.6;
      font-size: 0.94rem;
    }

    .bubble-meta {
      margin-top: 8px;
      display: flex;
      align-items: center;
      gap: 10px;
      font-size: 0.74rem;
      opacity: 0.75;
    }

    .token-pill {
      padding: 2px 8px;
      border-radius: 999px;
      background: rgba(99, 102, 241, 0.12);
      font-weight: 600;
    }

    /* Proposal Card */
    .proposal-card {
      background: var(--ai-card-bg);
      border: 2px solid rgba(99, 102, 241, 0.35);
      border-radius: 16px;
      padding: 18px;
      display: flex;
      flex-direction: column;
      gap: 14px;
      box-shadow: 0 8px 24px rgba(99, 102, 241, 0.08);
    }

    .proposal-card.applied {
      border-color: #10b981;
    }

    .proposal-card.rejected {
      border-color: #94a3b8;
      opacity: 0.72;
    }

    .proposal-header {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 12px;
      flex-wrap: wrap;
    }

    .proposal-title-wrap {
      display: flex;
      flex-direction: column;
      gap: 4px;
    }

    .proposal-title-wrap h4 {
      margin: 0;
      font-size: 1rem;
      font-weight: 700;
    }

    .proposal-badge {
      font-size: 0.75rem;
      font-weight: 700;
      color: #6366f1;
    }

    .proposal-card.applied .proposal-badge {
      color: #10b981;
    }

    .proposal-actions {
      display: flex;
      gap: 8px;
    }

    .btn-approve {
      padding: 9px 16px;
      border-radius: 10px;
      border: none;
      background: linear-gradient(135deg, #10b981 0%, #059669 100%);
      color: #ffffff;
      font-weight: 700;
      font-size: 0.85rem;
      cursor: pointer;
      box-shadow: 0 4px 12px rgba(16, 185, 129, 0.3);
    }

    .btn-reject {
      padding: 9px 14px;
      border-radius: 10px;
      border: 1px solid var(--ai-border);
      background: var(--ai-surface);
      color: inherit;
      font-weight: 600;
      font-size: 0.85rem;
      cursor: pointer;
    }

    .btn-view-doc {
      padding: 8px 14px;
      border-radius: 10px;
      border: none;
      background: #6366f1;
      color: #ffffff;
      font-weight: 700;
      font-size: 0.84rem;
      cursor: pointer;
    }

    .proposal-target-bar {
      display: flex;
      gap: 12px;
      flex-wrap: wrap;
      padding: 12px;
      border-radius: 10px;
      background: var(--ai-surface);
      border: 1px solid var(--ai-border);
    }

    .target-field {
      display: flex;
      flex-direction: column;
      gap: 4px;
      min-width: 220px;
    }

    .target-field.flex-1 {
      flex: 1;
    }

    .target-field label {
      font-size: 0.74rem;
      font-weight: 700;
      color: var(--ai-muted);
    }

    .target-field select,
    .target-field input {
      padding: 8px 10px;
      border-radius: 8px;
      border: 1px solid var(--ai-border);
      background: var(--ai-card-bg);
      color: inherit;
      font-size: 0.85rem;
    }

    .applied-banner {
      padding: 10px 14px;
      border-radius: 10px;
      background: rgba(16, 185, 129, 0.12);
      color: #10b981;
      font-weight: 600;
      font-size: 0.86rem;
    }

    .proposal-sections-grid {
      display: flex;
      flex-direction: column;
      gap: 12px;
      max-height: 440px;
      overflow-y: auto;
      padding-right: 4px;
    }

    .proposal-section-item {
      border: 1px solid var(--ai-border);
      border-radius: 12px;
      padding: 14px;
      background: var(--ai-surface);
      display: flex;
      flex-direction: column;
      gap: 10px;
    }

    .sec-top-bar {
      display: flex;
      align-items: center;
      gap: 8px;
      flex-wrap: wrap;
    }

    .sec-num {
      font-weight: 800;
      font-size: 0.8rem;
      color: #6366f1;
    }

    .sec-id-pill,
    .sec-cat-pill,
    .sec-sub-pill {
      padding: 3px 9px;
      border-radius: 999px;
      font-size: 0.76rem;
      font-weight: 600;
      background: var(--ai-card-bg);
      border: 1px solid var(--ai-border);
    }

    .sec-cat-pill {
      color: #6366f1;
    }

    .sec-content-preview {
      font-size: 0.88rem;
      line-height: 1.55;
      padding: 8px 10px;
      border-radius: 8px;
      background: var(--ai-card-bg);
      border: 1px solid var(--ai-border);
    }

    .sec-extras {
      display: flex;
      flex-direction: column;
      gap: 8px;
    }

    .extra-chip {
      font-size: 0.8rem;
      padding: 6px 10px;
      border-radius: 8px;
      background: var(--ai-card-bg);
      border: 1px solid var(--ai-border);
      word-break: break-word;
    }

    .note-chip {
      border-left: 3px solid #6366f1;
    }

    .extra-code {
      border-radius: 8px;
      overflow: hidden;
      border: 1px solid #334155;
      background: #0f172a;
      color: #e2e8f0;
    }

    .extra-label {
      padding: 4px 10px;
      font-size: 0.74rem;
      font-weight: 700;
      background: #1e293b;
      color: #94a3b8;
    }

    .extra-code pre {
      margin: 0;
      padding: 10px;
      font-size: 0.8rem;
      overflow-x: auto;
      white-space: pre-wrap;
    }

    .loading-bubble {
      display: flex;
      align-items: center;
      gap: 10px;
    }

    .typing-dots {
      display: inline-flex;
      gap: 4px;
    }

    .typing-dots span {
      width: 7px;
      height: 7px;
      border-radius: 50%;
      background: #6366f1;
      animation: aiBounce 1.1s infinite ease-in-out;
    }

    .typing-dots span:nth-child(2) { animation-delay: 0.15s; }
    .typing-dots span:nth-child(3) { animation-delay: 0.3s; }

    @keyframes aiBounce {
      0%, 80%, 100% { transform: scale(0.7); opacity: 0.4; }
      40% { transform: scale(1.1); opacity: 1; }
    }

    .ai-error-banner {
      max-width: 1120px;
      width: 100%;
      margin: 0 auto;
      padding: 12px 16px;
      border-radius: 10px;
      background: rgba(239, 68, 68, 0.12);
      border: 1px solid rgba(239, 68, 68, 0.35);
      color: #ef4444;
      display: flex;
      align-items: center;
      justify-content: space-between;
      font-size: 0.86rem;
      font-weight: 600;
    }

    .ai-error-banner button {
      background: transparent;
      border: none;
      color: inherit;
      cursor: pointer;
      font-weight: 700;
    }

    .ai-footer {
      padding: 14px 24px 16px;
      background: var(--ai-card-bg);
      border-top: 1px solid var(--ai-border);
      flex-shrink: 0;
    }

    .ai-input-wrap {
      max-width: 1120px;
      margin: 0 auto;
      display: flex;
      gap: 12px;
      align-items: flex-end;
    }

    .ai-input-wrap textarea {
      flex: 1;
      resize: none;
      padding: 12px 14px;
      border-radius: 12px;
      border: 1px solid var(--ai-border);
      background: var(--ai-surface);
      color: inherit;
      font-family: inherit;
      font-size: 0.92rem;
      line-height: 1.5;
    }

    .ai-input-wrap textarea:focus {
      outline: none;
      border-color: #6366f1;
    }

    .btn-send {
      padding: 12px 22px;
      border-radius: 12px;
      border: none;
      background: linear-gradient(135deg, #6366f1 0%, #8b5cf6 100%);
      color: #ffffff;
      font-weight: 700;
      font-size: 0.9rem;
      cursor: pointer;
      height: 48px;
      flex-shrink: 0;
      box-shadow: 0 4px 14px rgba(99, 102, 241, 0.35);
    }

    .btn-send:disabled {
      opacity: 0.55;
      cursor: not-allowed;
    }

    .ai-footer-hint {
      max-width: 1120px;
      margin: 8px auto 0;
      font-size: 0.76rem;
      color: var(--ai-muted);
    }

    .ai-footer-hint kbd {
      padding: 1px 5px;
      border-radius: 4px;
      border: 1px solid var(--ai-border);
      background: var(--ai-surface);
      font-size: 0.72rem;
    }
  `],
})
export class DocAiAssistantComponent {
  readonly docService = inject(EasyDocumentsService);
  readonly sharedAi = inject(AiAssistantService);
  readonly themeService = inject(ThemeService);

  @ViewChild('chatScroll') chatScroll?: ElementRef<HTMLDivElement>;

  readonly messages = signal<EasyDocAiMessage[]>([]);
  readonly isProcessing = signal<boolean>(false);
  readonly errorMessage = signal<string | null>(null);
  promptInput = '';

  readonly currentModel = computed<AiModel>(() => this.sharedAi.config().model);
  readonly currentPageName = computed<string>(() => {
    const pages = this.docService.pages();
    const idx = this.docService.currentPageIndex();
    return pages[idx]?.name || 'Welcome';
  });

  readonly quickPrompts = [
    'Create a complete REST API Design Guide with code examples, notes, and a workflow diagram',
    'Generate an Angular Signals & Standalone Components tutorial page',
    'Add a Docker & Kubernetes cheat sheet section with commands and best-practice notes',
    'Create an Onboarding Documentation page for new developers',
  ];

  onModelChange(model: AiModel): void {
    const cfg = this.sharedAi.config();
    const provider = model.startsWith('gpt-5.6-luna')
      ? 'foundry'
      : model.startsWith('gpt-')
        ? 'openai'
        : model.startsWith('gemini-')
          ? 'gemini'
          : 'anthropic';
    this.sharedAi.updateConfig({ ...cfg, provider, model });
  }

  useQuickPrompt(prompt: string): void {
    this.promptInput = prompt;
    this.sendPrompt();
  }

  onKeyDown(event: KeyboardEvent): void {
    if (event.key === 'Enter' && !event.shiftKey) {
      event.preventDefault();
      this.sendPrompt();
    }
  }

  clearChat(): void {
    this.messages.set([]);
    this.errorMessage.set(null);
  }

  close(): void {
    this.docService.closeAiAssistant();
  }

  async sendPrompt(): Promise<void> {
    const text = this.promptInput.trim();
    if (!text || this.isProcessing()) return;

    const userMsg: EasyDocAiMessage = {
      id: `ed-user-${Date.now()}`,
      role: 'user',
      text,
      timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
    };

    this.messages.update((list) => [...list, userMsg]);
    this.promptInput = '';
    this.isProcessing.set(true);
    this.errorMessage.set(null);
    this.scrollToBottom();

    const existingPages = this.docService.pages().map((p) => ({
      name: p.name,
      sectionCount: p.sections.length,
      categories: Array.from(new Set(p.sections.map((s) => s.category).filter(Boolean))),
    }));

    const systemInstructions = `You are the Easy Documents AI Content Architect inside U2Tools.
When the user asks to create or add documentation for any topic, generate structured Easy Documents content using ALL supported Easy Documents fields.

Current Easy Documents context:
- Active page: "${this.currentPageName()}"
- Existing pages: ${JSON.stringify(existingPages)}

Respond ONLY with valid JSON in this exact structure:
{
  "reply": "A concise, helpful explanation of the documentation content you created.",
  "pageName": "Short Page / Tab Title (e.g. REST API Guide)",
  "mode": "new_page" | "append_current",
  "sections": [
    {
      "uniqueId": "url-safe-unique-id",
      "category": "Main Category / Section Title",
      "subcategory": "Subcategory / Sub-Section Title",
      "content": "Rich HTML content using <b>, <i>, <ul>, <li>, <code>, <br><br> tags.",
      "note": "[Success] or [Warning] or [Info] or [Error] Highlight note text (optional)",
      "code": "Optional multi-line code snippet",
      "mermaid": "Optional Mermaid diagram e.g. graph TD\\nA[Client] --> B[API]",
      "carouselImage": "Optional comma-separated image URLs",
      "iframe": "Optional YouTube or media embed URL"
    }
  ]
}

Guidelines:
- Generate 2 to 5 well-structured sections per request unless the user asks for more or fewer.
- Use "append_current" if the user explicitly asks to add to the current page, otherwise use "new_page".
- Include rich HTML formatting in "content", practical "code" snippets where relevant, helpful "note" callouts with [Info]/[Success]/[Warning] prefixes, and a "mermaid" architecture/flow diagram when helpful.
- Leave optional fields empty ("") if not applicable rather than inventing broken URLs.`;

    const history: ChatMessage[] = this.messages()
      .slice(0, -1)
      .slice(-6)
      .map((m) => ({
        id: m.id,
        role: m.role,
        content: m.text,
        timestamp: new Date().toISOString(),
      }));

    try {
      const result = await this.sharedAi.sendPromptWithSystemInstructions(
        text,
        history,
        systemInstructions,
      );

      const parsed = this.extractJsonObject<AiEasyDocJsonResponse>(result.text);
      let proposal: ProposedEasyDocContent | undefined;

      if (parsed?.sections && Array.isArray(parsed.sections) && parsed.sections.length > 0) {
        const mappedSections: DocSection[] = parsed.sections.map((s, idx) => {
          const id = (s.uniqueId || `ai-sec-${Date.now()}-${idx + 1}`).trim();
          return {
            id,
            uniqueId: id,
            category: s.category || 'Overview',
            subcategory: s.subcategory || '',
            heading: s.category || 'Overview',
            subheading: s.subcategory || '',
            content: s.content || '',
            note: s.note || undefined,
            code: s.code || undefined,
            mermaid: s.mermaid || undefined,
            carouselImage: s.carouselImage || undefined,
            iframe: s.iframe || undefined,
          };
        });

        proposal = {
          pageName: (parsed.pageName || 'AI Generated Topic').trim(),
          mode: parsed.mode === 'append_current' ? 'append_current' : 'new_page',
          sections: mappedSections,
          status: 'pending',
        };
      }

      const assistantMsg: EasyDocAiMessage = {
        id: `ed-ai-${Date.now()}`,
        role: 'assistant',
        text: parsed?.reply || result.text || 'Generated Easy Documents content is ready for your review.',
        timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
        tokens: result.completionTokens ?? result.totalTokens,
        proposal,
      };

      this.messages.update((list) => [...list, assistantMsg]);
    } catch (err: any) {
      this.errorMessage.set(err?.message || 'Failed to generate Easy Document content. Please check AI settings.');
    } finally {
      this.isProcessing.set(false);
      this.scrollToBottom();
    }
  }

  approveProposal(messageId: string): void {
    const msg = this.messages().find((m) => m.id === messageId);
    if (!msg?.proposal || msg.proposal.status !== 'pending') return;

    const { pageName, mode, sections } = msg.proposal;
    const result = this.docService.applyAiGeneratedContent({
      pageName,
      mode,
      sections,
    });

    const appliedPage = this.docService.pages()[result.pageIndex];
    const summaryText = `Applied ${result.addedCount} section(s) to page "${appliedPage?.name || pageName}".`;

    this.messages.update((list) =>
      list.map((m) =>
        m.id === messageId && m.proposal
          ? {
              ...m,
              proposal: {
                ...m.proposal,
                status: 'applied',
                appliedSummary: summaryText,
              },
            }
          : m
      )
    );
  }

  rejectProposal(messageId: string): void {
    this.messages.update((list) =>
      list.map((m) =>
        m.id === messageId && m.proposal
          ? {
              ...m,
              proposal: {
                ...m.proposal,
                status: 'rejected',
              },
            }
          : m
      )
    );
  }

  private extractJsonObject<T>(raw: string): T | null {
    if (!raw) return null;
    const fenced = raw.match(/```(?:json)?\s*([\s\S]*?)```/i);
    const candidate = fenced ? fenced[1].trim() : raw.trim();
    const firstBrace = candidate.indexOf('{');
    const lastBrace = candidate.lastIndexOf('}');
    if (firstBrace === -1 || lastBrace === -1 || lastBrace <= firstBrace) {
      return null;
    }
    try {
      return JSON.parse(candidate.slice(firstBrace, lastBrace + 1)) as T;
    } catch {
      return null;
    }
  }

  private scrollToBottom(): void {
    setTimeout(() => {
      const el = this.chatScroll?.nativeElement;
      if (el) {
        el.scrollTop = el.scrollHeight;
      }
    }, 60);
  }
}
