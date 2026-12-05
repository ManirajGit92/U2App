import { AiModel } from '../../standup-note/ai-assistant/ai-assistant.service';

export type ProjectInputMode = 'upload' | 'notes' | 'template';
export type DevelopmentMode = 'manual' | 'ai-agent';
export type ComplexityLevel = 'Low' | 'Medium' | 'High';
export type AiCodingAgent = 'OpenAI Codex' | 'Claude Code' | 'GitHub Copilot' | 'Cursor / Custom Agent';
export type AiExperienceLevel = 'Beginner' | 'Intermediate' | 'Expert';
export type SupervisionLevel = 'High Supervision' | 'Balanced' | 'Autonomous Review';
export type ProjectTypeOption =
  | 'Web Application'
  | 'Angular Web Application'
  | 'React Web Application'
  | 'Full-Stack Application'
  | 'Admin Dashboard'
  | 'E-commerce Application'
  | 'API Development'
  | 'Mobile Application'
  | 'AI-Powered Application';

export interface UploadedProjectDoc {
  id: string;
  name: string;
  size: number;
  extension: string;
  uploadedAt: string;
  extractedText: string;
  extractionStatus: 'ready' | 'warning';
  extractionNote?: string;
}

export interface EffortSubTasks {
  uiOrPrompt: number;
  businessLogicOrGeneration: number;
  apiOrReview: number;
  validationOrIntegration: number;
  testing: number;
}

export interface FeatureTechnicalProfile {
  screens: number;
  apiCount: number;
  hasThirdParty: boolean;
  hasFileUpload: boolean;
  hasRbac: boolean;
  hasReporting: boolean;
  hasHighSecurity: boolean;
  hasPerformanceReq: boolean;
  reusableComponents: boolean;
}

export interface FeatureEstimate {
  id: string;
  name: string;
  complexity: ComplexityLevel;
  manualHours: number;
  aiHours: number;
  originalManualHours: number;
  originalAiHours: number;
  adjustmentPercent: number;
  reason: string;
  notes: string;
  manualBreakdown: EffortSubTasks;
  aiBreakdown: EffortSubTasks;
  profile: FeatureTechnicalProfile;
}

export interface EstimationSettings {
  developmentMode: DevelopmentMode;
  compareModes: boolean;
  aiCodingAgent: AiCodingAgent;
  aiExperienceLevel: AiExperienceLevel;
  supervisionLevel: SupervisionLevel;
  projectType: ProjectTypeOption;
  projectComplexity: ComplexityLevel;
  teamSize: number;
  sprintLengthWeeks: number;
  workingHoursPerDay: number;
  bufferPercent: number;
  testingAdjustmentPercent: number;
  reviewAdjustmentPercent: number;
  deploymentAdjustmentPercent: number;
}

export interface FormulaConfiguration {
  baseComplexityHours: Record<ComplexityLevel, number>;
  hoursPerScreen: number;
  hoursPerApi: number;
  businessLogicHours: Record<ComplexityLevel, number>;
  testingRatio: number;
  codeReviewRatio: number;
  integrationHours: number;
  fileUploadHours: number;
  rbacHours: number;
  securityHours: number;
  performanceHours: number;
  reportingHours: number;
  deploymentBaseHours: number;
  manualMultiplier: number;
  aiAgentMultipliers: Record<AiCodingAgent, number>;
  aiExperienceMultipliers: Record<AiExperienceLevel, number>;
  supervisionMultipliers: Record<SupervisionLevel, number>;
  aiPromptPrepRatio: number;
  aiHumanReviewRatio: number;
  aiTestingRatio: number;
  defaultBufferPercent: number;
}

export interface EstimationTotals {
  manualHours: number;
  aiHours: number;
  originalManualHours: number;
  originalAiHours: number;
  finalAdjustedHours: number;
  manualDays: number;
  manualWeeks: number;
  aiDays: number;
  aiWeeks: number;
  finalDays: number;
  finalWeeks: number;
  timeSavedHours: number;
  timeSavedPercent: number;
  bufferHours: number;
  deploymentHours: number;
}

export interface ProjectEstimation {
  id: string;
  projectName: string;
  inputMode: ProjectInputMode;
  documents: UploadedProjectDoc[];
  projectNotes: string;
  selectedTemplateId: string | null;
  settings: EstimationSettings;
  features: FeatureEstimate[];
  assumptions: string[];
  risks: string[];
  aiInsights: string[];
  createdAt: string;
  updatedAt: string;
  isDraft: boolean;
}

export interface ProjectTemplate {
  id: string;
  name: string;
  projectType: ProjectTypeOption;
  complexity: ComplexityLevel;
  description: string;
  icon: string;
  defaultNotes: string;
  starterFeatures: Array<{
    name: string;
    complexity: ComplexityLevel;
    reason: string;
    profile: Partial<FeatureTechnicalProfile>;
  }>;
}

export interface ProposedFeatureChange {
  action: 'add' | 'update' | 'remove';
  featureId?: string;
  featureName: string;
  complexity?: ComplexityLevel;
  oldManualHours?: number;
  newManualHours?: number;
  oldAiHours?: number;
  newAiHours?: number;
  adjustmentPercent?: number;
  reason?: string;
}

export interface AiEstimationProposal {
  id: string;
  summary: string;
  changes: ProposedFeatureChange[];
  suggestedInsights?: string[];
  suggestedAssumptions?: string[];
  suggestedMode?: DevelopmentMode;
  status: 'pending' | 'accepted' | 'rejected';
}

export interface EstimatorChatMessage {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  timestamp: string;
  tokens?: number;
  tokensUnavailable?: boolean;
  proposal?: AiEstimationProposal;
  isError?: boolean;
}

export interface EstimatorChatSession {
  id: string;
  title: string;
  projectId: string;
  model: AiModel;
  createdAt: string;
  updatedAt: string;
  totalTokens: number;
  messages: EstimatorChatMessage[];
}
