import { Injectable, computed, inject, signal } from '@angular/core';
import {
  AiAssistantService,
  AiModel,
  ChatMessage,
} from '../../standup-note/ai-assistant/ai-assistant.service';
import { EstimatorService } from '../estimator.service';
import {
  AiEstimationProposal,
  ComplexityLevel,
  DevelopmentMode,
  EstimatorChatMessage,
  EstimatorChatSession,
  FeatureEstimate,
  ProjectEstimation,
  ProposedFeatureChange,
} from '../models/estimator.models';

const ESTIMATOR_CHAT_STORAGE_KEY = 'u2app.estimator.aiSessions.v1';

interface AiEstimationGenerationResponse {
  features?: Array<{
    name: string;
    complexity?: ComplexityLevel;
    manualHours?: number;
    aiHours?: number;
    reason?: string;
    screens?: number;
    apiCount?: number;
    hasThirdParty?: boolean;
    hasFileUpload?: boolean;
    hasRbac?: boolean;
    hasReporting?: boolean;
    hasHighSecurity?: boolean;
  }>;
  assumptions?: string[];
  risks?: string[];
  aiInsights?: string[];
}

interface AiChatStructuredResponse {
  reply?: string;
  changes?: ProposedFeatureChange[];
  suggestedInsights?: string[];
  suggestedAssumptions?: string[];
  suggestedMode?: DevelopmentMode | null;
}

@Injectable({ providedIn: 'root' })
export class EstimatorAiService {
  // Directly reuses Work Tracker's AiAssistantService (provider, model, endpoints, token tracking)
  readonly sharedAi = inject(AiAssistantService);
  private readonly estimatorService = inject(EstimatorService);

  readonly sessions = signal<EstimatorChatSession[]>(this.loadSessions());
  readonly activeSessionId = signal<string>('');
  readonly isProcessing = signal<boolean>(false);
  readonly error = signal<string | null>(null);

  readonly activeSession = computed<EstimatorChatSession | null>(() => {
    const id = this.activeSessionId();
    const list = this.sessions();
    return list.find((s) => s.id === id) ?? list[0] ?? null;
  });

  readonly currentModel = computed<AiModel>(() => this.sharedAi.config().model);

  constructor() {
    const existing = this.sessions();
    if (existing.length > 0) {
      this.activeSessionId.set(existing[0].id);
    }
  }

  setModel(model: AiModel): void {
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

  createNewSession(projectId: string, title = 'New Estimation Chat'): EstimatorChatSession {
    const now = new Date().toISOString();
    const session: EstimatorChatSession = {
      id: `est-chat-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
      title,
      projectId,
      model: this.currentModel(),
      createdAt: now,
      updatedAt: now,
      totalTokens: 0,
      messages: [],
    };
    this.sessions.update((list) => [session, ...list]);
    this.activeSessionId.set(session.id);
    this.persistSessions();
    return session;
  }

  selectSession(id: string): void {
    if (this.sessions().some((s) => s.id === id)) {
      this.activeSessionId.set(id);
    }
  }

  deleteSession(id: string): void {
    const remaining = this.sessions().filter((s) => s.id !== id);
    this.sessions.set(remaining);
    if (this.activeSessionId() === id) {
      this.activeSessionId.set(remaining[0]?.id ?? '');
    }
    this.persistSessions();
  }

  // ── 1. AI-Powered Full Project Estimation Generation ──────────────────────

  async generateEstimationForProject(project: ProjectEstimation): Promise<{
    features: FeatureEstimate[];
    assumptions: string[];
    risks: string[];
    aiInsights: string[];
    usedAi: boolean;
    warning?: string;
  }> {
    const systemPrompt = `You are a Principal Software Architect and Project Estimation Specialist inside U2Tools.
Analyze the provided PRD documents, business notes, and project settings to break the software project into clear features/modules and estimate effort separately for:
1) Manual Developer (traditional coding, UI, business logic, API, validation, testing, code review)
2) AI Agent Developer (using ${project.settings.aiCodingAgent}, ${project.settings.aiExperienceLevel} level, ${project.settings.supervisionLevel}: prompt prep, AI code generation, human review & refinement, integration validation, testing).

Respond ONLY with valid JSON matching this schema:
{
  "features": [
    {
      "name": "Feature / Module Name",
      "complexity": "Low" | "Medium" | "High",
      "manualHours": 16,
      "aiHours": 8,
      "reason": "Concise 5-10 word explanation",
      "screens": 2,
      "apiCount": 4,
      "hasThirdParty": false,
      "hasFileUpload": false,
      "hasRbac": false,
      "hasReporting": false,
      "hasHighSecurity": false
    }
  ],
  "assumptions": ["Assumption 1", "Assumption 2"],
  "risks": ["Risk 1", "Risk 2"],
  "aiInsights": ["Actionable recommendation 1", "Actionable recommendation 2"]
}`;

    const userPrompt = this.buildProjectContextPrompt(project, 'Generate a complete feature-by-feature effort estimation.');

    try {
      const result = await this.sharedAi.sendPromptWithSystemInstructions(
        userPrompt,
        [],
        systemPrompt,
      );
      const parsed = this.extractJsonObject<AiEstimationGenerationResponse>(result.text);

      if (parsed?.features && parsed.features.length > 0) {
        const features: FeatureEstimate[] = parsed.features.map((item) => {
          const complexity: ComplexityLevel =
            item.complexity === 'Low' || item.complexity === 'High' ? item.complexity : 'Medium';

          const formulaFeature = this.estimatorService.computeFeatureEffort(
            item.name || 'Unnamed Feature',
            complexity,
            item.reason || 'AI-analyzed requirement',
            {
              screens: item.screens,
              apiCount: item.apiCount,
              hasThirdParty: item.hasThirdParty,
              hasFileUpload: item.hasFileUpload,
              hasRbac: item.hasRbac,
              hasReporting: item.hasReporting,
              hasHighSecurity: item.hasHighSecurity,
            },
            project.settings,
          );

          // Blend AI hours if provided and reasonable, keeping detailed sub-breakdowns
          const manualHours =
            typeof item.manualHours === 'number' && item.manualHours > 0
              ? Math.round(item.manualHours)
              : formulaFeature.manualHours;
          const aiHours =
            typeof item.aiHours === 'number' && item.aiHours > 0
              ? Math.round(item.aiHours)
              : formulaFeature.aiHours;

          return {
            ...formulaFeature,
            manualHours,
            aiHours,
            originalManualHours: manualHours,
            originalAiHours: aiHours,
          };
        });

        return {
          features,
          assumptions:
            parsed.assumptions && parsed.assumptions.length > 0
              ? parsed.assumptions
              : this.estimatorService.generateBaselineFromInput(project).assumptions,
          risks:
            parsed.risks && parsed.risks.length > 0
              ? parsed.risks
              : this.estimatorService.generateBaselineFromInput(project).risks,
          aiInsights:
            parsed.aiInsights && parsed.aiInsights.length > 0
              ? parsed.aiInsights
              : this.estimatorService.generateBaselineFromInput(project).aiInsights,
          usedAi: true,
        };
      }
    } catch (err: unknown) {
      const baseline = this.estimatorService.generateBaselineFromInput(project);
      return {
        ...baseline,
        usedAi: false,
        warning:
          err instanceof Error
            ? `AI backend unavailable (${err.message}). Generated formula-based estimate instead.`
            : 'AI backend unavailable. Generated formula-based estimate instead.',
      };
    }

    const baseline = this.estimatorService.generateBaselineFromInput(project);
    return { ...baseline, usedAi: false };
  }

  // ── 2. Conversational Project-Aware AI Assistant ──────────────────────────

  async sendChatMessage(prompt: string, project: ProjectEstimation): Promise<void> {
    const trimmed = prompt.trim();
    if (!trimmed || this.isProcessing()) return;

    let session = this.activeSession();
    if (!session) {
      session = this.createNewSession(project.id, trimmed.slice(0, 36));
    }

    const now = new Date().toISOString();
    const userMsg: EstimatorChatMessage = {
      id: `emsg-u-${Date.now()}`,
      role: 'user',
      content: trimmed,
      timestamp: now,
    };

    this.appendMessage(session.id, userMsg, session.messages.length === 0 ? trimmed.slice(0, 36) : undefined);
    this.isProcessing.set(true);
    this.error.set(null);

    const systemPrompt = `You are the U2Tools Project Estimator AI Assistant (sharing the Work Tracker AI engine).
You have full awareness of the user's current estimation project, PRD context, settings, and feature breakdown.

Respond ONLY with valid JSON in this exact format:
{
  "reply": "Clear, helpful answer, explanation, or summary of proposed changes",
  "changes": [
    {
      "action": "add" | "update" | "remove",
      "featureId": "existing feature id when updating/removing",
      "featureName": "Feature Name",
      "complexity": "Low" | "Medium" | "High",
      "oldManualHours": 16,
      "newManualHours": 20,
      "oldAiHours": 8,
      "newAiHours": 10,
      "adjustmentPercent": 0,
      "reason": "Short reason"
    }
  ],
  "suggestedInsights": [],
  "suggestedMode": null
}

Rules:
- If the user is only asking a question (e.g., why auth takes 16h, missing requirements, comparing Manual vs Codex), return "changes": [].
- If the user asks to add/remove/adjust features, change effort, or switch mode, populate "changes" and/or "suggestedMode" ("manual" or "ai-agent") so the UI can ask the user to Accept or Reject before modifying anything.
- Return ONLY valid JSON.`;

    const contextPrompt = this.buildProjectContextPrompt(project, trimmed);
    const history: ChatMessage[] = (this.activeSession()?.messages ?? [])
      .slice(-7, -1)
      .map((m) => ({
        id: m.id,
        role: m.role,
        content: m.content,
        timestamp: m.timestamp,
      }));

    try {
      const aiResult = await this.sharedAi.sendPromptWithSystemInstructions(
        contextPrompt,
        history,
        systemPrompt,
      );

      const parsed = this.extractJsonObject<AiChatStructuredResponse>(aiResult.text);
      const replyText = parsed?.reply?.trim() || aiResult.text.trim() || 'No response received.';
      const changes = Array.isArray(parsed?.changes) ? parsed.changes : [];
      const suggestedMode =
        parsed?.suggestedMode === 'manual' || parsed?.suggestedMode === 'ai-agent'
          ? parsed.suggestedMode
          : undefined;

      const proposal: AiEstimationProposal | undefined =
        changes.length > 0 || suggestedMode
          ? {
              id: `prop-${Date.now()}`,
              summary: replyText,
              changes,
              suggestedInsights: parsed?.suggestedInsights,
              suggestedAssumptions: parsed?.suggestedAssumptions,
              suggestedMode,
              status: 'pending',
            }
          : undefined;

      const assistantMsg: EstimatorChatMessage = {
        id: `emsg-a-${Date.now() + 1}`,
        role: 'assistant',
        content: replyText,
        timestamp: new Date().toISOString(),
        tokens: aiResult.totalTokens ?? aiResult.completionTokens,
        tokensUnavailable: aiResult.tokensUnavailable,
        proposal,
      };

      this.appendMessage(session.id, assistantMsg, undefined, aiResult.totalTokens ?? 0);
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Unable to reach AI service.';
      this.error.set(msg);
      this.appendMessage(session.id, {
        id: `emsg-err-${Date.now() + 1}`,
        role: 'assistant',
        content: `Could not reach the configured AI service: ${msg}`,
        timestamp: new Date().toISOString(),
        isError: true,
      });
    } finally {
      this.isProcessing.set(false);
    }
  }

  markProposalStatus(sessionId: string, proposalId: string, status: 'accepted' | 'rejected'): void {
    this.sessions.update((list) =>
      list.map((s) =>
        s.id === sessionId
          ? {
              ...s,
              messages: s.messages.map((m) =>
                m.proposal && m.proposal.id === proposalId
                  ? { ...m, proposal: { ...m.proposal, status } }
                  : m,
              ),
            }
          : s,
      ),
    );
    this.persistSessions();
  }

  // ── Helpers ───────────────────────────────────────────────────────────────

  private buildProjectContextPrompt(project: ProjectEstimation, userRequest: string): string {
    const totals = this.estimatorService.calculateProjectTotals(project);
    const docsSummary = project.documents
      .map((d) => `Document: ${d.name}\nExcerpt: ${d.extractedText.slice(0, 3500)}`)
      .join('\n\n');

    const featureLines = project.features
      .map(
        (f, i) =>
          `${i + 1}. [id=${f.id}] ${f.name} | Complexity=${f.complexity} | Manual=${f.manualHours}h | AI=${f.aiHours}h | Adj=${f.adjustmentPercent}% | Reason=${f.reason}`,
      )
      .join('\n');

    return [
      `User Request: ${userRequest}`,
      '',
      `Project: ${project.projectName}`,
      `Mode: ${project.settings.developmentMode} (Agent: ${project.settings.aiCodingAgent}, Experience: ${project.settings.aiExperienceLevel}, Supervision: ${project.settings.supervisionLevel})`,
      `Settings: Type=${project.settings.projectType}, Complexity=${project.settings.projectComplexity}, Team=${project.settings.teamSize}, Sprint=${project.settings.sprintLengthWeeks}w, Hours/Day=${project.settings.workingHoursPerDay}, Buffer=${project.settings.bufferPercent}%`,
      `Totals: Manual=${totals.manualHours}h (${totals.manualDays}d), AI=${totals.aiHours}h (${totals.aiDays}d), Time Saved=${totals.timeSavedPercent}%`,
      '',
      project.projectNotes ? `Project Notes:\n${project.projectNotes.slice(0, 4000)}` : '',
      docsSummary ? `\nUploaded PRD Context:\n${docsSummary}` : '',
      featureLines ? `\nCurrent Feature Breakdown:\n${featureLines}` : '\nCurrent Feature Breakdown: (none yet)',
    ]
      .filter(Boolean)
      .join('\n');
  }

  private extractJsonObject<T>(rawText: string): T | null {
    const cleaned = rawText
      .replace(/^```(?:json)?\s*/i, '')
      .replace(/\s*```$/i, '')
      .trim();
    try {
      return JSON.parse(cleaned) as T;
    } catch {
      const match = cleaned.match(/\{[\s\S]*\}/);
      if (match) {
        try {
          return JSON.parse(match[0]) as T;
        } catch {
          return null;
        }
      }
      return null;
    }
  }

  private appendMessage(
    sessionId: string,
    msg: EstimatorChatMessage,
    newTitle?: string,
    addedTokens = 0,
  ): void {
    const now = new Date().toISOString();
    this.sessions.update((list) =>
      list.map((s) =>
        s.id === sessionId
          ? {
              ...s,
              title: newTitle ?? s.title,
              updatedAt: now,
              totalTokens: s.totalTokens + addedTokens,
              messages: [...s.messages, msg],
            }
          : s,
      ),
    );
    this.persistSessions();
  }

  private loadSessions(): EstimatorChatSession[] {
    if (typeof window === 'undefined') return [];
    try {
      const raw = localStorage.getItem(ESTIMATOR_CHAT_STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw) as EstimatorChatSession[];
        if (Array.isArray(parsed)) return parsed;
      }
    } catch {
      // ignore
    }
    return [];
  }

  private persistSessions(): void {
    if (typeof window === 'undefined') return;
    try {
      localStorage.setItem(ESTIMATOR_CHAT_STORAGE_KEY, JSON.stringify(this.sessions()));
    } catch {
      // ignore
    }
  }
}
