import { Injectable } from '@angular/core';
import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';
import * as XLSX from 'xlsx';
import { FINANCIAL_YEAR_RULES } from './config/tax-rules.config';
import {
  ExtendedEmploymentType,
  ExtractedForm16Field,
  FinancialYearKey,
  FinancialYearRules,
  Form16ReviewState,
  HousingLoanDetails,
  MissingInfoAlert,
  SavedTaxCalculation,
  SlabCalculationDetail,
  UploadedForm16Doc,
} from './models/tax-calculator.models';

export type AgeCategory = 'below60' | 'senior' | 'superSenior';
export type EmploymentType = 'salaried' | 'selfEmployed';
export type RegimePreference = 'compare' | 'old' | 'new';
export type DonationEligibility = '50' | '100';
export type DisabilityType = 'none' | 'disability' | 'severe';

export interface TaxCalculatorInput {
  financialYear?: FinancialYearKey;
  assessmentLabel: string;
  residencyStatus: 'resident' | 'nonResident';
  ageCategory: AgeCategory;
  employmentType: EmploymentType;
  employmentCategory?: ExtendedEmploymentType;
  regimePreference: RegimePreference;
  grossSalary: number;
  bonusIncome: number;
  perquisites: number;
  hraExemption: number;
  ltaExemption: number;
  otherExemptions: number;
  professionalTax: number;
  netHousePropertyIncome: number;
  selfOccupiedHomeLoanInterest: number;
  businessIncome: number;
  capitalGains: number;
  interestIncome: number;
  savingsInterest: number;
  dividendIncome: number;
  familyPension: number;
  otherIncome: number;
  epfContribution: number;
  ppfInvestment: number;
  elssInvestment: number;
  lifeInsurancePremium: number;
  housingPrincipalRepayment: number;
  taxSaverFd: number;
  nscInvestment: number;
  tuitionFees: number;
  other80C: number;
  npsAdditional: number;
  employerNpsContribution: number;
  healthInsuranceSelfFamily: number;
  healthInsuranceParents: number;
  preventiveHealthCheckup?: number;
  parentsAreSenior: boolean;
  educationLoanInterest: number;
  rent80GG: number;
  donationAmount: number;
  donationEligibility: DonationEligibility;
  additionalDeductions: number;
  disabilityType: DisabilityType;
  tdsDeducted: number;
  advanceTaxPaid: number;
  selfAssessmentTaxPaid?: number;
}

type NumericFieldKey = NonNullable<{
  [K in keyof TaxCalculatorInput]: NonNullable<TaxCalculatorInput[K]> extends number ? K : never;
}[keyof TaxCalculatorInput]>;

export interface RegimeBreakdown {
  regime: 'old' | 'new';
  label: string;
  salaryIncome: number;
  housePropertyIncome: number;
  businessAndOtherIncome: number;
  grossTotalIncome: number;
  standardDeduction: number;
  exemptionTotal: number;
  chapterViaDeductions: number;
  employerNpsDeduction: number;
  taxableIncome: number;
  taxBeforeRebate: number;
  rebate: number;
  marginalRelief: number;
  surcharge: number;
  cess: number;
  totalTax: number;
  taxesAlreadyPaid: number;
  netPayable: number;
  refundDue: number;
  slabDetails: SlabCalculationDetail[];
  deductionBreakdown: Array<{ label: string; amount: number }>;
  notes: string[];
}

export interface TaxCalculationResult {
  fyRules: FinancialYearRules;
  oldRegime: RegimeBreakdown;
  newRegime: RegimeBreakdown;
  recommendedRegime: 'old' | 'new';
  taxSaving: number;
  eightyCInvested: number;
  eightyCEligible: number;
  eightyCRemaining: number;
  suggestions: string[];
}

export interface Form16ImportResult {
  fields: Partial<TaxCalculatorInput>;
  matchedItems: Array<{ label: string; value: number }>;
  summary: string[];
}

const STORAGE_TAX_HISTORY_KEY = 'u2app.taxCalculator.savedCalculations.v2';

@Injectable({ providedIn: 'root' })
export class TaxCalculatorService {
  getRulesForYear(fy?: FinancialYearKey): FinancialYearRules {
    return FINANCIAL_YEAR_RULES[fy ?? '2024-25'] ?? FINANCIAL_YEAR_RULES['2024-25'];
  }

  createDefaultInput(fy: FinancialYearKey = '2024-25'): TaxCalculatorInput {
    const rules = this.getRulesForYear(fy);
    return {
      financialYear: fy,
      assessmentLabel: rules.label,
      residencyStatus: 'resident',
      ageCategory: 'below60',
      employmentType: 'salaried',
      employmentCategory: 'salaried',
      regimePreference: 'compare',
      grossSalary: 1150000,
      bonusIncome: 0,
      perquisites: 0,
      hraExemption: 0,
      ltaExemption: 0,
      otherExemptions: 0,
      professionalTax: 0,
      netHousePropertyIncome: 0,
      selfOccupiedHomeLoanInterest: 0,
      businessIncome: 0,
      capitalGains: 0,
      interestIncome: 0,
      savingsInterest: 0,
      dividendIncome: 0,
      familyPension: 0,
      otherIncome: 0,
      epfContribution: 0,
      ppfInvestment: 0,
      elssInvestment: 0,
      lifeInsurancePremium: 0,
      housingPrincipalRepayment: 0,
      taxSaverFd: 0,
      nscInvestment: 0,
      tuitionFees: 0,
      other80C: 0,
      npsAdditional: 0,
      employerNpsContribution: 0,
      healthInsuranceSelfFamily: 0,
      healthInsuranceParents: 0,
      preventiveHealthCheckup: 0,
      parentsAreSenior: false,
      educationLoanInterest: 0,
      rent80GG: 0,
      donationAmount: 0,
      donationEligibility: '50',
      additionalDeductions: 0,
      disabilityType: 'none',
      tdsDeducted: 150000,
      advanceTaxPaid: 0,
      selfAssessmentTaxPaid: 0,
    };
  }

  createDefaultHousingLoan(): HousingLoanDetails {
    return {
      loanAmount: 0,
      outstandingAmount: 0,
      annualPrincipalRepaid: 0,
      annualInterestPaid: 0,
      loanStartDate: '',
      propertyType: 'residential',
      occupancyType: 'selfOccupied',
      ownershipPercent: 100,
      hasCoApplicant: false,
      coApplicantName: '',
    };
  }

  calculate(input: TaxCalculatorInput): TaxCalculationResult {
    const fyRules = this.getRulesForYear(input.financialYear);
    const oldRegime = this.calculateRegime(input, 'old', fyRules);
    const newRegime = this.calculateRegime(input, 'new', fyRules);
    const recommendedRegime = oldRegime.totalTax <= newRegime.totalTax ? 'old' : 'new';
    const taxSaving = Math.abs(oldRegime.totalTax - newRegime.totalTax);

    const eightyCInvested = this.getTotal80CInvested(input);
    const eightyCEligible = Math.min(eightyCInvested, fyRules.section80CLimit);
    const eightyCRemaining = Math.max(0, fyRules.section80CLimit - eightyCEligible);

    return {
      fyRules,
      oldRegime,
      newRegime,
      recommendedRegime,
      taxSaving,
      eightyCInvested,
      eightyCEligible,
      eightyCRemaining,
      suggestions: this.buildSuggestions(input, oldRegime, newRegime, recommendedRegime, fyRules),
    };
  }

  // ── Housing Loan Benefit Analysis ─────────────────────────────────────────

  analyzeHousingLoan(
    loan: HousingLoanDetails,
    fyRules: FinancialYearRules,
  ): {
    eligibleInterestOld: number;
    eligibleInterestNew: number;
    eligiblePrincipal80C: number;
    notes: string[];
  } {
    const share = Math.max(0, Math.min(100, loan.ownershipPercent || 100)) / 100;
    const myInterest = Math.round(this.clean(loan.annualInterestPaid) * share);
    const myPrincipal = Math.round(this.clean(loan.annualPrincipalRepaid) * share);
    const notes: string[] = [];

    if (myInterest === 0 && myPrincipal === 0) {
      return { eligibleInterestOld: 0, eligibleInterestNew: 0, eligiblePrincipal80C: 0, notes: [] };
    }

    if (loan.propertyType === 'underConstruction') {
      notes.push(
        'Under-construction property: Section 24(b) interest and 80C principal deductions are generally claimable only after possession/completion (pre-construction interest in 5 equal installments).',
      );
      return { eligibleInterestOld: 0, eligibleInterestNew: 0, eligiblePrincipal80C: 0, notes };
    }

    const eligiblePrincipal80C = Math.min(myPrincipal, fyRules.section80CLimit);
    if (loan.occupancyType === 'selfOccupied') {
      const eligibleInterestOld = Math.min(myInterest, fyRules.homeLoanSelfOccupiedCap);
      notes.push(
        `Self-occupied property: Up to ₹${this.formatCurrency(fyRules.homeLoanSelfOccupiedCap)} interest u/s 24(b) allowed under Old Regime (your ${loan.ownershipPercent}% share: ₹${this.formatCurrency(eligibleInterestOld)}). Disallowed under New Regime.`,
      );
      if (myPrincipal > 0) {
        notes.push(
          `Principal repaid (₹${this.formatCurrency(myPrincipal)}) qualifies u/s 80C within the ₹${this.formatCurrency(fyRules.section80CLimit)} combined limit (Old Regime only).`,
        );
      }
      return { eligibleInterestOld, eligibleInterestNew: 0, eligiblePrincipal80C, notes };
    }

    notes.push(
      `Let-out property: Full interest of ₹${this.formatCurrency(myInterest)} can be set off against rental income under both regimes (loss set-off against other heads capped at ₹2,00,000 in Old Regime; not allowed against salary in New Regime).`,
    );
    return {
      eligibleInterestOld: myInterest,
      eligibleInterestNew: myInterest,
      eligiblePrincipal80C,
      notes,
    };
  }

  // ── Missing Information & Validation Checker ──────────────────────────────

  getMissingInfoAlerts(
    input: TaxCalculatorInput,
    loan: HousingLoanDetails,
    docs: UploadedForm16Doc[],
  ): MissingInfoAlert[] {
    const alerts: MissingInfoAlert[] = [];

    if (!input.financialYear) {
      alerts.push({
        id: 'missing-fy',
        severity: 'warning',
        title: 'Financial Year not selected',
        message: 'Select the Financial Year to apply the exact statutory slabs and rebate limits.',
        targetStep: 1,
      });
    }

    if (docs.length > 0 && this.getTotal80CInvested(input) === 0 && input.healthInsuranceSelfFamily === 0) {
      alerts.push({
        id: 'missing-investments',
        severity: 'info',
        title: 'Investment details not entered',
        message: 'Form 16 is uploaded, but Section 80C / 80D investments are ₹0. Verify if you have unreported PPF, ELSS, LIC, or health insurance.',
        targetStep: 3,
      });
    }

    if (loan.loanAmount > 0 && loan.annualInterestPaid === 0) {
      alerts.push({
        id: 'missing-loan-interest',
        severity: 'warning',
        title: 'Home loan interest not provided',
        message: 'Housing loan amount is entered, but annual interest paid is ₹0. Add interest certificate values to evaluate Section 24(b) benefits.',
        targetStep: 5,
      });
    }

    if (input.grossSalary > 500000 && input.tdsDeducted === 0) {
      alerts.push({
        id: 'missing-tds',
        severity: 'warning',
        title: 'TDS deducted is ₹0 (Unconfirmed)',
        message: 'Confirm TDS deducted from Form 16 / Form 26AS so Tax Payable / Refund is accurate.',
        targetStep: 4,
      });
    }

    if (input.grossSalary === 0 && input.businessIncome === 0 && input.otherIncome === 0) {
      alerts.push({
        id: 'missing-income',
        severity: 'warning',
        title: 'No income entered',
        message: 'Upload Form 16 or enter Salary / Business / Other Income to compute tax.',
        targetStep: 2,
      });
    }

    return alerts;
  }

  // ── Form 16 Parsing (PDF + XLSX) ──────────────────────────────────────────

  async parseForm16File(file: File): Promise<{ doc: UploadedForm16Doc; review: Form16ReviewState }> {
    const ext = file.name.split('.').pop()?.toLowerCase() ?? '';
    let extractedText = '';
    const candidates = new Map<string, number>();
    const matchedItems: Array<{ label: string; value: number }> = [];

    if (ext === 'xlsx' || ext === 'xls') {
      const buffer = await file.arrayBuffer();
      const parsed = this.parseForm16Workbook(buffer);
      for (const [k, v] of Object.entries(parsed.fields)) {
        if (typeof v === 'number') candidates.set(k, v);
      }
      matchedItems.push(...parsed.matchedItems);
      extractedText = parsed.summary.join('\n');
    } else {
      const buffer = await file.arrayBuffer();
      extractedText = this.extractPdfText(buffer);
      this.extractForm16PatternsFromText(extractedText, candidates, matchedItems);
    }

    const detectedFy = this.detectFinancialYear(extractedText, file.name);
    const employerMatch = extractedText.match(/name\s+and\s+address\s+of\s+the\s+employer[:\s-]+([A-Za-z0-9 &.,()-]{3,60})/i);
    const employerName = employerMatch?.[1]?.trim();

    const fieldCatalog: Array<{ key: string; label: string }> = [
      { key: 'grossSalary', label: 'Gross Salary (Sec 17(1))' },
      { key: 'perquisites', label: 'Perquisites (Sec 17(2))' },
      { key: 'hraExemption', label: 'HRA Exemption (Sec 10(13A))' },
      { key: 'otherExemptions', label: 'Other Sec 10 Exemptions' },
      { key: 'professionalTax', label: 'Professional Tax (Sec 16(iii))' },
      { key: 'epfContribution', label: 'EPF / Section 80C' },
      { key: 'lifeInsurancePremium', label: 'Life Insurance Premium (80C)' },
      { key: 'npsAdditional', label: 'Additional NPS u/s 80CCD(1B)' },
      { key: 'healthInsuranceSelfFamily', label: 'Health Insurance u/s 80D' },
      { key: 'interestIncome', label: 'Income from Other Sources' },
      { key: 'tdsDeducted', label: 'Total TDS Deducted' },
    ];

    const fields: ExtractedForm16Field[] = [];
    const missingFields: string[] = [];

    for (const item of fieldCatalog) {
      const val = candidates.get(item.key);
      if (val !== undefined && val > 0) {
        fields.push({
          key: item.key,
          label: item.label,
          value: val,
          confidence: val > 0 ? 'high' : 'medium',
          selected: true,
        });
      } else if (['grossSalary', 'tdsDeducted', 'epfContribution', 'healthInsuranceSelfFamily'].includes(item.key)) {
        missingFields.push(item.label);
      }
    }

    const status: 'processed' | 'warning' = fields.length > 0 ? 'processed' : 'warning';
    const doc: UploadedForm16Doc = {
      id: `f16-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
      name: file.name,
      size: file.size,
      uploadedAt: 'Uploaded just now',
      extractedText: extractedText.slice(0, 25_000) || `[Uploaded Form 16: ${file.name}]`,
      employerName,
      financialYear: detectedFy,
      status,
      note:
        fields.length === 0
          ? 'PDF appears scanned or encrypted. You can use AI Assistant to analyze it or enter values manually.'
          : undefined,
    };

    const review: Form16ReviewState = {
      fileName: file.name,
      employerName,
      detectedFy,
      fields,
      missingFields,
      rawSummary:
        fields.length > 0
          ? [`Extracted ${fields.length} field(s) from ${file.name}. Please verify before applying.`]
          : [`No selectable numeric Form 16 fields detected in ${file.name}.`],
    };

    return { doc, review };
  }

  parseForm16Workbook(buffer: ArrayBuffer): Form16ImportResult {
    const workbook = XLSX.read(buffer, { type: 'array' });
    const candidates = new Map<string, number>();
    const matchedItems: Array<{ label: string; value: number }> = [];

    for (const sheetName of workbook.SheetNames) {
      const sheet = workbook.Sheets[sheetName];
      const rows = XLSX.utils.sheet_to_json<(string | number)[]>(sheet, {
        header: 1,
        raw: false,
        defval: '',
      });

      for (const row of rows) {
        const cells = row.map((cell) => String(cell ?? '').trim()).filter(Boolean);
        if (!cells.length) continue;

        const labelText = cells.join(' ').toLowerCase();
        const numericValues = cells
          .map((cell) => this.parseAmount(cell))
          .filter((value): value is number => value !== null);

        if (!numericValues.length) continue;

        const amount = numericValues[numericValues.length - 1];
        this.captureIfMatch(candidates, matchedItems, labelText, amount);
      }
    }

    const fields: Partial<TaxCalculatorInput> = {};
    this.assignIfPresent(fields, 'grossSalary', candidates, ['grossSalary', 'salary17_1']);
    this.assignIfPresent(fields, 'perquisites', candidates, ['perquisites']);
    this.assignIfPresent(fields, 'otherExemptions', candidates, ['allowanceExempt']);
    this.assignIfPresent(fields, 'professionalTax', candidates, ['professionalTax']);
    this.assignIfPresent(fields, 'tdsDeducted', candidates, ['tds']);
    this.assignIfPresent(fields, 'epfContribution', candidates, ['providentFund80c']);
    this.assignIfPresent(fields, 'lifeInsurancePremium', candidates, ['lifeInsurance80c']);
    this.assignIfPresent(fields, 'npsAdditional', candidates, ['nps80ccd1b']);
    this.assignIfPresent(fields, 'healthInsuranceSelfFamily', candidates, ['healthInsurance80d']);
    this.assignIfPresent(fields, 'interestIncome', candidates, ['otherSources']);
    this.assignIfPresent(fields, 'otherIncome', candidates, ['grossTotalIncomeOther']);

    const summary = [
      fields.grossSalary ? `Salary detected: ₹${this.formatCurrency(fields.grossSalary)}` : '',
      fields.tdsDeducted ? `TDS detected: ₹${this.formatCurrency(fields.tdsDeducted)}` : '',
      matchedItems.length ? `${matchedItems.length} Form 16 line items matched` : 'No recognizable Form 16 values found',
    ].filter(Boolean);

    return { fields, matchedItems, summary };
  }

  // ── Saved Calculations & History Persistence ──────────────────────────────

  loadSavedCalculations(): SavedTaxCalculation[] {
    if (typeof window === 'undefined') return [];
    try {
      const raw = localStorage.getItem(STORAGE_TAX_HISTORY_KEY);
      if (raw) {
        const parsed = JSON.parse(raw) as SavedTaxCalculation[];
        if (Array.isArray(parsed)) return parsed;
      }
    } catch {
      // ignore
    }
    return [];
  }

  saveCalculationsList(list: SavedTaxCalculation[]): void {
    if (typeof window === 'undefined') return;
    try {
      localStorage.setItem(STORAGE_TAX_HISTORY_KEY, JSON.stringify(list));
    } catch {
      // ignore
    }
  }

  // ── PDF & Excel Tax Report Generation ─────────────────────────────────────

  downloadPdfReport(
    title: string,
    input: TaxCalculatorInput,
    result: TaxCalculationResult,
    missingAlerts: MissingInfoAlert[],
  ): void {
    const doc = new jsPDF({ unit: 'pt', format: 'a4' });
    const rec = result.recommendedRegime === 'old' ? result.oldRegime : result.newRegime;

    doc.setFontSize(18);
    doc.setTextColor(79, 70, 229);
    doc.text('U2Tools AI Tax Calculator — Tax Estimate Report', 40, 44);

    doc.setFontSize(10);
    doc.setTextColor(100, 116, 139);
    doc.text(
      `Calculation: ${title}  |  ${result.fyRules.label}  |  Generated: ${new Date().toLocaleDateString('en-IN')}`,
      40,
      62,
    );
    doc.setTextColor(185, 28, 28);
    doc.text(
      'DISCLAIMER: This is an estimated tax calculation for planning purposes only and is not an official ITR or assessment.',
      40,
      78,
    );

    autoTable(doc, {
      startY: 94,
      head: [['Section 1 & 2: Taxpayer & Income Summary', 'Details / Amount (INR)']],
      body: [
        ['Financial Year / Assessment Year', result.fyRules.label],
        ['Residency / Age / Employment', `${input.residencyStatus} / ${input.ageCategory} / ${input.employmentCategory || input.employmentType}`],
        ['Recommended Regime', `${rec.label} (Saves ₹${this.formatCurrency(result.taxSaving)})`],
        ['Gross Salary + Bonus + Perquisites', `₹${this.formatCurrency(input.grossSalary + input.bonusIncome + input.perquisites)}`],
        ['Gross Total Income (Recommended)', `₹${this.formatCurrency(rec.grossTotalIncome)}`],
        ['Taxable Income (Recommended)', `₹${this.formatCurrency(rec.taxableIncome)}`],
      ],
      headStyles: { fillColor: [109, 40, 217] },
    });

    const afterSec1 = (doc as unknown as { lastAutoTable?: { finalY: number } }).lastAutoTable?.finalY ?? 260;

    autoTable(doc, {
      startY: afterSec1 + 16,
      head: [['Section 3 & 4: Old vs New Regime Comparison', 'Old Regime (INR)', 'New Regime (INR)']],
      body: [
        ['Gross Total Income', `₹${this.formatCurrency(result.oldRegime.grossTotalIncome)}`, `₹${this.formatCurrency(result.newRegime.grossTotalIncome)}`],
        ['Standard Deduction', `₹${this.formatCurrency(result.oldRegime.standardDeduction)}`, `₹${this.formatCurrency(result.newRegime.standardDeduction)}`],
        ['Exemptions (HRA, LTA, Sec 10)', `₹${this.formatCurrency(result.oldRegime.exemptionTotal)}`, `₹${this.formatCurrency(result.newRegime.exemptionTotal)}`],
        ['Chapter VI-A & NPS Deductions', `₹${this.formatCurrency(result.oldRegime.chapterViaDeductions + result.oldRegime.employerNpsDeduction)}`, `₹${this.formatCurrency(result.newRegime.chapterViaDeductions + result.newRegime.employerNpsDeduction)}`],
        ['Taxable Income', `₹${this.formatCurrency(result.oldRegime.taxableIncome)}`, `₹${this.formatCurrency(result.newRegime.taxableIncome)}`],
        ['Income Tax (Before Rebate)', `₹${this.formatCurrency(result.oldRegime.taxBeforeRebate)}`, `₹${this.formatCurrency(result.newRegime.taxBeforeRebate)}`],
        ['Rebate u/s 87A + Marginal Relief', `₹${this.formatCurrency(result.oldRegime.rebate + result.oldRegime.marginalRelief)}`, `₹${this.formatCurrency(result.newRegime.rebate + result.newRegime.marginalRelief)}`],
        ['Surcharge', `₹${this.formatCurrency(result.oldRegime.surcharge)}`, `₹${this.formatCurrency(result.newRegime.surcharge)}`],
        ['Health & Education Cess (4%)', `₹${this.formatCurrency(result.oldRegime.cess)}`, `₹${this.formatCurrency(result.newRegime.cess)}`],
        ['Total Tax Liability', `₹${this.formatCurrency(result.oldRegime.totalTax)}`, `₹${this.formatCurrency(result.newRegime.totalTax)}`],
        ['Taxes Already Paid (TDS + Advance)', `₹${this.formatCurrency(result.oldRegime.taxesAlreadyPaid)}`, `₹${this.formatCurrency(result.newRegime.taxesAlreadyPaid)}`],
        ['Tax Payable', `₹${this.formatCurrency(result.oldRegime.netPayable)}`, `₹${this.formatCurrency(result.newRegime.netPayable)}`],
        ['Expected Refund', `₹${this.formatCurrency(result.oldRegime.refundDue)}`, `₹${this.formatCurrency(result.newRegime.refundDue)}`],
      ],
      headStyles: { fillColor: [79, 70, 229] },
    });

    const afterSec2 = (doc as unknown as { lastAutoTable?: { finalY: number } }).lastAutoTable?.finalY ?? 560;

    autoTable(doc, {
      startY: afterSec2 + 16,
      head: [['Section 6: Recommendations & Missing Information']],
      body: [
        ...result.suggestions.map((s) => [`• ${s}`]),
        ...missingAlerts.map((a) => [`[Check] ${a.title}: ${a.message}`]),
      ],
      headStyles: { fillColor: [21, 128, 61] },
    });

    const safeName = title.replace(/[^a-zA-Z0-9_-]+/g, '_') || 'Tax_Estimate';
    doc.save(`${safeName}_${result.fyRules.fy}.pdf`);
  }

  downloadExcelReport(
    title: string,
    input: TaxCalculatorInput,
    result: TaxCalculationResult,
    missingAlerts: MissingInfoAlert[],
  ): void {
    const wb = XLSX.utils.book_new();

    const summaryRows = [
      { Field: 'Report Notice', Value: 'ESTIMATE ONLY — Not an official income-tax return or assessment' },
      { Field: 'Calculation Name', Value: title },
      { Field: 'Financial Year / AY', Value: result.fyRules.label },
      { Field: 'Residency Status', Value: input.residencyStatus },
      { Field: 'Age Category', Value: input.ageCategory },
      { Field: 'Employment Type', Value: input.employmentCategory || input.employmentType },
      { Field: 'Recommended Regime', Value: result.recommendedRegime === 'old' ? 'Old Tax Regime' : 'New Tax Regime' },
      { Field: 'Old Regime Total Tax (INR)', Value: result.oldRegime.totalTax },
      { Field: 'New Regime Total Tax (INR)', Value: result.newRegime.totalTax },
      { Field: 'Potential Tax Savings (INR)', Value: result.taxSaving },
    ];
    const ws1 = XLSX.utils.json_to_sheet(summaryRows);
    ws1['!cols'] = [{ wch: 34 }, { wch: 48 }];
    XLSX.utils.book_append_sheet(wb, ws1, 'Tax Summary');

    const compRows = [
      { Component: 'Gross Total Income', 'Old Regime (INR)': result.oldRegime.grossTotalIncome, 'New Regime (INR)': result.newRegime.grossTotalIncome },
      { Component: 'Standard Deduction', 'Old Regime (INR)': result.oldRegime.standardDeduction, 'New Regime (INR)': result.newRegime.standardDeduction },
      { Component: 'Exemptions', 'Old Regime (INR)': result.oldRegime.exemptionTotal, 'New Regime (INR)': result.newRegime.exemptionTotal },
      { Component: 'Chapter VI-A & Employer NPS', 'Old Regime (INR)': result.oldRegime.chapterViaDeductions + result.oldRegime.employerNpsDeduction, 'New Regime (INR)': result.newRegime.chapterViaDeductions + result.newRegime.employerNpsDeduction },
      { Component: 'Taxable Income', 'Old Regime (INR)': result.oldRegime.taxableIncome, 'New Regime (INR)': result.newRegime.taxableIncome },
      { Component: 'Tax Before Rebate', 'Old Regime (INR)': result.oldRegime.taxBeforeRebate, 'New Regime (INR)': result.newRegime.taxBeforeRebate },
      { Component: 'Rebate u/s 87A', 'Old Regime (INR)': result.oldRegime.rebate, 'New Regime (INR)': result.newRegime.rebate },
      { Component: 'Marginal Relief', 'Old Regime (INR)': result.oldRegime.marginalRelief, 'New Regime (INR)': result.newRegime.marginalRelief },
      { Component: 'Surcharge', 'Old Regime (INR)': result.oldRegime.surcharge, 'New Regime (INR)': result.newRegime.surcharge },
      { Component: 'Cess (4%)', 'Old Regime (INR)': result.oldRegime.cess, 'New Regime (INR)': result.newRegime.cess },
      { Component: 'Total Tax Liability', 'Old Regime (INR)': result.oldRegime.totalTax, 'New Regime (INR)': result.newRegime.totalTax },
      { Component: 'Taxes Paid (TDS + Advance + SA)', 'Old Regime (INR)': result.oldRegime.taxesAlreadyPaid, 'New Regime (INR)': result.newRegime.taxesAlreadyPaid },
      { Component: 'Tax Payable', 'Old Regime (INR)': result.oldRegime.netPayable, 'New Regime (INR)': result.newRegime.netPayable },
      { Component: 'Expected Refund', 'Old Regime (INR)': result.oldRegime.refundDue, 'New Regime (INR)': result.newRegime.refundDue },
    ];
    const ws2 = XLSX.utils.json_to_sheet(compRows);
    ws2['!cols'] = [{ wch: 32 }, { wch: 20 }, { wch: 20 }];
    XLSX.utils.book_append_sheet(wb, ws2, 'Regime Comparison');

    const notesRows = [
      ...result.suggestions.map((s, i) => ({ Type: `Recommendation ${i + 1}`, Details: s })),
      ...missingAlerts.map((a) => ({ Type: `Missing Info (${a.title})`, Details: a.message })),
    ];
    const ws3 = XLSX.utils.json_to_sheet(notesRows.length ? notesRows : [{ Type: 'Note', Details: 'No pending alerts.' }]);
    ws3['!cols'] = [{ wch: 28 }, { wch: 64 }];
    XLSX.utils.book_append_sheet(wb, ws3, 'AI Recommendations');

    const safeName = title.replace(/[^a-zA-Z0-9_-]+/g, '_') || 'Tax_Estimate';
    XLSX.writeFile(wb, `${safeName}_${result.fyRules.fy}.xlsx`);
  }

  // ── Core Regime Engine ────────────────────────────────────────────────────

  private calculateRegime(
    input: TaxCalculatorInput,
    regime: 'old' | 'new',
    rules: FinancialYearRules,
  ): RegimeBreakdown {
    const salaryBase =
      this.clean(input.grossSalary) + this.clean(input.bonusIncome) + this.clean(input.perquisites);
    const exemptionTotal =
      regime === 'old'
        ? this.clean(input.hraExemption) +
          this.clean(input.ltaExemption) +
          this.clean(input.otherExemptions)
        : 0;
    const standardDeduction = this.getStandardDeduction(input, regime, rules);
    const professionalTax = regime === 'old' ? Math.min(this.clean(input.professionalTax), 2500) : 0;
    const salaryIncome = Math.max(0, salaryBase - exemptionTotal - standardDeduction - professionalTax);

    const familyPension = this.getFamilyPensionTaxable(input, regime, rules);
    const housePropertyIncome =
      regime === 'old'
        ? this.clean(input.netHousePropertyIncome) -
          Math.min(this.clean(input.selfOccupiedHomeLoanInterest), rules.homeLoanSelfOccupiedCap)
        : Math.max(0, this.clean(input.netHousePropertyIncome));

    const businessAndOtherIncome =
      this.clean(input.businessIncome) +
      this.clean(input.capitalGains) +
      this.clean(input.interestIncome) +
      this.clean(input.dividendIncome) +
      this.clean(input.otherIncome) +
      familyPension;

    const grossTotalIncome = Math.max(0, salaryIncome + housePropertyIncome + businessAndOtherIncome);
    const deductionBreakdown = this.getDeductionBreakdown(input, regime, rules);
    const employerNpsDeduction = this.getEmployerNpsDeduction(input, regime, rules);
    const chapterViaDeductions =
      regime === 'old'
        ? deductionBreakdown
            .filter((d) => !d.label.includes('80CCD(2)'))
            .reduce((sum, item) => sum + item.amount, 0)
        : 0;

    const taxableIncome = Math.max(0, grossTotalIncome - chapterViaDeductions - employerNpsDeduction);
    const { tax: taxBeforeRebate, slabDetails } = this.getTaxFromSlabs(taxableIncome, input, regime, rules);
    const { rebate, marginalRelief } = this.getRebateAndMarginalRelief(
      taxableIncome,
      taxBeforeRebate,
      input,
      regime,
      rules,
    );
    const taxAfterRebate = Math.max(0, taxBeforeRebate - rebate - marginalRelief);
    const surcharge = this.getSurcharge(taxAfterRebate, taxableIncome, regime);
    const cess = (taxAfterRebate + surcharge) * rules.cessRate;
    const totalTax = this.roundToTen(taxAfterRebate + surcharge + cess);
    const taxesAlreadyPaid =
      this.clean(input.tdsDeducted) +
      this.clean(input.advanceTaxPaid) +
      this.clean(input.selfAssessmentTaxPaid ?? 0);
    const netBalance = totalTax - taxesAlreadyPaid;

    return {
      regime,
      label: regime === 'old' ? 'Old Regime' : 'New Regime',
      salaryIncome: this.round2(salaryIncome),
      housePropertyIncome: this.round2(housePropertyIncome),
      businessAndOtherIncome: this.round2(businessAndOtherIncome),
      grossTotalIncome: this.round2(grossTotalIncome),
      standardDeduction: this.round2(standardDeduction),
      exemptionTotal: this.round2(exemptionTotal),
      chapterViaDeductions: this.round2(chapterViaDeductions),
      employerNpsDeduction: this.round2(employerNpsDeduction),
      taxableIncome: this.round2(taxableIncome),
      taxBeforeRebate: this.round2(taxBeforeRebate),
      rebate: this.round2(rebate),
      marginalRelief: this.round2(marginalRelief),
      surcharge: this.round2(surcharge),
      cess: this.round2(cess),
      totalTax,
      taxesAlreadyPaid: this.round2(taxesAlreadyPaid),
      netPayable: netBalance > 0 ? this.round2(netBalance) : 0,
      refundDue: netBalance < 0 ? this.round2(Math.abs(netBalance)) : 0,
      slabDetails,
      deductionBreakdown,
      notes: this.getRegimeNotes(input, regime, rules),
    };
  }

  private getStandardDeduction(
    input: TaxCalculatorInput,
    regime: 'old' | 'new',
    rules: FinancialYearRules,
  ): number {
    const isSalariedOrPensioner =
      input.employmentType === 'salaried' ||
      input.employmentCategory === 'salaried' ||
      input.employmentCategory === 'pensioner';
    if (!isSalariedOrPensioner) return 0;
    const salaryBase =
      this.clean(input.grossSalary) + this.clean(input.bonusIncome) + this.clean(input.perquisites);
    if (salaryBase <= 0) return 0;
    const limit = regime === 'old' ? rules.oldStandardDeduction : rules.newStandardDeduction;
    return Math.min(salaryBase, limit);
  }

  private getFamilyPensionTaxable(
    input: TaxCalculatorInput,
    regime: 'old' | 'new',
    rules: FinancialYearRules,
  ): number {
    const pension = this.clean(input.familyPension);
    if (!pension) return 0;
    const cap = regime === 'old' ? rules.oldFamilyPensionCap : rules.newFamilyPensionCap;
    const deduction = Math.min(pension / 3, cap);
    return Math.max(0, pension - deduction);
  }

  getTotal80CInvested(input: TaxCalculatorInput): number {
    return (
      this.clean(input.epfContribution) +
      this.clean(input.ppfInvestment) +
      this.clean(input.elssInvestment) +
      this.clean(input.lifeInsurancePremium) +
      this.clean(input.housingPrincipalRepayment) +
      this.clean(input.taxSaverFd) +
      this.clean(input.nscInvestment) +
      this.clean(input.tuitionFees) +
      this.clean(input.other80C)
    );
  }

  private getDeductionBreakdown(
    input: TaxCalculatorInput,
    regime: 'old' | 'new',
    rules: FinancialYearRules,
  ): Array<{ label: string; amount: number }> {
    if (regime === 'new') {
      return [
        {
          label: 'Employer NPS u/s 80CCD(2)',
          amount: this.getEmployerNpsDeduction(input, 'new', rules),
        },
      ].filter((item) => item.amount > 0);
    }

    const investment80C = Math.min(this.getTotal80CInvested(input), rules.section80CLimit);
    const selfCap =
      input.ageCategory === 'below60' ? rules.section80DSelfBelow60 : rules.section80DSelfSenior;
    const parentCap = input.parentsAreSenior
      ? rules.section80DParentsSenior
      : rules.section80DParentsBelow60;
    const preventive = Math.min(
      this.clean(input.preventiveHealthCheckup ?? 0),
      rules.preventiveHealthCap,
    );
    const selfHealth = Math.min(this.clean(input.healthInsuranceSelfFamily) + preventive, selfCap);
    const parentHealth = Math.min(this.clean(input.healthInsuranceParents), parentCap);
    const healthInsurance = selfHealth + parentHealth;

    const savingsDeduction =
      input.ageCategory === 'below60'
        ? Math.min(this.clean(input.savingsInterest), 10000)
        : Math.min(this.clean(input.savingsInterest), 50000);
    const donationDeduction =
      this.clean(input.donationAmount) * (input.donationEligibility === '100' ? 1 : 0.5);

    return [
      { label: 'Section 80C investments', amount: investment80C },
      {
        label: 'Additional NPS u/s 80CCD(1B)',
        amount: Math.min(this.clean(input.npsAdditional), rules.section80CCD1BLimit),
      },
      {
        label: 'Employer NPS u/s 80CCD(2)',
        amount: this.getEmployerNpsDeduction(input, 'old', rules),
      },
      { label: 'Health insurance u/s 80D (incl. preventive)', amount: healthInsurance },
      { label: 'Education loan interest u/s 80E', amount: this.clean(input.educationLoanInterest) },
      { label: 'Rent deduction u/s 80GG', amount: Math.min(this.clean(input.rent80GG), 60000) },
      { label: 'Savings interest deduction (80TTA/80TTB)', amount: savingsDeduction },
      { label: 'Donations u/s 80G', amount: donationDeduction },
      { label: 'Disability deduction (80U)', amount: this.getDisabilityDeduction(input.disabilityType) },
      { label: 'Other deductions', amount: this.clean(input.additionalDeductions) },
    ].filter((item) => item.amount > 0);
  }

  private getEmployerNpsDeduction(
    input: TaxCalculatorInput,
    regime: 'old' | 'new',
    rules: FinancialYearRules,
  ): number {
    const salary = this.clean(input.grossSalary);
    const contribution = this.clean(input.employerNpsContribution);
    const capRate = regime === 'old' ? rules.oldEmployerNpsRate : rules.newEmployerNpsRate;
    return Math.min(contribution, salary * capRate);
  }

  private getTaxFromSlabs(
    taxableIncome: number,
    input: TaxCalculatorInput,
    regime: 'old' | 'new',
    rules: FinancialYearRules,
  ): { tax: number; slabDetails: SlabCalculationDetail[] } {
    const slabs =
      regime === 'old' ? this.getOldRegimeSlabs(input.ageCategory) : rules.newSlabs;
    let tax = 0;
    const slabDetails: SlabCalculationDetail[] = [];

    for (const slab of slabs) {
      if (taxableIncome <= slab.from) continue;
      const taxableAtThisRate = Math.min(taxableIncome, slab.to) - slab.from;
      const taxAmount = taxableAtThisRate * slab.rate;
      tax += taxAmount;
      slabDetails.push({
        rangeLabel:
          slab.to === Number.POSITIVE_INFINITY
            ? `Above ₹${this.formatCurrency(slab.from)}`
            : `₹${this.formatCurrency(slab.from)} – ₹${this.formatCurrency(slab.to)}`,
        taxableAmount: this.round2(taxableAtThisRate),
        ratePercent: Math.round(slab.rate * 100),
        taxAmount: this.round2(taxAmount),
      });
      if (taxableIncome <= slab.to) break;
    }

    return { tax, slabDetails };
  }

  private getOldRegimeSlabs(ageCategory: AgeCategory): Array<{ from: number; to: number; rate: number }> {
    if (ageCategory === 'superSenior') {
      return [
        { from: 0, to: 500000, rate: 0 },
        { from: 500000, to: 1000000, rate: 0.2 },
        { from: 1000000, to: Number.POSITIVE_INFINITY, rate: 0.3 },
      ];
    }
    if (ageCategory === 'senior') {
      return [
        { from: 0, to: 300000, rate: 0 },
        { from: 300000, to: 500000, rate: 0.05 },
        { from: 500000, to: 1000000, rate: 0.2 },
        { from: 1000000, to: Number.POSITIVE_INFINITY, rate: 0.3 },
      ];
    }
    return [
      { from: 0, to: 250000, rate: 0 },
      { from: 250000, to: 500000, rate: 0.05 },
      { from: 500000, to: 1000000, rate: 0.2 },
      { from: 1000000, to: Number.POSITIVE_INFINITY, rate: 0.3 },
    ];
  }

  private getRebateAndMarginalRelief(
    taxableIncome: number,
    taxBeforeRebate: number,
    input: TaxCalculatorInput,
    regime: 'old' | 'new',
    rules: FinancialYearRules,
  ): { rebate: number; marginalRelief: number } {
    if (input.residencyStatus !== 'resident') {
      return { rebate: 0, marginalRelief: 0 };
    }

    if (regime === 'old') {
      if (taxableIncome <= rules.oldRebateThreshold) {
        return { rebate: Math.min(taxBeforeRebate, rules.oldRebateMax), marginalRelief: 0 };
      }
      return { rebate: 0, marginalRelief: 0 };
    }

    // New Regime Section 87A rebate + marginal relief just above threshold
    if (taxableIncome <= rules.newRebateThreshold) {
      return { rebate: Math.min(taxBeforeRebate, rules.newRebateMax), marginalRelief: 0 };
    }

    const excessIncome = taxableIncome - rules.newRebateThreshold;
    if (taxBeforeRebate > excessIncome) {
      return { rebate: 0, marginalRelief: this.round2(taxBeforeRebate - excessIncome) };
    }

    return { rebate: 0, marginalRelief: 0 };
  }

  private getSurcharge(taxAfterRebate: number, taxableIncome: number, regime: 'old' | 'new'): number {
    const rate =
      regime === 'old'
        ? taxableIncome > 50000000
          ? 0.37
          : taxableIncome > 20000000
            ? 0.25
            : taxableIncome > 10000000
              ? 0.15
              : taxableIncome > 5000000
                ? 0.1
                : 0
        : taxableIncome > 20000000
          ? 0.25
          : taxableIncome > 10000000
            ? 0.15
            : taxableIncome > 5000000
              ? 0.1
              : 0;

    return taxAfterRebate * rate;
  }

  private getDisabilityDeduction(type: DisabilityType): number {
    if (type === 'disability') return 75000;
    if (type === 'severe') return 125000;
    return 0;
  }

  private buildSuggestions(
    input: TaxCalculatorInput,
    oldRegime: RegimeBreakdown,
    newRegime: RegimeBreakdown,
    recommendedRegime: 'old' | 'new',
    rules: FinancialYearRules,
  ): string[] {
    const suggestions: string[] = [];
    const eightyCUsed = Math.min(this.getTotal80CInvested(input), rules.section80CLimit);
    const eightyCGap = Math.max(0, rules.section80CLimit - eightyCUsed);
    const npsGap = Math.max(0, rules.section80CCD1BLimit - this.clean(input.npsAdditional));
    const selfCap =
      input.ageCategory === 'below60' ? rules.section80DSelfBelow60 : rules.section80DSelfSenior;
    const selfInsuranceGap = Math.max(0, selfCap - this.clean(input.healthInsuranceSelfFamily));

    if (recommendedRegime === 'old' && oldRegime.totalTax < newRegime.totalTax) {
      suggestions.push(
        `Old Regime saves ₹${this.formatCurrency(newRegime.totalTax - oldRegime.totalTax)} compared to New Regime for ${rules.label}.`,
      );
    } else if (recommendedRegime === 'new' && newRegime.totalTax < oldRegime.totalTax) {
      suggestions.push(
        `New Regime saves ₹${this.formatCurrency(oldRegime.totalTax - newRegime.totalTax)} compared to Old Regime for ${rules.label}.`,
      );
    }

    if (eightyCGap > 0) {
      suggestions.push(
        `Unused Section 80C limit: ₹${this.formatCurrency(eightyCGap)} available (PPF, ELSS, EPF/VPF, LIC, Home Loan Principal, Tuition Fees) under Old Regime.`,
      );
    }

    if (npsGap > 0) {
      suggestions.push(
        `Additional NPS contribution up to ₹${this.formatCurrency(npsGap)} can be claimed u/s 80CCD(1B) under Old Regime.`,
      );
    }

    if (selfInsuranceGap > 0 && input.residencyStatus === 'resident') {
      suggestions.push(
        `Up to ₹${this.formatCurrency(selfInsuranceGap)} remaining under Section 80D health insurance (includes ₹5,000 preventive health checkup).`,
      );
    }

    if (this.clean(input.employerNpsContribution) === 0 && input.employmentType === 'salaried') {
      suggestions.push(
        `Employer NPS u/s 80CCD(2) (up to ${Math.round(rules.newEmployerNpsRate * 100)}% of basic salary in New Regime) is one of the few deductions allowed in both regimes.`,
      );
    }

    return suggestions;
  }

  private getRegimeNotes(
    input: TaxCalculatorInput,
    regime: 'old' | 'new',
    rules: FinancialYearRules,
  ): string[] {
    const notes = [
      regime === 'new'
        ? `New Regime (${rules.label}): Standard deduction of ₹${this.formatCurrency(rules.newStandardDeduction)} for salaried/pensioners; Section 87A rebate up to ₹${this.formatCurrency(rules.newRebateMax)} for resident taxable income ≤ ₹${this.formatCurrency(rules.newRebateThreshold)} (with marginal relief).`
        : `Old Regime (${rules.label}): Standard deduction of ₹${this.formatCurrency(rules.oldStandardDeduction)}; allows HRA, LTA, Sec 80C (₹${this.formatCurrency(rules.section80CLimit)}), Sec 80D, 80CCD(1B), and Sec 24(b) home loan interest.`,
      'Total tax liability is rounded to the nearest ₹10 as per Section 288B.',
      'Estimated refund/payable is provisional and subject to official Form 26AS / AIS verification.',
    ];
    if (input.residencyStatus !== 'resident') {
      notes.push('Section 87A rebate is not applicable for Non-Resident Individuals (NRIs).');
    }
    return notes;
  }

  private extractPdfText(buffer: ArrayBuffer): string {
    const text = new TextDecoder('latin1').decode(new Uint8Array(buffer));
    const chunks: string[] = [];
    const literalRegex = /\(([^()\\]*(?:\\.[^()\\]*)*)\)\s*(?:Tj|TJ)/g;
    let match: RegExpExecArray | null;
    while ((match = literalRegex.exec(text)) !== null) {
      const cleaned = match[1]
        .replace(/\\n/g, '\n')
        .replace(/\\r/g, ' ')
        .replace(/\\t/g, ' ')
        .replace(/\\\(/g, '(')
        .replace(/\\\)/g, ')')
        .trim();
      if (cleaned.length > 0) chunks.push(cleaned);
    }
    return chunks.join(' ');
  }

  private extractForm16PatternsFromText(
    text: string,
    candidates: Map<string, number>,
    matchedItems: Array<{ label: string; value: number }>,
  ): void {
    const regexPairs: Array<{ key: string; regex: RegExp }> = [
      { key: 'grossSalary', regex: /(?:gross\s+salary|salary\s+as\s+per\s+provisions\s+contained\s+in\s+section\s+17\(1\))[^0-9]{0,40}([\d,]+(?:\.\d+)?)/i },
      { key: 'perquisites', regex: /(?:value\s+of\s+perquisites|17\(2\))[^0-9]{0,30}([\d,]+(?:\.\d+)?)/i },
      { key: 'hraExemption', regex: /(?:house\s+rent\s+allowance|10\(13a\))[^0-9]{0,30}([\d,]+(?:\.\d+)?)/i },
      { key: 'otherExemptions', regex: /(?:total\s+amount\s+of\s+exemption\s+claimed\s+under\s+section\s+10)[^0-9]{0,30}([\d,]+(?:\.\d+)?)/i },
      { key: 'professionalTax', regex: /(?:tax\s+on\s+employment|professional\s+tax)[^0-9]{0,30}([\d,]+(?:\.\d+)?)/i },
      { key: 'epfContribution', regex: /(?:deduction\s+in\s+respect\s+of\s+life\s+insurance|section\s+80c\b)[^0-9]{0,40}([\d,]+(?:\.\d+)?)/i },
      { key: 'npsAdditional', regex: /80ccd\(1b\)[^0-9]{0,30}([\d,]+(?:\.\d+)?)/i },
      { key: 'healthInsuranceSelfFamily', regex: /section\s+80d\b[^0-9]{0,30}([\d,]+(?:\.\d+)?)/i },
      { key: 'tdsDeducted', regex: /(?:total\s+tax\s+deducted|tax\s+deducted\s+at\s+source|net\s+tax\s+payable)[^0-9]{0,35}([\d,]+(?:\.\d+)?)/i },
    ];

    for (const pair of regexPairs) {
      const m = text.match(pair.regex);
      if (m?.[1]) {
        const val = this.parseAmount(m[1]);
        if (val !== null && val > 0) {
          candidates.set(pair.key, val);
          matchedItems.push({ label: pair.key, value: val });
        }
      }
    }
  }

  private detectFinancialYear(text: string, filename: string): FinancialYearKey | undefined {
    const combined = `${filename} ${text}`;
    if (/2025\s*[-–]\s*26|ay\s*2026\s*[-–]\s*27/i.test(combined)) return '2025-26';
    if (/2024\s*[-–]\s*25|ay\s*2025\s*[-–]\s*26/i.test(combined)) return '2024-25';
    if (/2023\s*[-–]\s*24|ay\s*2024\s*[-–]\s*25/i.test(combined)) return '2023-24';
    return undefined;
  }

  private captureIfMatch(
    candidates: Map<string, number>,
    matchedItems: Array<{ label: string; value: number }>,
    labelText: string,
    amount: number,
  ): void {
    const patterns: Array<{ key: string; test: RegExp }> = [
      { key: 'grossSalary', test: /gross salary/ },
      { key: 'salary17_1', test: /section 17\(1\)|17\(1\).*salary|salary as per provisions/ },
      { key: 'perquisites', test: /perquisites|17\(2\)/ },
      { key: 'allowanceExempt', test: /allowances?.*exempt|section 10/ },
      { key: 'professionalTax', test: /professional tax|tax on employment/ },
      { key: 'tds', test: /tax deducted|tds/ },
      { key: 'providentFund80c', test: /provident fund|80c/ },
      { key: 'lifeInsurance80c', test: /life insurance/ },
      { key: 'nps80ccd1b', test: /80ccd\(1b\)|nps/ },
      { key: 'healthInsurance80d', test: /80d|health insurance|medical insurance/ },
      { key: 'otherSources', test: /income from other sources|other sources/ },
      { key: 'grossTotalIncomeOther', test: /gross total income/ },
    ];

    for (const pattern of patterns) {
      if (pattern.test.test(labelText)) {
        candidates.set(pattern.key, amount);
        matchedItems.push({ label: pattern.key, value: amount });
      }
    }
  }

  private assignIfPresent(
    target: Partial<TaxCalculatorInput>,
    field: NumericFieldKey,
    source: Map<string, number>,
    candidateKeys: string[],
  ): void {
    for (const key of candidateKeys) {
      const value = source.get(key);
      if (value !== undefined) {
        (target as Record<string, unknown>)[field] = value;
        return;
      }
    }
  }

  private parseAmount(value: string): number | null {
    const normalized = value.replace(/,/g, '').replace(/inr|₹/gi, '').trim();
    if (!normalized) return null;
    if (!/^-?\d+(\.\d+)?$/.test(normalized)) return null;
    return Number(normalized);
  }

  private clean(value: number): number {
    return Number.isFinite(value) ? Math.max(value, -999999999) : 0;
  }

  private round2(value: number): number {
    return Math.round(value * 100) / 100;
  }

  private roundToTen(value: number): number {
    return Math.round(value / 10) * 10;
  }

  formatCurrency(value: number): string {
    return new Intl.NumberFormat('en-IN', { maximumFractionDigits: 0 }).format(Math.round(value));
  }
}
