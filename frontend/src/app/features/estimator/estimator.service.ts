import { Injectable, computed, signal } from '@angular/core';
import { BehaviorSubject } from 'rxjs';
import * as XLSX from 'xlsx';
import {
  ComplexityLevel,
  EffortSubTasks,
  EstimationSettings,
  EstimationTotals,
  FeatureEstimate,
  FeatureTechnicalProfile,
  FormulaConfiguration,
  ProjectEstimation,
  ProjectTemplate,
} from './models/estimator.models';
import { PROJECT_TEMPLATES } from './services/estimator-templates.data';

// ── Preserved Legacy Interfaces (backward compatibility) ────────────────────
export interface EffortBreakdown {
  ui: number;
  api: number;
  testing: number;
}

export interface FormulaWeights {
  uiSimple: EffortBreakdown;
  uiMedium: EffortBreakdown;
  uiComplex: EffortBreakdown;
  screens1: EffortBreakdown;
  screens2: EffortBreakdown;
  screens5: EffortBreakdown;
  api1_5: EffortBreakdown;
  api6_10: EffortBreakdown;
  api10Plus: EffortBreakdown;
  logicLow: EffortBreakdown;
  logicMedium: EffortBreakdown;
  logicHigh: EffortBreakdown;
  reusabilityYes: EffortBreakdown;
  dataSimple: EffortBreakdown;
  dataTable: EffortBreakdown;
  dataComplex: EffortBreakdown;
  thirdPartyYes: EffortBreakdown;
  fileUploadYes: EffortBreakdown;
  rbacYes: EffortBreakdown;
  valLow: EffortBreakdown;
  valMedium: EffortBreakdown;
  valHigh: EffortBreakdown;
  perfYes: EffortBreakdown;
  secYes: EffortBreakdown;
}

export interface EstimationInputs {
  featureName: string;
  uiComplexity: 'Simple' | 'Medium' | 'Complex';
  screens: '1' | '2' | '5';
  apiCount: '1-5' | '6-10' | '10+';
  businessLogic: 'Low' | 'Medium' | 'High';
  reusability: 'Yes' | 'No';
  dataHandling: 'Simple' | 'Table' | 'Complex Forms';
  thirdParty: 'Yes' | 'No';
  fileUpload: 'Yes' | 'No';
  rbac: 'Yes' | 'No';
  validation: 'Low' | 'Medium' | 'High';
  performance: 'Yes' | 'No';
  security: 'Yes' | 'No';
}

export interface EstimationResult {
  inputs: EstimationInputs;
  breakdown: EffortBreakdown;
  totalHours: number;
  totalDays: number;
}

const STORAGE_PROJECTS_KEY = 'u2app.estimator.projects.v2';
const STORAGE_ACTIVE_PROJECT_KEY = 'u2app.estimator.activeProjectId.v2';
const STORAGE_FORMULA_CONFIG_KEY = 'u2app.estimator.formulaConfig.v2';

export const DEFAULT_FORMULA_CONFIG: FormulaConfiguration = {
  baseComplexityHours: { Low: 6, Medium: 12, High: 22 },
  hoursPerScreen: 2.5,
  hoursPerApi: 2,
  businessLogicHours: { Low: 2, Medium: 5, High: 10 },
  testingRatio: 0.22,
  codeReviewRatio: 0.1,
  integrationHours: 5,
  fileUploadHours: 4,
  rbacHours: 5,
  securityHours: 4,
  performanceHours: 4,
  reportingHours: 5,
  deploymentBaseHours: 4,
  manualMultiplier: 1.0,
  aiAgentMultipliers: {
    'OpenAI Codex': 0.56,
    'Claude Code': 0.54,
    'GitHub Copilot': 0.65,
    'Cursor / Custom Agent': 0.58,
  },
  aiExperienceMultipliers: {
    Beginner: 1.18,
    Intermediate: 1.0,
    Expert: 0.88,
  },
  supervisionMultipliers: {
    'High Supervision': 1.15,
    Balanced: 1.0,
    'Autonomous Review': 0.9,
  },
  aiPromptPrepRatio: 0.14,
  aiHumanReviewRatio: 0.26,
  aiTestingRatio: 0.24,
  defaultBufferPercent: 10,
};

export const DEFAULT_ESTIMATION_SETTINGS: EstimationSettings = {
  developmentMode: 'ai-agent',
  compareModes: true,
  aiCodingAgent: 'OpenAI Codex',
  aiExperienceLevel: 'Intermediate',
  supervisionLevel: 'Balanced',
  projectType: 'Web Application',
  projectComplexity: 'Medium',
  teamSize: 1,
  sprintLengthWeeks: 2,
  workingHoursPerDay: 8,
  bufferPercent: 10,
  testingAdjustmentPercent: 0,
  reviewAdjustmentPercent: 0,
  deploymentAdjustmentPercent: 0,
};

@Injectable({ providedIn: 'root' })
export class EstimatorService {
  // ── Preserved Legacy State ────────────────────────────────────────────────
  private defaultWeights: FormulaWeights = {
    uiSimple: { ui: 4, api: 0, testing: 1 },
    uiMedium: { ui: 12, api: 0, testing: 3 },
    uiComplex: { ui: 24, api: 0, testing: 6 },
    screens1: { ui: 4, api: 0, testing: 1 },
    screens2: { ui: 8, api: 0, testing: 2 },
    screens5: { ui: 20, api: 0, testing: 5 },
    api1_5: { ui: 2, api: 16, testing: 6 },
    api6_10: { ui: 4, api: 32, testing: 12 },
    api10Plus: { ui: 8, api: 64, testing: 20 },
    logicLow: { ui: 0, api: 8, testing: 2 },
    logicMedium: { ui: 0, api: 24, testing: 6 },
    logicHigh: { ui: 0, api: 48, testing: 12 },
    reusabilityYes: { ui: 8, api: 8, testing: 4 },
    dataSimple: { ui: 2, api: 2, testing: 1 },
    dataTable: { ui: 8, api: 6, testing: 4 },
    dataComplex: { ui: 16, api: 12, testing: 8 },
    thirdPartyYes: { ui: 4, api: 24, testing: 8 },
    fileUploadYes: { ui: 6, api: 8, testing: 4 },
    rbacYes: { ui: 8, api: 16, testing: 8 },
    valLow: { ui: 2, api: 2, testing: 2 },
    valMedium: { ui: 6, api: 6, testing: 4 },
    valHigh: { ui: 12, api: 12, testing: 8 },
    perfYes: { ui: 4, api: 16, testing: 8 },
    secYes: { ui: 2, api: 24, testing: 12 },
  };

  private weightsSubject = new BehaviorSubject<FormulaWeights>(this.defaultWeights);
  public weights$ = this.weightsSubject.asObservable();

  private historySubject = new BehaviorSubject<EstimationResult[]>([]);
  public history$ = this.historySubject.asObservable();

  // ── New AI-Powered Project Estimator Signals ──────────────────────────────
  readonly templates: ProjectTemplate[] = PROJECT_TEMPLATES;
  readonly formulaConfig = signal<FormulaConfiguration>(this.loadFormulaConfig());
  readonly projects = signal<ProjectEstimation[]>([]);
  readonly activeProjectId = signal<string>('');

  readonly activeProject = computed<ProjectEstimation>(() => {
    const id = this.activeProjectId();
    const list = this.projects();
    return list.find((p) => p.id === id) ?? list[0] ?? this.createDefaultStarterProject();
  });

  readonly activeTotals = computed<EstimationTotals>(() =>
    this.calculateProjectTotals(this.activeProject()),
  );

  constructor() {
    this.loadProjects();
  }

  // ── Legacy Methods (preserved) ────────────────────────────────────────────
  updateWeights(newWeights: FormulaWeights): void {
    this.weightsSubject.next({ ...newWeights });
  }

  resetWeights(): void {
    this.weightsSubject.next({ ...this.defaultWeights });
  }

  calculateEstimation(inputs: EstimationInputs): EstimationResult {
    const w = this.weightsSubject.value;
    let ui = 0;
    let api = 0;
    let testing = 0;

    const add = (b: EffortBreakdown) => {
      ui += b.ui;
      api += b.api;
      testing += b.testing;
    };

    if (inputs.uiComplexity === 'Simple') add(w.uiSimple);
    else if (inputs.uiComplexity === 'Medium') add(w.uiMedium);
    else if (inputs.uiComplexity === 'Complex') add(w.uiComplex);

    if (inputs.screens === '1') add(w.screens1);
    else if (inputs.screens === '2') add(w.screens2);
    else if (inputs.screens === '5') add(w.screens5);

    if (inputs.apiCount === '1-5') add(w.api1_5);
    else if (inputs.apiCount === '6-10') add(w.api6_10);
    else if (inputs.apiCount === '10+') add(w.api10Plus);

    if (inputs.businessLogic === 'Low') add(w.logicLow);
    else if (inputs.businessLogic === 'Medium') add(w.logicMedium);
    else if (inputs.businessLogic === 'High') add(w.logicHigh);

    if (inputs.reusability === 'Yes') add(w.reusabilityYes);
    if (inputs.dataHandling === 'Simple') add(w.dataSimple);
    else if (inputs.dataHandling === 'Table') add(w.dataTable);
    else if (inputs.dataHandling === 'Complex Forms') add(w.dataComplex);

    if (inputs.thirdParty === 'Yes') add(w.thirdPartyYes);
    if (inputs.fileUpload === 'Yes') add(w.fileUploadYes);
    if (inputs.rbac === 'Yes') add(w.rbacYes);

    if (inputs.validation === 'Low') add(w.valLow);
    else if (inputs.validation === 'Medium') add(w.valMedium);
    else if (inputs.validation === 'High') add(w.valHigh);

    if (inputs.performance === 'Yes') add(w.perfYes);
    if (inputs.security === 'Yes') add(w.secYes);

    const totalHours = ui + api + testing;
    const totalDays = parseFloat((totalHours / 8).toFixed(1));
    const result: EstimationResult = { inputs, breakdown: { ui, api, testing }, totalHours, totalDays };
    this.historySubject.next([...this.historySubject.value, result]);
    return result;
  }

  exportToExcel(): void {
    this.exportProjectExcelReport(this.activeProject());
  }

  // ── Formula Configuration ─────────────────────────────────────────────────

  saveFormulaConfig(next: FormulaConfiguration): void {
    this.formulaConfig.set(structuredClone(next));
    if (typeof window !== 'undefined') {
      try {
        localStorage.setItem(STORAGE_FORMULA_CONFIG_KEY, JSON.stringify(next));
      } catch {
        // Ignore quota errors
      }
    }
  }

  resetFormulaConfig(): void {
    this.saveFormulaConfig(structuredClone(DEFAULT_FORMULA_CONFIG));
  }

  // ── Distinct Manual Developer & AI Agent Developer Formula Engines ────────

  computeFeatureEffort(
    name: string,
    complexity: ComplexityLevel,
    reason: string,
    profilePatch: Partial<FeatureTechnicalProfile>,
    settings: EstimationSettings,
    existingId?: string,
    adjustmentPercent = 0,
    notes = '',
  ): FeatureEstimate {
    const cfg = this.formulaConfig();
    const profile: FeatureTechnicalProfile = {
      screens: profilePatch.screens ?? (complexity === 'High' ? 3 : complexity === 'Medium' ? 2 : 1),
      apiCount: profilePatch.apiCount ?? (complexity === 'High' ? 6 : complexity === 'Medium' ? 3 : 1),
      hasThirdParty: profilePatch.hasThirdParty ?? false,
      hasFileUpload: profilePatch.hasFileUpload ?? false,
      hasRbac: profilePatch.hasRbac ?? false,
      hasReporting: profilePatch.hasReporting ?? false,
      hasHighSecurity: profilePatch.hasHighSecurity ?? false,
      hasPerformanceReq: profilePatch.hasPerformanceReq ?? false,
      reusableComponents: profilePatch.reusableComponents ?? false,
    };

    const projectComplexityFactor =
      settings.projectComplexity === 'High'
        ? 1.15
        : settings.projectComplexity === 'Low'
          ? 0.9
          : 1.0;

    // 1. Manual Developer Engine (task-by-task)
    const manualUi = this.roundHalf(
      (cfg.baseComplexityHours[complexity] * 0.25 + profile.screens * cfg.hoursPerScreen) *
        (profile.reusableComponents ? 0.88 : 1.0),
    );
    const manualLogic = this.roundHalf(
      cfg.businessLogicHours[complexity] +
        (profile.hasRbac ? cfg.rbacHours * 0.6 : 0) +
        (profile.hasReporting ? cfg.reportingHours * 0.6 : 0),
    );
    const manualApi = this.roundHalf(
      profile.apiCount * cfg.hoursPerApi +
        (profile.hasThirdParty ? cfg.integrationHours : 0) +
        (profile.hasFileUpload ? cfg.fileUploadHours : 0),
    );
    const manualValidation = this.roundHalf(
      (complexity === 'High' ? 4 : complexity === 'Medium' ? 2.5 : 1.5) +
        (profile.hasHighSecurity ? cfg.securityHours * 0.6 : 0) +
        (profile.hasPerformanceReq ? cfg.performanceHours * 0.5 : 0),
    );
    const manualSubtotal = manualUi + manualLogic + manualApi + manualValidation;
    const manualTesting = this.roundHalf(
      manualSubtotal *
        (cfg.testingRatio + cfg.codeReviewRatio * 0.5) *
        (1 + settings.testingAdjustmentPercent / 100),
    );

    const manualScale = cfg.manualMultiplier * projectComplexityFactor;
    const manualBreakdown: EffortSubTasks = {
      uiOrPrompt: this.roundHalf(manualUi * manualScale),
      businessLogicOrGeneration: this.roundHalf(manualLogic * manualScale),
      apiOrReview: this.roundHalf(manualApi * manualScale),
      validationOrIntegration: this.roundHalf(manualValidation * manualScale),
      testing: this.roundHalf(manualTesting * manualScale),
    };
    const manualHours = Math.max(
      2,
      Math.round(
        manualBreakdown.uiOrPrompt +
          manualBreakdown.businessLogicOrGeneration +
          manualBreakdown.apiOrReview +
          manualBreakdown.validationOrIntegration +
          manualBreakdown.testing,
      ),
    );

    // 2. AI Agent Developer Engine (independent formula: prompt prep + AI generation + human review + integration + testing)
    const agentFactor = cfg.aiAgentMultipliers[settings.aiCodingAgent] ?? 0.56;
    const expFactor = cfg.aiExperienceMultipliers[settings.aiExperienceLevel] ?? 1.0;
    const supFactor = cfg.supervisionMultipliers[settings.supervisionLevel] ?? 1.0;

    // Complex business logic, security & third-party integrations benefit less from AI codegen and need more human review
    const highHumanComplexityOverhead =
      (complexity === 'High' ? 1.12 : 1.0) *
      (profile.hasHighSecurity || profile.hasThirdParty ? 1.08 : 1.0);

    const aiPromptPrep = this.roundHalf(
      Math.max(1, (cfg.baseComplexityHours[complexity] * cfg.aiPromptPrepRatio + profile.screens * 0.35) * expFactor),
    );
    const aiCodeGen = this.roundHalf(
      Math.max(
        1,
        (manualUi * 0.32 + manualLogic * 0.38 + manualApi * 0.35) * agentFactor * expFactor,
      ),
    );
    const aiHumanReview = this.roundHalf(
      Math.max(
        1,
        (manualSubtotal * cfg.aiHumanReviewRatio) *
          supFactor *
          highHumanComplexityOverhead *
          (1 + settings.reviewAdjustmentPercent / 100),
      ),
    );
    const aiIntegrationVal = this.roundHalf(
      Math.max(
        0.5,
        (profile.apiCount * 0.45 +
          (profile.hasThirdParty ? 2.5 : 0) +
          (profile.hasHighSecurity ? 2 : 0) +
          (profile.hasFileUpload ? 1.5 : 0)) *
          supFactor,
      ),
    );
    const aiTesting = this.roundHalf(
      Math.max(
        1,
        (aiPromptPrep + aiCodeGen + aiHumanReview + aiIntegrationVal) *
          cfg.aiTestingRatio *
          (1 + settings.testingAdjustmentPercent / 100),
      ),
    );

    const aiBreakdown: EffortSubTasks = {
      uiOrPrompt: this.roundHalf(aiPromptPrep * projectComplexityFactor),
      businessLogicOrGeneration: this.roundHalf(aiCodeGen * projectComplexityFactor),
      apiOrReview: this.roundHalf(aiHumanReview * projectComplexityFactor),
      validationOrIntegration: this.roundHalf(aiIntegrationVal * projectComplexityFactor),
      testing: this.roundHalf(aiTesting * projectComplexityFactor),
    };
    const aiHours = Math.max(
      1,
      Math.round(
        aiBreakdown.uiOrPrompt +
          aiBreakdown.businessLogicOrGeneration +
          aiBreakdown.apiOrReview +
          aiBreakdown.validationOrIntegration +
          aiBreakdown.testing,
      ),
    );

    return {
      id: existingId ?? `feat-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      name,
      complexity,
      manualHours,
      aiHours,
      originalManualHours: manualHours,
      originalAiHours: aiHours,
      adjustmentPercent,
      reason,
      notes,
      manualBreakdown,
      aiBreakdown,
      profile,
    };
  }

  getFeatureFinalHours(feature: FeatureEstimate, mode: EstimationSettings['developmentMode']): number {
    const base = mode === 'ai-agent' ? feature.aiHours : feature.manualHours;
    return this.roundOne(Math.max(0.5, base * (1 + feature.adjustmentPercent / 100)));
  }

  calculateProjectTotals(project: ProjectEstimation): EstimationTotals {
    const cfg = this.formulaConfig();
    const s = project.settings;
    const hoursPerDay = Math.max(1, s.workingHoursPerDay || 8);
    const team = Math.max(1, s.teamSize || 1);

    let manualHours = 0;
    let aiHours = 0;
    let originalManualHours = 0;
    let originalAiHours = 0;
    let adjustedFeatureSum = 0;

    for (const f of project.features) {
      manualHours += f.manualHours;
      aiHours += f.aiHours;
      originalManualHours += f.originalManualHours;
      originalAiHours += f.originalAiHours;
      adjustedFeatureSum += this.getFeatureFinalHours(f, s.developmentMode);
    }

    const deploymentHours =
      project.features.length > 0
        ? this.roundOne(cfg.deploymentBaseHours * (1 + s.deploymentAdjustmentPercent / 100))
        : 0;
    const bufferHours = this.roundOne((adjustedFeatureSum + deploymentHours) * (s.bufferPercent / 100));
    const finalAdjustedHours = this.roundOne(adjustedFeatureSum);

    const timeSavedHours = Math.max(0, this.roundOne(manualHours - aiHours));
    const timeSavedPercent = manualHours > 0 ? Math.round(((manualHours - aiHours) / manualHours) * 100) : 0;

    const toDays = (hrs: number) => this.roundOne(hrs / (hoursPerDay * team));
    const toWeeks = (hrs: number) => this.roundOne(hrs / (hoursPerDay * 5 * team));

    return {
      manualHours: this.roundOne(manualHours),
      aiHours: this.roundOne(aiHours),
      originalManualHours: this.roundOne(originalManualHours),
      originalAiHours: this.roundOne(originalAiHours),
      finalAdjustedHours,
      manualDays: toDays(manualHours),
      manualWeeks: toWeeks(manualHours),
      aiDays: toDays(aiHours),
      aiWeeks: toWeeks(aiHours),
      finalDays: toDays(finalAdjustedHours + bufferHours),
      finalWeeks: toWeeks(finalAdjustedHours + bufferHours),
      timeSavedHours,
      timeSavedPercent,
      bufferHours,
      deploymentHours,
    };
  }

  /**
   * Deterministic fallback / baseline feature extractor from PRD text + project notes
   * when generating an estimation or when AI backend is offline.
   */
  generateBaselineFromInput(project: ProjectEstimation): {
    features: FeatureEstimate[];
    assumptions: string[];
    risks: string[];
    aiInsights: string[];
  } {
    const combinedText = [
      project.projectNotes,
      ...project.documents.map((d) => `${d.name}\n${d.extractedText}`),
    ]
      .join('\n')
      .toLowerCase();

    const detected: FeatureEstimate[] = [];
    const addIfMatched = (
      keywords: string[],
      name: string,
      complexity: ComplexityLevel,
      reason: string,
      profile: Partial<FeatureTechnicalProfile>,
    ) => {
      if (keywords.some((kw) => combinedText.includes(kw))) {
        detected.push(
          this.computeFeatureEffort(name, complexity, reason, profile, project.settings),
        );
      }
    };

    addIfMatched(
      ['auth', 'login', 'rbac', 'role', 'sso', 'oauth', 'jwt', 'permission'],
      'User Authentication (Login, RBAC)',
      'Medium',
      'Standard auth with roles and access control',
      { screens: 2, apiCount: 4, hasRbac: true, hasHighSecurity: true },
    );
    addIfMatched(
      ['requirement', 'workflow', 'approval', 'form', 'crud', 'manage'],
      'Requirement & Workflow Management',
      'High',
      'Multiple forms, status tracking and approval workflows',
      { screens: 4, apiCount: 7, hasFileUpload: true, hasRbac: true },
    );
    addIfMatched(
      ['dashboard', 'chart', 'analytic', 'kpi', 'metric', 'tracking'],
      'Project Tracking & Dashboard',
      'Medium',
      'Interactive dashboard, charts and filters',
      { screens: 2, apiCount: 5, hasReporting: true, hasPerformanceReq: true },
    );
    addIfMatched(
      ['email', 'notification', 'alert', 'sms', 'reminder'],
      'Email & Notification Service',
      'Low',
      'Notification templates and delivery integration',
      { screens: 1, apiCount: 2, hasThirdParty: true },
    );
    addIfMatched(
      ['report', 'export', 'excel', 'pdf', 'csv', 'download'],
      'Reports & Export (Excel/PDF)',
      'Medium',
      'Generate and download formatted reports',
      { screens: 1, apiCount: 3, hasReporting: true },
    );
    addIfMatched(
      ['upload', 'document', 'attachment', 'file', 'storage', 'blob'],
      'Document Upload & Storage',
      'Medium',
      'Drag-and-drop upload, validation and file preview',
      { screens: 1, apiCount: 3, hasFileUpload: true },
    );
    addIfMatched(
      ['payment', 'stripe', 'checkout', 'billing', 'invoice', 'cart'],
      'Billing & Payment Integration',
      'High',
      'Payment gateway, webhooks and invoice generation',
      { screens: 2, apiCount: 6, hasThirdParty: true, hasHighSecurity: true },
    );
    addIfMatched(
      ['ai', 'llm', 'rag', 'chat', 'copilot', 'openai', 'agent'],
      'AI Assistant & Prompt Integration',
      'High',
      'Context-aware AI chat, prompt engineering and guardrails',
      { screens: 2, apiCount: 4, hasThirdParty: true, hasPerformanceReq: true },
    );
    addIfMatched(
      ['responsive', 'ui', 'ux', 'theme', 'accessibility', 'mobile'],
      'UI Enhancements & Responsive',
      'Low',
      'Responsive layout and accessibility updates',
      { screens: 2, apiCount: 0, reusableComponents: true },
    );

    const features =
      detected.length >= 2
        ? detected
        : PROJECT_TEMPLATES[0].starterFeatures.map((sf) =>
            this.computeFeatureEffort(sf.name, sf.complexity, sf.reason, sf.profile, project.settings),
          );

    const docNames = project.documents.map((d) => d.name).join(', ');
    const assumptions = [
      docNames
        ? `Estimation is based on uploaded document(s): ${docNames}.`
        : `Estimation is based on provided project notes and ${project.settings.projectType} defaults.`,
      `AI Agent Developer uses ${project.settings.aiCodingAgent} (${project.settings.aiExperienceLevel} level, ${project.settings.supervisionLevel}).`,
      `${project.settings.projectComplexity} project complexity with ${project.settings.teamSize} developer(s) at ${project.settings.workingHoursPerDay} hrs/day.`,
      `Includes ${project.settings.bufferPercent}% buffer for reviews, bug fixes, and deployment.`,
    ];

    const risks = [
      'Unclear third-party API contracts or authentication credentials can add 2–3 days.',
      'Complex approval workflows and RBAC edge cases require thorough human code review.',
      'Scope changes after sprint kickoff will require re-baselining adjusted effort.',
    ];

    const aiInsights = [
      `Use ${project.settings.aiCodingAgent} for boilerplate, CRUD screens, and UI components to save ~40–45% effort.`,
      'Break High-complexity modules into smaller vertical slices with explicit acceptance criteria.',
      'Reuse existing U2Tools shared components, services, and validation patterns where possible.',
      'Allocate extra human supervision for security, RBAC, and third-party integration testing.',
    ];

    return { features, assumptions, risks, aiInsights };
  }

  // ── Project CRUD & Draft/History Persistence ──────────────────────────────

  selectProject(id: string): void {
    if (this.projects().some((p) => p.id === id)) {
      this.activeProjectId.set(id);
      this.persistActiveProjectId();
    }
  }

  createNewProject(name?: string, template?: ProjectTemplate): ProjectEstimation {
    const now = new Date().toISOString();
    const settings: EstimationSettings = {
      ...DEFAULT_ESTIMATION_SETTINGS,
      projectType: template?.projectType ?? 'Web Application',
      projectComplexity: template?.complexity ?? 'Medium',
      bufferPercent: this.formulaConfig().defaultBufferPercent,
    };

    const features = template
      ? template.starterFeatures.map((sf) =>
          this.computeFeatureEffort(sf.name, sf.complexity, sf.reason, sf.profile, settings),
        )
      : [];

    const project: ProjectEstimation = {
      id: `est-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      projectName: name || (template ? `${template.name} Estimate` : `New Estimation ${this.projects().length + 1}`),
      inputMode: template ? 'template' : 'upload',
      documents: [],
      projectNotes: template?.defaultNotes ?? '',
      selectedTemplateId: template?.id ?? null,
      settings,
      features,
      assumptions: [
        `Target project type: ${settings.projectType} (${settings.projectComplexity} complexity).`,
        `Includes ${settings.bufferPercent}% contingency buffer for reviews, fixes, and deployment.`,
      ],
      risks: ['Confirm third-party API specs and access credentials prior to sprint start.'],
      aiInsights: [
        `Leverage ${settings.aiCodingAgent} for boilerplate CRUD and unit test scaffolding.`,
        'Review security, RBAC, and complex business logic manually.',
      ],
      createdAt: now,
      updatedAt: now,
      isDraft: true,
    };

    this.projects.update((list) => [project, ...list]);
    this.activeProjectId.set(project.id);
    this.persistAllProjects();
    return project;
  }

  updateActiveProject(updater: (current: ProjectEstimation) => ProjectEstimation): void {
    const activeId = this.activeProjectId();
    const now = new Date().toISOString();
    this.projects.update((list) =>
      list.map((p) => (p.id === activeId ? { ...updater(p), updatedAt: now } : p)),
    );
    this.persistProjects();
  }

  recalculateActiveFeaturesWithSettings(): void {
    this.updateActiveProject((project) => ({
      ...project,
      features: project.features.map((f) => {
        const recomputed = this.computeFeatureEffort(
          f.name,
          f.complexity,
          f.reason,
          f.profile,
          project.settings,
          f.id,
          f.adjustmentPercent,
          f.notes,
        );
        return {
          ...recomputed,
          originalManualHours: f.originalManualHours,
          originalAiHours: f.originalAiHours,
        };
      }),
    }));
  }

  duplicateProject(id: string): ProjectEstimation | null {
    const source = this.projects().find((p) => p.id === id);
    if (!source) return null;
    const now = new Date().toISOString();
    const copy: ProjectEstimation = {
      ...structuredClone(source),
      id: `est-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      projectName: `${source.projectName} (Copy)`,
      createdAt: now,
      updatedAt: now,
      isDraft: true,
    };
    this.projects.update((list) => [copy, ...list]);
    this.activeProjectId.set(copy.id);
    this.persistAllProjects();
    return copy;
  }

  deleteProject(id: string): void {
    const remaining = this.projects().filter((p) => p.id !== id);
    if (remaining.length === 0) {
      const starter = this.createDefaultStarterProject();
      this.projects.set([starter]);
      this.activeProjectId.set(starter.id);
    } else {
      this.projects.set(remaining);
      if (this.activeProjectId() === id) {
        this.activeProjectId.set(remaining[0].id);
      }
    }
    this.persistAllProjects();
  }

  // ── 3-Sheet Excel Export ──────────────────────────────────────────────────

  exportProjectExcelReport(project: ProjectEstimation): void {
    const totals = this.calculateProjectTotals(project);
    const wb = XLSX.utils.book_new();

    // Sheet 1: Project Summary
    const summaryRows = [
      { Metric: 'Project Name', Value: project.projectName },
      { Metric: 'Project Type', Value: project.settings.projectType },
      { Metric: 'Project Complexity', Value: project.settings.projectComplexity },
      {
        Metric: 'Selected Development Mode',
        Value:
          project.settings.developmentMode === 'ai-agent'
            ? `AI Agent Developer (${project.settings.aiCodingAgent})`
            : 'Manual Developer',
      },
      { Metric: 'AI Experience Level', Value: project.settings.aiExperienceLevel },
      { Metric: 'Developer Supervision Level', Value: project.settings.supervisionLevel },
      { Metric: 'Team Size', Value: `${project.settings.teamSize} Developer(s)` },
      { Metric: 'Sprint Length', Value: `${project.settings.sprintLengthWeeks} Week(s)` },
      { Metric: 'Working Hours / Day', Value: project.settings.workingHoursPerDay },
      { Metric: 'Buffer Percentage', Value: `${project.settings.bufferPercent}%` },
      { Metric: 'Manual Estimated Effort (Hours)', Value: totals.manualHours },
      { Metric: 'Manual Estimated Days', Value: totals.manualDays },
      { Metric: 'Manual Estimated Weeks', Value: totals.manualWeeks },
      { Metric: 'AI Agent Estimated Effort (Hours)', Value: totals.aiHours },
      { Metric: 'AI Agent Estimated Days', Value: totals.aiDays },
      { Metric: 'AI Agent Estimated Weeks', Value: totals.aiWeeks },
      { Metric: 'Time Saved (Hours)', Value: totals.timeSavedHours },
      { Metric: 'Time Saved (%)', Value: `${totals.timeSavedPercent}%` },
      { Metric: 'Final Adjusted Effort (Hours)', Value: totals.finalAdjustedHours },
      { Metric: 'Buffer Hours', Value: totals.bufferHours },
      { Metric: 'Total With Buffer (Hours)', Value: this.roundOne(totals.finalAdjustedHours + totals.bufferHours) },
      { Metric: 'Generated On', Value: new Date(project.updatedAt).toLocaleString() },
    ];
    const wsSummary = XLSX.utils.json_to_sheet(summaryRows);
    wsSummary['!cols'] = [{ wch: 34 }, { wch: 42 }];
    XLSX.utils.book_append_sheet(wb, wsSummary, 'Project Summary');

    // Sheet 2: Estimation Breakdown
    const breakdownRows = project.features.map((f, idx) => ({
      '#': idx + 1,
      'Feature / Module': f.name,
      Complexity: f.complexity,
      'Manual Hours': f.manualHours,
      'Original Manual Hours': f.originalManualHours,
      'AI Agent Hours': f.aiHours,
      'Original AI Hours': f.originalAiHours,
      'Adjustment (%)': `${f.adjustmentPercent > 0 ? '+' : ''}${f.adjustmentPercent}%`,
      'Final Effort (Hours)': this.getFeatureFinalHours(f, project.settings.developmentMode),
      'Reason for Estimation': f.reason,
      Notes: f.notes || '',
    }));
    breakdownRows.push({
      '#': project.features.length + 1,
      'Feature / Module': 'TOTAL',
      Complexity: project.settings.projectComplexity,
      'Manual Hours': totals.manualHours,
      'Original Manual Hours': totals.originalManualHours,
      'AI Agent Hours': totals.aiHours,
      'Original AI Hours': totals.originalAiHours,
      'Adjustment (%)': `${project.settings.bufferPercent}% buffer`,
      'Final Effort (Hours)': totals.finalAdjustedHours,
      'Reason for Estimation': `${totals.timeSavedPercent}% time saved with AI Agent mode`,
      Notes: '',
    });
    const wsBreakdown = XLSX.utils.json_to_sheet(breakdownRows);
    wsBreakdown['!cols'] = [
      { wch: 5 },
      { wch: 32 },
      { wch: 12 },
      { wch: 14 },
      { wch: 18 },
      { wch: 14 },
      { wch: 16 },
      { wch: 15 },
      { wch: 18 },
      { wch: 38 },
      { wch: 24 },
    ];
    XLSX.utils.book_append_sheet(wb, wsBreakdown, 'Estimation Breakdown');

    // Sheet 3: Assumptions and Risks
    const maxRows = Math.max(project.assumptions.length, project.risks.length, project.aiInsights.length, 1);
    const assumptionRows = Array.from({ length: maxRows }, (_, idx) => ({
      '#': idx + 1,
      'Estimation Assumptions': project.assumptions[idx] ?? '',
      'Identified Risks': project.risks[idx] ?? '',
      'AI Insights & Recommendations': project.aiInsights[idx] ?? '',
    }));
    const wsAssumptions = XLSX.utils.json_to_sheet(assumptionRows);
    wsAssumptions['!cols'] = [{ wch: 5 }, { wch: 44 }, { wch: 44 }, { wch: 46 }];
    XLSX.utils.book_append_sheet(wb, wsAssumptions, 'Assumptions and Risks');

    const safeFileName = (project.projectName || 'Project_Estimation')
      .replace(/[^a-zA-Z0-9_-]+/g, '_')
      .replace(/^_+|_+$/g, '');
    XLSX.writeFile(wb, `${safeFileName}_Report.xlsx`);
  }

  // ── Internal Helpers ──────────────────────────────────────────────────────

  private createDefaultStarterProject(): ProjectEstimation {
    const now = new Date().toISOString();
    const settings: EstimationSettings = { ...DEFAULT_ESTIMATION_SETTINGS };
    const starterFeatures: FeatureEstimate[] = [
      this.buildSeededFeature(
        'User Authentication (Login, RBAC)',
        'Medium',
        16,
        8,
        0,
        'Standard auth with roles and access',
        { screens: 2, apiCount: 4, hasRbac: true, hasHighSecurity: true },
        { uiOrPrompt: 3, businessLogicOrGeneration: 5, apiOrReview: 3, validationOrIntegration: 2, testing: 3 },
        { uiOrPrompt: 1, businessLogicOrGeneration: 2, apiOrReview: 2, validationOrIntegration: 1, testing: 2 },
      ),
      this.buildSeededFeature(
        'Requirement Management',
        'High',
        32,
        18,
        -10,
        'Multiple forms, status and approvals',
        { screens: 4, apiCount: 7, hasFileUpload: true, hasRbac: true },
        { uiOrPrompt: 8, businessLogicOrGeneration: 10, apiOrReview: 6, validationOrIntegration: 4, testing: 4 },
        { uiOrPrompt: 2.5, businessLogicOrGeneration: 5, apiOrReview: 5, validationOrIntegration: 2.5, testing: 3 },
      ),
      this.buildSeededFeature(
        'Project Tracking & Dashboard',
        'Medium',
        24,
        14,
        0,
        'Dashboard, charts and filters',
        { screens: 2, apiCount: 5, hasReporting: true, hasPerformanceReq: true },
        { uiOrPrompt: 7, businessLogicOrGeneration: 6, apiOrReview: 5, validationOrIntegration: 2, testing: 4 },
        { uiOrPrompt: 2, businessLogicOrGeneration: 4, apiOrReview: 3.5, validationOrIntegration: 2, testing: 2.5 },
      ),
      this.buildSeededFeature(
        'Email Notifications',
        'Low',
        8,
        4,
        10,
        'Email templates and integration',
        { screens: 1, apiCount: 2, hasThirdParty: true },
        { uiOrPrompt: 1.5, businessLogicOrGeneration: 2, apiOrReview: 2.5, validationOrIntegration: 1, testing: 1 },
        { uiOrPrompt: 0.5, businessLogicOrGeneration: 1, apiOrReview: 1, validationOrIntegration: 0.5, testing: 1 },
      ),
      this.buildSeededFeature(
        'Reports & Export (Excel/PDF)',
        'Medium',
        16,
        10,
        0,
        'Generate and download reports',
        { screens: 1, apiCount: 3, hasReporting: true },
        { uiOrPrompt: 3, businessLogicOrGeneration: 5, apiOrReview: 4, validationOrIntegration: 1.5, testing: 2.5 },
        { uiOrPrompt: 1.5, businessLogicOrGeneration: 3, apiOrReview: 2.5, validationOrIntegration: 1, testing: 2 },
      ),
      this.buildSeededFeature(
        'UI Enhancements & Responsive',
        'Low',
        12,
        6,
        0,
        'Responsive and accessibility updates',
        { screens: 2, apiCount: 0, reusableComponents: true },
        { uiOrPrompt: 6, businessLogicOrGeneration: 2, apiOrReview: 1, validationOrIntegration: 1, testing: 2 },
        { uiOrPrompt: 1, businessLogicOrGeneration: 2, apiOrReview: 1.5, validationOrIntegration: 0.5, testing: 1 },
      ),
    ];

    return {
      id: 'est-default-compliance',
      projectName: 'Compliance Management Portal',
      inputMode: 'upload',
      documents: [
        {
          id: 'doc-sample-prd',
          name: 'Compliance_PRD_v1.2.pdf',
          size: 2936012,
          extension: 'pdf',
          uploadedAt: 'Sample PRD',
          extractedText:
            'Compliance Management Portal PRD v1.2: Includes User Authentication (Login, RBAC), Requirement Management with multi-step approval workflows, Project Tracking Dashboard with KPI charts and filters, Email Notifications, Excel/PDF Reports Export, and responsive UI enhancements.',
          extractionStatus: 'ready',
        },
      ],
      projectNotes:
        'Enterprise web portal for compliance requirement tracking, approval workflows, role-based access control, interactive KPI dashboard, automated email notifications, and Excel/PDF report exports.',
      selectedTemplateId: 'tpl-angular-web',
      settings,
      features: starterFeatures,
      assumptions: [
        'Estimation is based on the uploaded PRD (Compliance_PRD_v1.2.pdf).',
        'AI Agent Developer uses Codex / Claude / Copilot for faster implementation.',
        'Medium project complexity with standard integrations.',
        'Includes 10% buffer for reviews, fixes and deployment.',
      ],
      risks: [
        'Approval workflow edge cases in Requirement Management may require additional QA cycles.',
        'Third-party SMTP/email service credentials and rate limits need early validation.',
      ],
      aiInsights: [
        'Use AI agents for boilerplate, CRUD and UI components to save ~40–50% time.',
        'Break large modules (Requirement Management) into smaller tasks.',
        'Reuse existing components and templates where possible.',
        'Consider a 2–3 day spike for any third-party integrations.',
      ],
      createdAt: now,
      updatedAt: now,
      isDraft: false,
    };
  }

  private buildSeededFeature(
    name: string,
    complexity: ComplexityLevel,
    manualHours: number,
    aiHours: number,
    adjustmentPercent: number,
    reason: string,
    profilePatch: Partial<FeatureTechnicalProfile>,
    manualBreakdown: EffortSubTasks,
    aiBreakdown: EffortSubTasks,
  ): FeatureEstimate {
    return {
      id: `feat-seed-${name.toLowerCase().replace(/[^a-z0-9]+/g, '-')}`,
      name,
      complexity,
      manualHours,
      aiHours,
      originalManualHours: manualHours,
      originalAiHours: aiHours,
      adjustmentPercent,
      reason,
      notes: '',
      manualBreakdown,
      aiBreakdown,
      profile: {
        screens: profilePatch.screens ?? 1,
        apiCount: profilePatch.apiCount ?? 2,
        hasThirdParty: profilePatch.hasThirdParty ?? false,
        hasFileUpload: profilePatch.hasFileUpload ?? false,
        hasRbac: profilePatch.hasRbac ?? false,
        hasReporting: profilePatch.hasReporting ?? false,
        hasHighSecurity: profilePatch.hasHighSecurity ?? false,
        hasPerformanceReq: profilePatch.hasPerformanceReq ?? false,
        reusableComponents: profilePatch.reusableComponents ?? false,
      },
    };
  }

  private loadFormulaConfig(): FormulaConfiguration {
    if (typeof window === 'undefined') return structuredClone(DEFAULT_FORMULA_CONFIG);
    try {
      const raw = localStorage.getItem(STORAGE_FORMULA_CONFIG_KEY);
      if (raw) {
        return { ...structuredClone(DEFAULT_FORMULA_CONFIG), ...(JSON.parse(raw) as Partial<FormulaConfiguration>) };
      }
    } catch {
      // ignore
    }
    return structuredClone(DEFAULT_FORMULA_CONFIG);
  }

  private loadProjects(): void {
    if (typeof window === 'undefined') {
      const starter = this.createDefaultStarterProject();
      this.projects.set([starter]);
      this.activeProjectId.set(starter.id);
      return;
    }

    try {
      const raw = localStorage.getItem(STORAGE_PROJECTS_KEY);
      if (raw) {
        const parsed = JSON.parse(raw) as ProjectEstimation[];
        if (Array.isArray(parsed) && parsed.length > 0) {
          this.projects.set(parsed);
          const savedActive = localStorage.getItem(STORAGE_ACTIVE_PROJECT_KEY);
          if (savedActive && parsed.some((p) => p.id === savedActive)) {
            this.activeProjectId.set(savedActive);
          } else {
            this.activeProjectId.set(parsed[0].id);
          }
          return;
        }
      }
    } catch {
      // ignore
    }

    const starter = this.createDefaultStarterProject();
    this.projects.set([starter]);
    this.activeProjectId.set(starter.id);
    this.persistAllProjects();
  }

  private persistAllProjects(): void {
    this.persistProjects();
    this.persistActiveProjectId();
  }

  private persistProjects(): void {
    if (typeof window === 'undefined') return;
    try {
      localStorage.setItem(STORAGE_PROJECTS_KEY, JSON.stringify(this.projects()));
    } catch {
      // ignore
    }
  }

  private persistActiveProjectId(): void {
    if (typeof window === 'undefined') return;
    try {
      localStorage.setItem(STORAGE_ACTIVE_PROJECT_KEY, this.activeProjectId());
    } catch {
      // ignore
    }
  }

  private roundHalf(val: number): number {
    return Math.round(val * 2) / 2;
  }

  private roundOne(val: number): number {
    return Math.round(val * 10) / 10;
  }
}
