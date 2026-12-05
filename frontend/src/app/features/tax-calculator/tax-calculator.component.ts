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
import { FINANCIAL_YEAR_LIST } from './config/tax-rules.config';
import {
  ExtendedEmploymentType,
  FinancialYearKey,
  Form16ReviewState,
  HousingLoanDetails,
  SavedTaxCalculation,
  TaxAiProposal,
  TaxInputMode,
  UploadedForm16Doc,
} from './models/tax-calculator.models';
import { TaxAiService } from './services/tax-ai.service';
import {
  TaxCalculationResult,
  TaxCalculatorInput,
  TaxCalculatorService,
} from './tax-calculator.service';

type NavView = 'calculator' | 'history' | 'templates';
type SummaryTab = 'breakdown' | 'comparison' | 'optimization' | 'summary';
type NumericFieldKey = NonNullable<{
  [K in keyof TaxCalculatorInput]: NonNullable<TaxCalculatorInput[K]> extends number ? K : never;
}[keyof TaxCalculatorInput]>;

interface SampleTaxProfile {
  id: string;
  name: string;
  description: string;
  fy: FinancialYearKey;
  patch: Partial<TaxCalculatorInput>;
  loan?: Partial<HousingLoanDetails>;
}

const SAMPLE_TAX_PROFILES: SampleTaxProfile[] = [
  {
    id: 'sample-salaried-standard',
    name: 'Salaried Employee (₹11.5L + Form 16)',
    description: 'Standard salaried profile with ₹11.5L salary and ₹1.5L TDS already deducted.',
    fy: '2024-25',
    patch: {
      grossSalary: 1150000,
      tdsDeducted: 150000,
      epfContribution: 0,
      hraExemption: 0,
      employmentType: 'salaried',
      employmentCategory: 'salaried',
    },
  },
  {
    id: 'sample-salaried-home-loan',
    name: 'Salaried + Home Loan & Full 80C/80D (₹18L)',
    description: 'Salaried taxpayer with HRA, ₹1.5L 80C, ₹50K NPS, ₹25K 80D, and ₹2L home loan interest.',
    fy: '2025-26',
    patch: {
      grossSalary: 1800000,
      hraExemption: 180000,
      professionalTax: 2400,
      epfContribution: 90000,
      elssInvestment: 60000,
      npsAdditional: 50000,
      healthInsuranceSelfFamily: 25000,
      selfOccupiedHomeLoanInterest: 200000,
      tdsDeducted: 185000,
    },
    loan: {
      loanAmount: 4500000,
      outstandingAmount: 3600000,
      annualPrincipalRepaid: 180000,
      annualInterestPaid: 220000,
      occupancyType: 'selfOccupied',
      ownershipPercent: 100,
    },
  },
  {
    id: 'sample-senior-pensioner',
    name: 'Senior Citizen Pensioner (₹9.5L)',
    description: 'Senior citizen (60-79) with pension, FD/savings interest, and ₹50K health insurance.',
    fy: '2025-26',
    patch: {
      ageCategory: 'senior',
      employmentType: 'salaried',
      employmentCategory: 'pensioner',
      grossSalary: 720000,
      interestIncome: 180000,
      savingsInterest: 50000,
      healthInsuranceSelfFamily: 45000,
      tdsDeducted: 25000,
    },
  },
  {
    id: 'sample-self-employed',
    name: 'Self-Employed / Business Owner (₹16L)',
    description: 'Independent consultant with business income, PPF, health insurance, and advance tax.',
    fy: '2025-26',
    patch: {
      employmentType: 'selfEmployed',
      employmentCategory: 'selfEmployed',
      grossSalary: 0,
      businessIncome: 1600000,
      ppfInvestment: 150000,
      healthInsuranceSelfFamily: 25000,
      advanceTaxPaid: 110000,
      tdsDeducted: 40000,
    },
  },
];

@Component({
  selector: 'app-tax-calculator',
  standalone: true,
  imports: [FormsModule],
  templateUrl: './tax-calculator.component.html',
  styleUrl: './tax-calculator.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: {
    '[class.is-fullscreen]': 'isFullScreen()',
  },
})
export class TaxCalculatorComponent implements OnDestroy {
  readonly taxService = inject(TaxCalculatorService);
  readonly aiSvc = inject(TaxAiService);
  private readonly layoutState = inject(LayoutStateService);
  private readonly toast = inject(ToastService);

  @ViewChild('form16Input') form16Input?: ElementRef<HTMLInputElement>;

  // Navigation & layout state
  readonly activeNav = signal<NavView>('calculator');
  readonly activeStep = signal<number>(1);
  readonly activeSummaryTab = signal<SummaryTab>('breakdown');
  readonly inputMode = signal<TaxInputMode>('form16');
  readonly navCollapsed = signal<boolean>(false);
  readonly isFullScreen = this.layoutState.manualFullScreen;
  readonly isDragOver = signal<boolean>(false);
  readonly showReportMenu = signal<boolean>(false);

  // Core tax state
  readonly calculationName = signal<string>('FY 2024-25 Tax Plan');
  readonly model = signal<TaxCalculatorInput>(this.taxService.createDefaultInput('2024-25'));
  readonly housingLoan = signal<HousingLoanDetails>(this.taxService.createDefaultHousingLoan());
  readonly uploadedDocs = signal<UploadedForm16Doc[]>([]);
  readonly savedCalculations = signal<SavedTaxCalculation[]>(
    this.taxService.loadSavedCalculations(),
  );

  // Form 16 review modal & expandable rows
  readonly pendingForm16Review = signal<Form16ReviewState | null>(null);
  readonly previewDoc = signal<UploadedForm16Doc | null>(null);
  readonly isExtractingForm16 = signal<boolean>(false);
  readonly expandedBreakdownRows = signal<ReadonlySet<string>>(new Set(['taxable', 'slab']));

  // AI Assistant state
  readonly aiPromptDraft = signal<string>('');
  readonly quickAiPrompts = [
    'Explain my tax calculation',
    'How can I reduce my tax?',
    'Compare Old vs New Regime',
    'Which investments are best for me?',
    'Generate a tax-saving plan',
    'What information is missing?',
  ];

  // Static options
  readonly fyList = FINANCIAL_YEAR_LIST;
  readonly sampleProfiles = SAMPLE_TAX_PROFILES;

  readonly steps = [
    { num: 1, label: 'Input & Import' },
    { num: 2, label: 'Income Details' },
    { num: 3, label: 'Investments (Sec 80C)' },
    { num: 4, label: 'Deductions & Credits' },
    { num: 5, label: 'Loans & Other Details' },
    { num: 6, label: 'Review & Calculate' },
  ];

  readonly eightyCFields: Array<{ key: NumericFieldKey; label: string }> = [
    { key: 'epfContribution', label: 'EPF / VPF' },
    { key: 'ppfInvestment', label: 'PPF' },
    { key: 'elssInvestment', label: 'ELSS Funds' },
    { key: 'lifeInsurancePremium', label: 'Life Insurance Premium' },
    { key: 'housingPrincipalRepayment', label: 'Home Loan Principal' },
    { key: 'taxSaverFd', label: 'Tax Saver FD' },
    { key: 'nscInvestment', label: 'NSC' },
    { key: 'tuitionFees', label: "Children's Tuition Fees" },
    { key: 'other80C', label: 'Other Eligible 80C' },
  ];

  // Derived reactive computations
  readonly result = computed<TaxCalculationResult>(() => this.taxService.calculate(this.model()));

  readonly activeRegimeBreakdown = computed(() => {
    const res = this.result();
    const pref = this.model().regimePreference;
    if (pref === 'old') return res.oldRegime;
    if (pref === 'new') return res.newRegime;
    return res.recommendedRegime === 'old' ? res.oldRegime : res.newRegime;
  });

  readonly otherRegimeBreakdown = computed(() => {
    const res = this.result();
    const active = this.activeRegimeBreakdown();
    return active.regime === 'old' ? res.newRegime : res.oldRegime;
  });

  readonly housingLoanAnalysis = computed(() =>
    this.taxService.analyzeHousingLoan(this.housingLoan(), this.result().fyRules),
  );

  readonly missingAlerts = computed(() =>
    this.taxService.getMissingInfoAlerts(this.model(), this.housingLoan(), this.uploadedDocs()),
  );

  readonly donutSegments = computed(() => {
    const r = this.activeRegimeBreakdown();
    const total = Math.max(1, r.totalTax);
    const incomeTax = Math.max(0, r.totalTax - r.cess - r.surcharge);
    const taxPct = Math.round((incomeTax / total) * 1000) / 10;
    const cessPct = Math.round((r.cess / total) * 1000) / 10;
    const circumference = 2 * Math.PI * 40; // r=40
    return {
      incomeTax,
      cess: r.cess,
      taxPct,
      cessPct,
      circumference,
      taxDash: (incomeTax / total) * circumference,
      cessDash: (r.cess / total) * circumference,
    };
  });

  readonly eightyCProgressPercent = computed(() => {
    const res = this.result();
    return Math.min(100, Math.round((res.eightyCEligible / res.fyRules.section80CLimit) * 100));
  });

  ngOnDestroy(): void {
    this.layoutState.resetManualFullScreen();
  }

  // ── Header Actions ────────────────────────────────────────────────────────

  toggleFullScreen(): void {
    this.layoutState.toggleManualFullScreen();
  }

  startNewCalculation(): void {
    const fy = this.model().financialYear ?? '2024-25';
    this.model.set(this.taxService.createDefaultInput(fy));
    this.housingLoan.set(this.taxService.createDefaultHousingLoan());
    this.uploadedDocs.set([]);
    this.calculationName.set(`FY ${fy} Tax Plan`);
    this.activeNav.set('calculator');
    this.activeStep.set(1);
    this.toast.show('New Calculation', 'Reset tax calculator with clean defaults.', 'info');
  }

  saveCalculation(isDraft = false): void {
    const res = this.result();
    const now = new Date().toISOString();
    const entry: SavedTaxCalculation = {
      id: `tax-calc-${Date.now()}`,
      name: this.calculationName().trim() || `FY ${res.fyRules.fy} Tax Plan`,
      fy: res.fyRules.fy,
      isDraft,
      createdAt: now,
      updatedAt: now,
      documents: this.uploadedDocs(),
      housingLoan: this.housingLoan(),
      preventiveHealthCheckup: this.model().preventiveHealthCheckup ?? 0,
      selfAssessmentTaxPaid: this.model().selfAssessmentTaxPaid ?? 0,
      employmentCategory: this.model().employmentCategory ?? 'salaried',
      inputSnapshot: { ...this.model() },
      oldTax: res.oldRegime.totalTax,
      newTax: res.newRegime.totalTax,
      recommendedRegime: res.recommendedRegime,
      taxSaving: res.taxSaving,
    };

    const next = [entry, ...this.savedCalculations()];
    this.savedCalculations.set(next);
    this.taxService.saveCalculationsList(next);
    this.toast.show(
      isDraft ? 'Draft Saved' : 'Calculation Saved',
      `Saved "${entry.name}" to Tax History.`,
      'success',
    );
  }

  downloadPdf(): void {
    this.showReportMenu.set(false);
    this.taxService.downloadPdfReport(
      this.calculationName(),
      this.model(),
      this.result(),
      this.missingAlerts(),
    );
    this.toast.show('PDF Downloaded', 'Generated formatted PDF Tax Estimate Report.', 'success');
  }

  downloadExcel(): void {
    this.showReportMenu.set(false);
    this.taxService.downloadExcelReport(
      this.calculationName(),
      this.model(),
      this.result(),
      this.missingAlerts(),
    );
    this.toast.show('Excel Downloaded', 'Generated 3-sheet Excel Tax Report.', 'success');
  }

  // ── Field & Profile Updaters ──────────────────────────────────────────────

  setFinancialYear(fy: FinancialYearKey): void {
    const rules = this.taxService.getRulesForYear(fy);
    this.model.update((m) => ({ ...m, financialYear: fy, assessmentLabel: rules.label }));
  }

  setEmploymentCategory(cat: ExtendedEmploymentType): void {
    this.model.update((m) => ({
      ...m,
      employmentCategory: cat,
      employmentType: cat === 'selfEmployed' ? 'selfEmployed' : 'salaried',
    }));
  }

  updateField<K extends keyof TaxCalculatorInput>(key: K, value: TaxCalculatorInput[K]): void {
    this.model.update((m) => ({ ...m, [key]: value }));
  }

  setNumericField(key: NumericFieldKey, value: string | number): void {
    const num = typeof value === 'number' ? value : Number(value || 0);
    const safe = Number.isFinite(num) ? Math.max(key === 'netHousePropertyIncome' ? -99999999 : 0, num) : 0;
    this.model.update((m) => ({ ...m, [key]: safe }));
  }

  getNumericField(key: NumericFieldKey): number {
    return (this.model()[key] as number | undefined) ?? 0;
  }

  updateLoanField<K extends keyof HousingLoanDetails>(key: K, value: HousingLoanDetails[K]): void {
    this.housingLoan.update((l) => ({ ...l, [key]: value }));
  }

  syncHousingLoanToDeductions(): void {
    const analysis = this.housingLoanAnalysis();
    const loan = this.housingLoan();
    this.model.update((m) => ({
      ...m,
      housingPrincipalRepayment: analysis.eligiblePrincipal80C,
      selfOccupiedHomeLoanInterest:
        loan.occupancyType === 'selfOccupied'
          ? analysis.eligibleInterestOld
          : m.selfOccupiedHomeLoanInterest,
    }));
    this.toast.show(
      'Loan Benefits Applied',
      'Synced eligible housing loan principal (80C) and interest (Sec 24b) to tax inputs.',
      'success',
    );
  }

  applySampleProfile(sample: SampleTaxProfile): void {
    const base = this.taxService.createDefaultInput(sample.fy);
    this.model.set({ ...base, ...sample.patch });
    this.housingLoan.set({
      ...this.taxService.createDefaultHousingLoan(),
      ...(sample.loan ?? {}),
    });
    this.calculationName.set(sample.name);
    this.activeNav.set('calculator');
    this.toast.show('Sample Loaded', `Loaded "${sample.name}".`, 'success');
  }

  // ── Form 16 Upload & Confirmation Workflow ────────────────────────────────

  triggerForm16Picker(): void {
    this.form16Input?.nativeElement.click();
  }

  onDragOver(event: DragEvent): void {
    event.preventDefault();
    this.isDragOver.set(true);
  }

  onDragLeave(): void {
    this.isDragOver.set(false);
  }

  async onForm16Drop(event: DragEvent): Promise<void> {
    event.preventDefault();
    this.isDragOver.set(false);
    const files = event.dataTransfer?.files;
    if (files && files.length > 0) {
      await this.processForm16Files(Array.from(files));
    }
  }

  async onForm16InputChange(event: Event): Promise<void> {
    const input = event.target as HTMLInputElement;
    const files = input.files ? Array.from(input.files) : [];
    input.value = '';
    if (files.length > 0) {
      await this.processForm16Files(files);
    }
  }

  private async processForm16Files(files: File[]): Promise<void> {
    this.isExtractingForm16.set(true);
    try {
      for (const file of files) {
        if (file.size > 20 * 1024 * 1024) {
          this.toast.show('File Too Large', `"${file.name}" exceeds 20 MB limit.`, 'error');
          continue;
        }
        const { doc, review } = await this.taxService.parseForm16File(file);
        const enhancedReview = await this.aiSvc.enhanceForm16ReviewWithAi(doc.extractedText, review);

        this.uploadedDocs.update((list) => [...list, doc]);
        this.pendingForm16Review.set(enhancedReview);
        this.toast.show(
          'Form 16 Processed',
          `Review extracted values from "${file.name}" and confirm to apply.`,
          'info',
        );
      }
    } finally {
      this.isExtractingForm16.set(false);
    }
  }

  confirmApplyForm16Review(): void {
    const review = this.pendingForm16Review();
    if (!review) return;

    const patch: Partial<TaxCalculatorInput> = {};
    if (review.detectedFy) {
      patch.financialYear = review.detectedFy;
      patch.assessmentLabel = this.taxService.getRulesForYear(review.detectedFy).label;
    }

    for (const f of review.fields) {
      if (f.selected && f.value >= 0) {
        (patch as Record<string, unknown>)[f.key] = f.value;
      }
    }

    this.model.update((m) => ({ ...m, ...patch }));
    this.pendingForm16Review.set(null);
    this.toast.show(
      'Form 16 Values Applied',
      'Confirmed Form 16 values have been populated and tax recalculated.',
      'success',
    );
  }

  removeUploadedDoc(id: string): void {
    this.uploadedDocs.update((list) => list.filter((d) => d.id !== id));
  }

  // ── Breakdown Row Expand/Collapse ─────────────────────────────────────────

  toggleBreakdownRow(key: string): void {
    this.expandedBreakdownRows.update((prev) => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  }

  // ── AI Assistant Interactions ─────────────────────────────────────────────

  async askTaxAi(prompt?: string): Promise<void> {
    const text = (prompt ?? this.aiPromptDraft()).trim();
    if (!text || this.aiSvc.isProcessing()) return;
    if (!prompt) this.aiPromptDraft.set('');
    await this.aiSvc.sendTaxQuestion(
      text,
      this.model(),
      this.housingLoan(),
      this.result(),
      this.missingAlerts(),
    );
  }

  acceptAiProposal(proposal: TaxAiProposal): void {
    const patch: Partial<TaxCalculatorInput> = {};
    for (const upd of proposal.updates) {
      (patch as Record<string, unknown>)[upd.field] = upd.newValue;
    }
    this.model.update((m) => ({ ...m, ...patch }));
    this.aiSvc.markProposalStatus(proposal.id, 'accepted');
    this.toast.show('AI Updates Applied', 'Recalculated tax with your confirmed changes.', 'success');
  }

  rejectAiProposal(proposal: TaxAiProposal): void {
    this.aiSvc.markProposalStatus(proposal.id, 'rejected');
    this.toast.show('Updates Rejected', 'Kept your existing tax figures unchanged.', 'info');
  }

  // ── History Actions ───────────────────────────────────────────────────────

  reopenSaved(item: SavedTaxCalculation): void {
    this.calculationName.set(item.name);
    this.model.set({
      ...this.taxService.createDefaultInput(item.fy),
      ...(item.inputSnapshot as Partial<TaxCalculatorInput>),
    });
    this.housingLoan.set(item.housingLoan ?? this.taxService.createDefaultHousingLoan());
    this.uploadedDocs.set(item.documents ?? []);
    this.activeNav.set('calculator');
    this.toast.show('Loaded', `Reopened "${item.name}".`, 'info');
  }

  duplicateSaved(item: SavedTaxCalculation): void {
    const now = new Date().toISOString();
    const copy: SavedTaxCalculation = {
      ...structuredClone(item),
      id: `tax-calc-${Date.now()}`,
      name: `${item.name} (Copy)`,
      createdAt: now,
      updatedAt: now,
      isDraft: true,
    };
    const next = [copy, ...this.savedCalculations()];
    this.savedCalculations.set(next);
    this.taxService.saveCalculationsList(next);
    this.toast.show('Duplicated', `Created "${copy.name}".`, 'success');
  }

  deleteSaved(id: string): void {
    const next = this.savedCalculations().filter((c) => c.id !== id);
    this.savedCalculations.set(next);
    this.taxService.saveCalculationsList(next);
    this.toast.show('Deleted', 'Removed saved calculation.', 'info');
  }

  formatInr(value: number): string {
    return `₹ ${this.taxService.formatCurrency(value)}`;
  }

  formatFileSize(bytes: number): string {
    if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
    return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  }
}
