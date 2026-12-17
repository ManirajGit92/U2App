import { Injectable, signal } from '@angular/core';
import * as XLSX from 'xlsx';
import { environment } from '../../../../environments/environment';
import { TestCase } from '../unit-test.service';

export interface GeneratedTestCaseDraft {
  draftId: string;
  module: string;
  title: string;
  steps: string;
  expectedResult: string;
  priority: 'High' | 'Medium' | 'Low';
  selected: boolean;
  addedToTracker: boolean;
  assignedTestCaseId?: string;
  sourceFileName?: string;
}

export interface UnitTestChatMessage {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  timestamp: string;
  attachedFileName?: string;
  generatedCount?: number;
  addedCount?: number;
  totalTokens?: number;
}

export interface UnitTestChatSession {
  id: string;
  title: string;
  pinned: boolean;
  createdAt: string;
  updatedAt: string;
  prdFileName?: string;
  prdText?: string;
  messages: UnitTestChatMessage[];
  generatedDrafts: GeneratedTestCaseDraft[];
}

export interface GenerateResult {
  summary: string;
  drafts: GeneratedTestCaseDraft[];
  totalTokens?: number;
  model?: string;
}

const SESSIONS_STORAGE_KEY = 'u2_unit_test_ai_sessions_v1';

@Injectable({
  providedIn: 'root',
})
export class UnitTestAiService {
  readonly sessions = signal<UnitTestChatSession[]>(this.loadSessions());
  readonly activeSessionId = signal<string>('');
  readonly isGenerating = signal<boolean>(false);
  readonly isExtractingPrd = signal<boolean>(false);

  constructor() {
    const existing = this.sessions();
    if (existing.length > 0) {
      this.activeSessionId.set(existing[0].id);
    } else {
      this.createSession();
    }
  }

  getActiveSession(): UnitTestChatSession {
    const all = this.sessions();
    const found = all.find((s) => s.id === this.activeSessionId());
    if (found) return found;
    return this.createSession();
  }

  createSession(title = 'New PRD Session'): UnitTestChatSession {
    const now = new Date().toISOString();
    const session: UnitTestChatSession = {
      id: `ut_ai_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
      title,
      pinned: false,
      createdAt: now,
      updatedAt: now,
      messages: [],
      generatedDrafts: [],
    };
    const next = [session, ...this.sessions()];
    this.sessions.set(next);
    this.activeSessionId.set(session.id);
    this.saveSessions(next);
    return session;
  }

  selectSession(id: string): void {
    if (this.sessions().some((s) => s.id === id)) {
      this.activeSessionId.set(id);
    }
  }

  togglePin(id: string): void {
    const next = this.sessions().map((s) => (s.id === id ? { ...s, pinned: !s.pinned } : s));
    this.sessions.set(next);
    this.saveSessions(next);
  }

  renameSession(id: string, title: string): void {
    const clean = title.trim();
    if (!clean) return;
    const next = this.sessions().map((s) => (s.id === id ? { ...s, title: clean } : s));
    this.sessions.set(next);
    this.saveSessions(next);
  }

  deleteSession(id: string): void {
    const remaining = this.sessions().filter((s) => s.id !== id);
    if (remaining.length === 0) {
      this.sessions.set([]);
      this.createSession();
      return;
    }
    this.sessions.set(remaining);
    if (this.activeSessionId() === id) {
      this.activeSessionId.set(remaining[0].id);
    }
    this.saveSessions(remaining);
  }

  clearAllSessions(): void {
    this.sessions.set([]);
    this.createSession();
  }

  updateActiveSession(updater: (session: UnitTestChatSession) => UnitTestChatSession): void {
    const activeId = this.getActiveSession().id;
    const now = new Date().toISOString();
    const next = this.sessions().map((s) =>
      s.id === activeId ? { ...updater(s), updatedAt: now } : s,
    );
    const sorted = [...next].sort(
      (a, b) => new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime(),
    );
    this.sessions.set(sorted);
    this.saveSessions(sorted);
  }

  /**
   * Extracts readable text from an uploaded PRD file.
   * Handles .txt/.md/.csv/.json/.xlsx/.xls directly in the browser,
   * and .pdf/.docx/.html via the Python backend `/api/unit-test-ai/extract-prd`.
   */
  async extractPrdText(file: File): Promise<{ fileName: string; text: string }> {
    this.isExtractingPrd.set(true);
    try {
      const lower = file.name.toLowerCase();

      if (lower.endsWith('.xlsx') || lower.endsWith('.xls')) {
        const buffer = await file.arrayBuffer();
        const wb = XLSX.read(buffer, { type: 'array' });
        const sections: string[] = [];
        for (const sheetName of wb.SheetNames) {
          const csv = XLSX.utils.sheet_to_csv(wb.Sheets[sheetName]);
          if (csv.trim()) {
            sections.push(`--- Sheet: ${sheetName} ---\n${csv}`);
          }
        }
        return { fileName: file.name, text: sections.join('\n\n') };
      }

      if (
        lower.endsWith('.txt') ||
        lower.endsWith('.md') ||
        lower.endsWith('.csv') ||
        lower.endsWith('.json')
      ) {
        const text = await file.text();
        return { fileName: file.name, text };
      }

      // .pdf, .docx, .html -> extract via Python backend
      const formData = new FormData();
      formData.append('file', file, file.name);

      let lastError: Error | null = null;
      for (const endpoint of this.getEndpoints('/api/unit-test-ai/extract-prd')) {
        try {
          const resp = await fetch(endpoint, {
            method: 'POST',
            body: formData,
          });
          if (resp.ok) {
            const data = (await resp.json()) as { fileName?: string; text?: string };
            if (data.text) {
              return { fileName: data.fileName || file.name, text: data.text };
            }
          } else {
            const errJson = (await resp.json().catch(() => ({}))) as { detail?: string };
            lastError = new Error(errJson.detail || `Failed to extract PRD (${resp.status})`);
            if (resp.status !== 404) throw lastError;
          }
        } catch (err: any) {
          lastError = err instanceof Error ? err : new Error(String(err));
        }
      }

      throw (
        lastError ||
        new Error(
          'Could not reach Python backend to parse PDF/DOCX. Please start the Python API service or upload a .txt/.md/.xlsx PRD.',
        )
      );
    } finally {
      this.isExtractingPrd.set(false);
    }
  }

  /**
   * Calls `/api/unit-test-ai/generate-test-cases` with PRD content + chat history.
   */
  async generateTestCases(params: {
    message: string;
    prdText?: string;
    fileName?: string;
    history: UnitTestChatMessage[];
    existingTitles: string[];
  }): Promise<GenerateResult> {
    this.isGenerating.set(true);
    try {
      const payload = {
        message: params.message,
        prdText: params.prdText || undefined,
        fileName: params.fileName || undefined,
        history: params.history.slice(-8).map((m) => ({
          role: m.role,
          content: m.content,
        })),
        existingTitles: params.existingTitles.slice(0, 60),
      };

      let lastError: Error | null = null;
      for (const endpoint of this.getEndpoints('/api/unit-test-ai/generate-test-cases')) {
        try {
          const resp = await fetch(endpoint, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(payload),
          });

          if (resp.ok) {
            const data = (await resp.json()) as {
              summary?: string;
              testCases?: Array<Omit<TestCase, 'id'>>;
              total_tokens?: number;
              model?: string;
            };

            const drafts: GeneratedTestCaseDraft[] = (data.testCases || []).map((tc, idx) => ({
              draftId: `draft_${Date.now().toString(36)}_${idx}`,
              module: tc.module || 'General',
              title: tc.title,
              steps: tc.steps,
              expectedResult: tc.expectedResult,
              priority:
                tc.priority === 'High' || tc.priority === 'Low' ? tc.priority : 'Medium',
              selected: true,
              addedToTracker: false,
              sourceFileName: params.fileName,
            }));

            return {
              summary:
                data.summary || `Generated ${drafts.length} test cases from your PRD.`,
              drafts,
              totalTokens: data.total_tokens,
              model: data.model,
            };
          } else {
            const errJson = (await resp.json().catch(() => ({}))) as { detail?: string };
            lastError = new Error(errJson.detail || `AI service error (${resp.status})`);
            if (resp.status !== 404) throw lastError;
          }
        } catch (err: any) {
          lastError = err instanceof Error ? err : new Error(String(err));
        }
      }

      throw (
        lastError ||
        new Error(
          `Unable to connect to Python AI service (${environment.pythonApiBaseUrl}). Please make sure the backend is running.`,
        )
      );
    } finally {
      this.isGenerating.set(false);
    }
  }

  private getEndpoints(path: string): string[] {
    const base = (environment.pythonApiBaseUrl || '').replace(/\/+$/, '');
    if (environment.production && base) {
      return [`${base}${path}`];
    }
    const list = [path];
    if (base) {
      list.push(`${base}${path}`);
    }
    return list;
  }

  private loadSessions(): UnitTestChatSession[] {
    if (typeof window === 'undefined') return [];
    try {
      const raw = localStorage.getItem(SESSIONS_STORAGE_KEY);
      if (!raw) return [];
      const parsed = JSON.parse(raw) as UnitTestChatSession[];
      return Array.isArray(parsed) ? parsed : [];
    } catch {
      return [];
    }
  }

  private saveSessions(sessions: UnitTestChatSession[]): void {
    if (typeof window === 'undefined') return;
    try {
      // Trim huge PRD texts slightly when persisting history to stay within localStorage quota
      const compact = sessions.slice(0, 20).map((s) => ({
        ...s,
        prdText: s.prdText ? s.prdText.slice(0, 12000) : undefined,
      }));
      localStorage.setItem(SESSIONS_STORAGE_KEY, JSON.stringify(compact));
    } catch {
      // ignore storage quota errors
    }
  }
}
