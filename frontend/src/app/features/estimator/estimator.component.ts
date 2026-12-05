import {
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  OnDestroy,
  ViewChild,
  computed,
  inject,
  signal,
} from '@angular/core';
import { FormsModule } from '@angular/forms';
import { LayoutStateService } from '../../core/services/layout-state.service';
import { ToastService } from '../../core/services/toast.service';
import { EstimatorAiPanelComponent } from './components/estimator-ai-panel.component';
import { EstimatorService } from './estimator.service';
import {
  AiCodingAgent,
  AiEstimationProposal,
  AiExperienceLevel,
  ComplexityLevel,
  DevelopmentMode,
  FeatureEstimate,
  FormulaConfiguration,
  ProjectEstimation,
  ProjectInputMode,
  ProjectTemplate,
  ProjectTypeOption,
  SupervisionLevel,
  UploadedProjectDoc,
} from './models/estimator.models';
import { EstimatorAiService } from './services/estimator-ai.service';
import { EstimatorDocumentParserService } from './services/estimator-document-parser.service';

type SidebarSection = 'estimator' | 'my-estimations' | 'templates' | 'ai-assistant' | 'settings';
type ResultTab = 'breakdown' | 'adjust' | 'reasons' | 'insights';

@Component({
  selector: 'app-estimator',
  standalone: true,
  imports: [FormsModule, EstimatorAiPanelComponent],
  templateUrl: './estimator.component.html',
  styleUrls: ['./estimator.component.scss'],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: {
    '[class.is-fullscreen]': 'isFullScreen()',
  },
})
export class EstimatorComponent implements OnDestroy {
  readonly estimatorSvc = inject(EstimatorService);
  readonly docParser = inject(EstimatorDocumentParserService);
  readonly aiSvc = inject(EstimatorAiService);
  private readonly layoutState = inject(LayoutStateService);
  private readonly toast = inject(ToastService);

  @ViewChild('prdFileInput') prdFileInput?: ElementRef<HTMLInputElement>;

  // Navigation & UI state
  readonly activeSection = signal<SidebarSection>('estimator');
  readonly activeResultTab = signal<ResultTab>('breakdown');
  readonly navCollapsed = signal<boolean>(false);
  readonly isFullScreen = this.layoutState.manualFullScreen;
  readonly isDragOver = signal<boolean>(false);
  readonly isGenerating = signal<boolean>(false);

  // Modals & inspections
  readonly previewDoc = signal<UploadedProjectDoc | null>(null);
  readonly inspectedFeature = signal<FeatureEstimate | null>(null);

  // Add Feature form state
  readonly newFeatureName = signal<string>('');
  readonly newFeatureComplexity = signal<ComplexityLevel>('Medium');
  readonly newFeatureReason = signal<string>('');

  // Version Comparison state (My Estimations)
  readonly compareVersionAId = signal<string>('');
  readonly compareVersionBId = signal<string>('');

  // Editable Formula Config draft
  readonly formulaDraft = signal<FormulaConfiguration>(
    structuredClone(this.estimatorSvc.formulaConfig()),
  );

  // Options lists
  readonly projectTypes: ProjectTypeOption[] = [
    'Web Application',
    'Angular Web Application',
    'React Web Application',
    'Full-Stack Application',
    'Admin Dashboard',
    'E-commerce Application',
    'API Development',
    'Mobile Application',
    'AI-Powered Application',
  ];
  readonly complexities: ComplexityLevel[] = ['Low', 'Medium', 'High'];
  readonly aiAgents: AiCodingAgent[] = [
    'OpenAI Codex',
    'Claude Code',
    'GitHub Copilot',
    'Cursor / Custom Agent',
  ];
  readonly aiExperienceLevels: AiExperienceLevel[] = ['Beginner', 'Intermediate', 'Expert'];
  readonly supervisionLevels: SupervisionLevel[] = [
    'High Supervision',
    'Balanced',
    'Autonomous Review',
  ];
  readonly adjustmentOptions = [-30, -20, -15, -10, -5, 0, 5, 10, 15, 20, 30, 50];

  // Derived signals
  readonly project = this.estimatorSvc.activeProject;
  readonly totals = this.estimatorSvc.activeTotals;
  readonly projects = this.estimatorSvc.projects;
  readonly templates = this.estimatorSvc.templates;

  readonly versionComparison = computed(() => {
    const idA = this.compareVersionAId();
    const idB = this.compareVersionBId();
    if (!idA || !idB || idA === idB) return null;
    const pA = this.projects().find((p) => p.id === idA);
    const pB = this.projects().find((p) => p.id === idB);
    if (!pA || !pB) return null;
    return {
      a: { project: pA, totals: this.estimatorSvc.calculateProjectTotals(pA) },
      b: { project: pB, totals: this.estimatorSvc.calculateProjectTotals(pB) },
    };
  });

  ngOnDestroy(): void {
    this.layoutState.resetManualFullScreen();
  }

  // ── Header & Navigation ───────────────────────────────────────────────────

  setSection(section: SidebarSection): void {
    this.activeSection.set(section);
    if (section === 'settings') {
      this.formulaDraft.set(structuredClone(this.estimatorSvc.formulaConfig()));
    }
  }

  toggleFullScreen(): void {
    this.layoutState.toggleManualFullScreen();
  }

  newEstimation(): void {
    const created = this.estimatorSvc.createNewProject();
    this.activeSection.set('estimator');
    this.activeResultTab.set('breakdown');
    this.toast.show('New Estimation', `Started "${created.projectName}".`, 'info');
  }

  saveDraft(): void {
    this.estimatorSvc.updateActiveProject((p) => ({ ...p, isDraft: true }));
    this.toast.show('Draft Saved', `Saved "${this.project().projectName}" to My Estimations.`, 'success');
  }

  exportExcelReport(): void {
    if (this.project().features.length === 0) {
      this.toast.show('Nothing to Export', 'Generate or add at least one feature first.', 'warning');
      return;
    }
    this.estimatorSvc.exportProjectExcelReport(this.project());
    this.toast.show('Excel Exported', 'Downloaded 3-sheet formatted Excel report.', 'success');
  }

  // ── Project Input (Upload / Notes / Templates) ────────────────────────────

  setInputMode(mode: ProjectInputMode): void {
    this.estimatorSvc.updateActiveProject((p) => ({ ...p, inputMode: mode }));
  }

  updateProjectName(name: string): void {
    this.estimatorSvc.updateActiveProject((p) => ({ ...p, projectName: name }));
  }

  updateProjectNotes(notes: string): void {
    this.estimatorSvc.updateActiveProject((p) => ({ ...p, projectNotes: notes }));
  }

  appendNoteSection(heading: string): void {
    const current = this.project().projectNotes.trim();
    const addition = `${current ? '\n\n' : ''}### ${heading}\n- `;
    this.updateProjectNotes(current + addition);
  }

  triggerFilePicker(): void {
    this.prdFileInput?.nativeElement.click();
  }

  onDragOver(event: DragEvent): void {
    event.preventDefault();
    this.isDragOver.set(true);
  }

  onDragLeave(): void {
    this.isDragOver.set(false);
  }

  async onFileDrop(event: DragEvent): Promise<void> {
    event.preventDefault();
    this.isDragOver.set(false);
    const files = event.dataTransfer?.files;
    if (files && files.length > 0) {
      await this.handleUploadedFiles(Array.from(files));
    }
  }

  async onFileInputChange(event: Event): Promise<void> {
    const input = event.target as HTMLInputElement;
    const files = input.files ? Array.from(input.files) : [];
    input.value = '';
    if (files.length > 0) {
      await this.handleUploadedFiles(files);
    }
  }

  private async handleUploadedFiles(files: File[]): Promise<void> {
    const parsedDocs: UploadedProjectDoc[] = [];

    for (const file of files) {
      const err = this.docParser.validateFile(file);
      if (err) {
        this.toast.show('Invalid File', err, 'error');
        continue;
      }
      const doc = await this.docParser.parseFile(file);
      parsedDocs.push(doc);
    }

    if (parsedDocs.length > 0) {
      this.estimatorSvc.updateActiveProject((p) => ({
        ...p,
        documents: [...p.documents, ...parsedDocs],
      }));
      this.toast.show(
        'Document(s) Uploaded',
        `Extracted context from ${parsedDocs.length} file(s).`,
        'success',
      );
    }
  }

  removeDocument(docId: string): void {
    this.estimatorSvc.updateActiveProject((p) => ({
      ...p,
      documents: p.documents.filter((d) => d.id !== docId),
    }));
    if (this.previewDoc()?.id === docId) {
      this.previewDoc.set(null);
    }
  }

  applyTemplate(template: ProjectTemplate, openEstimator = true): void {
    const settings = {
      ...this.project().settings,
      projectType: template.projectType,
      projectComplexity: template.complexity,
    };
    const features = template.starterFeatures.map((sf) =>
      this.estimatorSvc.computeFeatureEffort(sf.name, sf.complexity, sf.reason, sf.profile, settings),
    );

    this.estimatorSvc.updateActiveProject((p) => ({
      ...p,
      projectName: p.projectName.startsWith('New Estimation')
        ? `${template.name} Estimate`
        : p.projectName,
      selectedTemplateId: template.id,
      projectNotes: template.defaultNotes,
      settings,
      features,
    }));

    if (openEstimator) {
      this.activeSection.set('estimator');
      this.activeResultTab.set('breakdown');
    }
    this.toast.show('Template Applied', `Loaded "${template.name}" features and notes.`, 'success');
  }

  // ── Estimation Settings ───────────────────────────────────────────────────

  setDevelopmentMode(mode: DevelopmentMode): void {
    this.estimatorSvc.updateActiveProject((p) => ({
      ...p,
      settings: { ...p.settings, developmentMode: mode },
    }));
  }

  updateSetting<K extends keyof ProjectEstimation['settings']>(
    key: K,
    value: ProjectEstimation['settings'][K],
    recalculateFeatures = false,
  ): void {
    this.estimatorSvc.updateActiveProject((p) => ({
      ...p,
      settings: { ...p.settings, [key]: value },
    }));
    if (recalculateFeatures) {
      this.estimatorSvc.recalculateActiveFeaturesWithSettings();
    }
  }

  // ── Generate Estimation (AI + Formula Engine) ─────────────────────────────

  async generateEstimation(): Promise<void> {
    if (this.isGenerating()) return;
    this.isGenerating.set(true);

    try {
      const result = await this.aiSvc.generateEstimationForProject(this.project());
      this.estimatorSvc.updateActiveProject((p) => ({
        ...p,
        features: result.features,
        assumptions: result.assumptions,
        risks: result.risks,
        aiInsights: result.aiInsights,
        isDraft: false,
      }));
      this.activeResultTab.set('breakdown');

      if (result.usedAi) {
        this.toast.show(
          'AI Estimation Generated',
          `Generated ${result.features.length} feature estimates using ${this.aiSvc.currentModel()}.`,
          'success',
        );
      } else {
        this.toast.show(
          'Formula Estimation Generated',
          result.warning || `Generated ${result.features.length} feature estimates from formulas.`,
          'info',
        );
      }
    } finally {
      this.isGenerating.set(false);
    }
  }

  // ── Feature Breakdown Editing & Adjustments ───────────────────────────────

  getFeatureFinalHours(feature: FeatureEstimate): number {
    return this.estimatorSvc.getFeatureFinalHours(feature, this.project().settings.developmentMode);
  }

  updateFeatureField<K extends keyof FeatureEstimate>(
    featureId: string,
    field: K,
    value: FeatureEstimate[K],
  ): void {
    this.estimatorSvc.updateActiveProject((p) => ({
      ...p,
      features: p.features.map((f) => {
        if (f.id !== featureId) return f;
        const updated = { ...f, [field]: value };
        if (field === 'complexity') {
          const recomputed = this.estimatorSvc.computeFeatureEffort(
            updated.name,
            value as ComplexityLevel,
            updated.reason,
            updated.profile,
            p.settings,
            updated.id,
            updated.adjustmentPercent,
            updated.notes,
          );
          return {
            ...recomputed,
            originalManualHours: f.originalManualHours,
            originalAiHours: f.originalAiHours,
          };
        }
        return updated;
      }),
    }));
  }

  addManualFeature(): void {
    const name = this.newFeatureName().trim();
    if (!name) {
      this.toast.show('Feature Name Required', 'Enter a feature/module name first.', 'warning');
      return;
    }
    const created = this.estimatorSvc.computeFeatureEffort(
      name,
      this.newFeatureComplexity(),
      this.newFeatureReason().trim() || 'Custom added feature',
      {},
      this.project().settings,
    );
    this.estimatorSvc.updateActiveProject((p) => ({
      ...p,
      features: [...p.features, created],
    }));
    this.newFeatureName.set('');
    this.newFeatureReason.set('');
    this.toast.show('Feature Added', `Added "${name}" to breakdown.`, 'success');
  }

  deleteFeature(featureId: string): void {
    this.estimatorSvc.updateActiveProject((p) => ({
      ...p,
      features: p.features.filter((f) => f.id !== featureId),
    }));
  }

  // ── AI Assistant Proposal Approval ────────────────────────────────────────

  onAiProposalAccepted(proposal: AiEstimationProposal): void {
    this.estimatorSvc.updateActiveProject((p) => {
      let features = [...p.features];

      for (const ch of proposal.changes) {
        if (ch.action === 'remove') {
          features = features.filter(
            (f) => f.id !== ch.featureId && f.name.toLowerCase() !== ch.featureName.toLowerCase(),
          );
        } else if (ch.action === 'add') {
          const created = this.estimatorSvc.computeFeatureEffort(
            ch.featureName,
            ch.complexity ?? 'Medium',
            ch.reason || 'Added by AI Assistant',
            {},
            p.settings,
          );
          features.push({
            ...created,
            manualHours: ch.newManualHours ?? created.manualHours,
            aiHours: ch.newAiHours ?? created.aiHours,
            originalManualHours: ch.newManualHours ?? created.manualHours,
            originalAiHours: ch.newAiHours ?? created.aiHours,
          });
        } else if (ch.action === 'update') {
          features = features.map((f) => {
            const matched =
              (ch.featureId && f.id === ch.featureId) ||
              f.name.toLowerCase() === ch.featureName.toLowerCase();
            if (!matched) return f;
            return {
              ...f,
              complexity: ch.complexity ?? f.complexity,
              manualHours: ch.newManualHours ?? f.manualHours,
              aiHours: ch.newAiHours ?? f.aiHours,
              adjustmentPercent: ch.adjustmentPercent ?? f.adjustmentPercent,
              reason: ch.reason ?? f.reason,
            };
          });
        }
      }

      return {
        ...p,
        settings: proposal.suggestedMode
          ? { ...p.settings, developmentMode: proposal.suggestedMode }
          : p.settings,
        features,
        aiInsights:
          proposal.suggestedInsights && proposal.suggestedInsights.length > 0
            ? [...p.aiInsights, ...proposal.suggestedInsights]
            : p.aiInsights,
        assumptions:
          proposal.suggestedAssumptions && proposal.suggestedAssumptions.length > 0
            ? [...p.assumptions, ...proposal.suggestedAssumptions]
            : p.assumptions,
      };
    });

    this.toast.show('AI Changes Applied', 'Estimation table and totals have been updated.', 'success');
  }

  // ── Formula Configuration ─────────────────────────────────────────────────

  saveFormulaSettings(): void {
    this.estimatorSvc.saveFormulaConfig(this.formulaDraft());
    this.estimatorSvc.recalculateActiveFeaturesWithSettings();
    this.toast.show('Formulas Saved', 'Recalculated current project with updated formulas.', 'success');
  }

  resetFormulaSettings(): void {
    this.estimatorSvc.resetFormulaConfig();
    this.formulaDraft.set(structuredClone(this.estimatorSvc.formulaConfig()));
    this.estimatorSvc.recalculateActiveFeaturesWithSettings();
    this.toast.show('Formulas Reset', 'Restored default estimation formulas.', 'info');
  }

  // ── History Actions ───────────────────────────────────────────────────────

  reopenProject(id: string): void {
    this.estimatorSvc.selectProject(id);
    this.activeSection.set('estimator');
    this.activeResultTab.set('breakdown');
  }

  duplicateProject(id: string): void {
    const copy = this.estimatorSvc.duplicateProject(id);
    if (copy) {
      this.toast.show('Duplicated', `Created "${copy.projectName}".`, 'success');
    }
  }

  deleteProject(id: string): void {
    this.estimatorSvc.deleteProject(id);
    this.toast.show('Deleted', 'Removed estimation from history.', 'info');
  }

  getProjectTotals(p: ProjectEstimation) {
    return this.estimatorSvc.calculateProjectTotals(p);
  }
}
