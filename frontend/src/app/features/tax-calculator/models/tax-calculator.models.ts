export type FinancialYearKey = '2025-26' | '2024-25' | '2023-24';
export type ExtendedEmploymentType = 'salaried' | 'pensioner' | 'selfEmployed';
export type PropertyOccupancyType = 'selfOccupied' | 'letOut';
export type TaxInputMode = 'form16' | 'manual' | 'sample';

export interface TaxSlab {
  from: number;
  to: number;
  rate: number;
}

export interface FinancialYearRules {
  fy: FinancialYearKey;
  ay: string;
  label: string;
  oldStandardDeduction: number;
  newStandardDeduction: number;
  oldFamilyPensionCap: number;
  newFamilyPensionCap: number;
  oldEmployerNpsRate: number;
  newEmployerNpsRate: number;
  section80CLimit: number;
  section80CCD1BLimit: number;
  section80DSelfBelow60: number;
  section80DSelfSenior: number;
  section80DParentsBelow60: number;
  section80DParentsSenior: number;
  preventiveHealthCap: number;
  homeLoanSelfOccupiedCap: number;
  oldRebateThreshold: number;
  oldRebateMax: number;
  newRebateThreshold: number;
  newRebateMax: number;
  newSlabs: TaxSlab[];
  cessRate: number;
}

export interface HousingLoanDetails {
  loanAmount: number;
  outstandingAmount: number;
  annualPrincipalRepaid: number;
  annualInterestPaid: number;
  loanStartDate: string;
  propertyType: 'residential' | 'underConstruction' | 'affordable';
  occupancyType: PropertyOccupancyType;
  ownershipPercent: number;
  hasCoApplicant: boolean;
  coApplicantName: string;
}

export interface UploadedForm16Doc {
  id: string;
  name: string;
  size: number;
  uploadedAt: string;
  extractedText: string;
  employerName?: string;
  financialYear?: FinancialYearKey;
  status: 'processed' | 'warning';
  note?: string;
}

export interface ExtractedForm16Field {
  key: string;
  label: string;
  value: number;
  confidence: 'high' | 'medium' | 'low';
  selected: boolean;
}

export interface Form16ReviewState {
  fileName: string;
  employerName?: string;
  detectedFy?: FinancialYearKey;
  fields: ExtractedForm16Field[];
  missingFields: string[];
  rawSummary: string[];
}

export interface MissingInfoAlert {
  id: string;
  severity: 'warning' | 'info';
  title: string;
  message: string;
  targetStep: number;
}

export interface SlabCalculationDetail {
  rangeLabel: string;
  taxableAmount: number;
  ratePercent: number;
  taxAmount: number;
}

export interface SavedTaxCalculation {
  id: string;
  name: string;
  fy: FinancialYearKey;
  isDraft: boolean;
  createdAt: string;
  updatedAt: string;
  documents: UploadedForm16Doc[];
  housingLoan: HousingLoanDetails;
  preventiveHealthCheckup: number;
  selfAssessmentTaxPaid: number;
  employmentCategory: ExtendedEmploymentType;
  inputSnapshot: Record<string, unknown>;
  oldTax: number;
  newTax: number;
  recommendedRegime: 'old' | 'new';
  taxSaving: number;
}

export interface TaxAiProposal {
  id: string;
  summary: string;
  updates: Array<{
    field: string;
    label: string;
    oldValue: number | string;
    newValue: number | string;
  }>;
  status: 'pending' | 'accepted' | 'rejected';
}

export interface TaxAiMessage {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  timestamp: string;
  tokens?: number;
  isError?: boolean;
  proposal?: TaxAiProposal;
}
