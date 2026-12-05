import { Injectable, inject, signal } from '@angular/core';
import {
  AiAssistantService,
  ChatMessage,
} from '../../standup-note/ai-assistant/ai-assistant.service';
import {
  ExtractedForm16Field,
  FinancialYearKey,
  Form16ReviewState,
  HousingLoanDetails,
  MissingInfoAlert,
  TaxAiMessage,
  TaxAiProposal,
} from '../models/tax-calculator.models';
import {
  TaxCalculationResult,
  TaxCalculatorInput,
  TaxCalculatorService,
} from '../tax-calculator.service';

interface AiTaxChatPayload {
  reply?: string;
  updates?: Array<{
    field: string;
    label: string;
    oldValue?: number | string;
    newValue: number | string;
  }>;
}

interface AiForm16Payload {
  employerName?: string;
  financialYear?: FinancialYearKey;
  fields?: Array<{
    key: string;
    label: string;
    value: number;
    confidence?: 'high' | 'medium' | 'low';
  }>;
  missingFields?: string[];
}

@Injectable({ providedIn: 'root' })
export class TaxAiService {
  // Reuses existing Work Tracker / Standup Note AiAssistantService
  readonly sharedAi = inject(AiAssistantService);
  private readonly taxSvc = inject(TaxCalculatorService);

  readonly messages = signal<TaxAiMessage[]>([]);
  readonly isProcessing = signal<boolean>(false);

  async enhanceForm16ReviewWithAi(
    extractedText: string,
    baselineReview: Form16ReviewState,
  ): Promise<Form16ReviewState> {
    if (!extractedText || extractedText.length < 30) {
      return baselineReview;
    }

    const systemPrompt = `You are an Indian Income Tax Form 16 extraction assistant.
Extract numeric INR values from the provided Form 16 text into these exact keys when clearly present:
grossSalary, bonusIncome, perquisites, hraExemption, ltaExemption, otherExemptions, professionalTax, epfContribution, lifeInsurancePremium, npsAdditional, employerNpsContribution, healthInsuranceSelfFamily, interestIncome, tdsDeducted.

Respond ONLY with valid JSON:
{
  "employerName": "optional string",
  "financialYear": "2024-25" | "2025-26" | "2023-24",
  "fields": [
    { "key": "grossSalary", "label": "Gross Salary", "value": 1150000, "confidence": "high" }
  ],
  "missingFields": ["list of important fields not found"]
}
Never invent values. Only include values explicitly present in the text.`;

    try {
      const res = await this.sharedAi.sendPromptWithSystemInstructions(
        `Form 16 Text (${baselineReview.fileName}):\n${extractedText.slice(0, 12000)}`,
        [],
        systemPrompt,
      );
      const parsed = this.extractJson<AiForm16Payload>(res.text);
      if (!parsed?.fields || parsed.fields.length === 0) {
        return baselineReview;
      }

      const merged = new Map<string, ExtractedForm16Field>();
      for (const f of baselineReview.fields) {
        merged.set(f.key, f);
      }
      for (const aiField of parsed.fields) {
        if (typeof aiField.value === 'number' && aiField.value > 0) {
          merged.set(aiField.key, {
            key: aiField.key,
            label: aiField.label || aiField.key,
            value: Math.round(aiField.value),
            confidence: aiField.confidence ?? 'medium',
            selected: true,
          });
        }
      }

      return {
        ...baselineReview,
        employerName: parsed.employerName || baselineReview.employerName,
        detectedFy: parsed.financialYear || baselineReview.detectedFy,
        fields: Array.from(merged.values()),
        missingFields:
          parsed.missingFields && parsed.missingFields.length > 0
            ? parsed.missingFields
            : baselineReview.missingFields,
      };
    } catch {
      return baselineReview;
    }
  }

  async sendTaxQuestion(
    prompt: string,
    input: TaxCalculatorInput,
    loan: HousingLoanDetails,
    result: TaxCalculationResult,
    missingAlerts: MissingInfoAlert[],
  ): Promise<void> {
    const trimmed = prompt.trim();
    if (!trimmed || this.isProcessing()) return;

    const userMsg: TaxAiMessage = {
      id: `tax-u-${Date.now()}`,
      role: 'user',
      content: trimmed,
      timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
    };
    this.messages.update((list) => [...list, userMsg]);
    this.isProcessing.set(true);

    const systemPrompt = `You are an expert Indian Income Tax Planning AI Assistant embedded inside U2Tools AI Tax Calculator.
Always ground your explanation in the exact calculated numbers provided by the tax engine below—never contradict the statutory engine math.

Respond ONLY with valid JSON:
{
  "reply": "Clear, helpful, well-structured answer in INR (₹) for the user",
  "updates": [
    {
      "field": "exact TaxCalculatorInput field key e.g. ppfInvestment, npsAdditional, healthInsuranceSelfFamily, hraExemption, tdsDeducted",
      "label": "Human readable field label",
      "oldValue": 0,
      "newValue": 50000
    }
  ]
}
Rules:
- If the user is asking for explanations, regime comparison, or advice without asking to apply values, return "updates": [].
- If the user asks to apply/update a field, populate "updates" so the UI asks for explicit confirmation first.
- Always remind that calculations are estimates for planning and not an official ITR assessment when giving filing advice.`;

    const context = this.buildTaxContext(trimmed, input, loan, result, missingAlerts);
    const history: ChatMessage[] = this.messages()
      .slice(-7, -1)
      .map((m) => ({ id: m.id, role: m.role, content: m.content, timestamp: m.timestamp }));

    try {
      const aiRes = await this.sharedAi.sendPromptWithSystemInstructions(
        context,
        history,
        systemPrompt,
      );
      const parsed = this.extractJson<AiTaxChatPayload>(aiRes.text);
      const replyText = parsed?.reply?.trim() || aiRes.text.trim();
      const updates = Array.isArray(parsed?.updates) ? parsed.updates : [];

      const proposal: TaxAiProposal | undefined =
        updates.length > 0
          ? {
              id: `tax-prop-${Date.now()}`,
              summary: replyText,
              updates: updates.map((u) => ({
                field: u.field,
                label: u.label || u.field,
                oldValue:
                  u.oldValue ??
                  ((input as unknown as Record<string, number | string>)[u.field] ?? 0),
                newValue: u.newValue,
              })),
              status: 'pending',
            }
          : undefined;

      this.messages.update((list) => [
        ...list,
        {
          id: `tax-a-${Date.now() + 1}`,
          role: 'assistant',
          content: replyText,
          timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
          tokens: aiRes.totalTokens ?? aiRes.completionTokens,
          proposal,
        },
      ]);
    } catch (err: unknown) {
      // Provide an accurate engine-grounded fallback explanation even if AI backend is offline
      const fallback = this.buildOfflineFallbackAnswer(trimmed, input, result, missingAlerts);
      this.messages.update((list) => [
        ...list,
        {
          id: `tax-fb-${Date.now() + 1}`,
          role: 'assistant',
          content: fallback,
          timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
          isError: false,
        },
      ]);
    } finally {
      this.isProcessing.set(false);
    }
  }

  markProposalStatus(proposalId: string, status: 'accepted' | 'rejected'): void {
    this.messages.update((list) =>
      list.map((m) =>
        m.proposal && m.proposal.id === proposalId
          ? { ...m, proposal: { ...m.proposal, status } }
          : m,
      ),
    );
  }

  clearMessages(): void {
    this.messages.set([]);
  }

  private buildTaxContext(
    question: string,
    input: TaxCalculatorInput,
    loan: HousingLoanDetails,
    result: TaxCalculationResult,
    missingAlerts: MissingInfoAlert[],
  ): string {
    const fmt = (n: number) => `₹${this.taxSvc.formatCurrency(n)}`;
    return [
      `User Question: ${question}`,
      '',
      `Financial Year: ${result.fyRules.label}`,
      `Profile: Residency=${input.residencyStatus}, Age=${input.ageCategory}, Employment=${input.employmentCategory || input.employmentType}`,
      `Income: Gross Salary=${fmt(input.grossSalary)}, Bonus=${fmt(input.bonusIncome)}, Perquisites=${fmt(input.perquisites)}, Business=${fmt(input.businessIncome)}, Capital Gains=${fmt(input.capitalGains)}, Interest=${fmt(input.interestIncome)}, Other=${fmt(input.otherIncome)}`,
      `Exemptions: HRA=${fmt(input.hraExemption)}, LTA=${fmt(input.ltaExemption)}, Other Sec10=${fmt(input.otherExemptions)}, Prof Tax=${fmt(input.professionalTax)}`,
      `Investments: 80C Invested=${fmt(result.eightyCInvested)} (Eligible=${fmt(result.eightyCEligible)}, Remaining=${fmt(result.eightyCRemaining)}), NPS 80CCD(1B)=${fmt(input.npsAdditional)}, Employer NPS=${fmt(input.employerNpsContribution)}, 80D Self=${fmt(input.healthInsuranceSelfFamily)}, 80D Parents=${fmt(input.healthInsuranceParents)}`,
      `Housing Loan: Amount=${fmt(loan.loanAmount)}, Principal=${fmt(loan.annualPrincipalRepaid)}, Interest=${fmt(loan.annualInterestPaid)}, Occupancy=${loan.occupancyType}, Ownership=${loan.ownershipPercent}%`,
      `Taxes Paid: TDS=${fmt(input.tdsDeducted)}, Advance=${fmt(input.advanceTaxPaid)}, Self-Assessment=${fmt(input.selfAssessmentTaxPaid ?? 0)}`,
      '',
      `Old Regime: Taxable=${fmt(result.oldRegime.taxableIncome)}, Total Tax=${fmt(result.oldRegime.totalTax)}, Payable=${fmt(result.oldRegime.netPayable)}, Refund=${fmt(result.oldRegime.refundDue)}`,
      `New Regime: Taxable=${fmt(result.newRegime.taxableIncome)}, Total Tax=${fmt(result.newRegime.totalTax)}, Payable=${fmt(result.newRegime.netPayable)}, Refund=${fmt(result.newRegime.refundDue)}`,
      `Recommended Regime: ${result.recommendedRegime.toUpperCase()} (Savings: ${fmt(result.taxSaving)})`,
      missingAlerts.length
        ? `Missing Info Alerts: ${missingAlerts.map((a) => a.title).join('; ')}`
        : 'Missing Info Alerts: None',
    ].join('\n');
  }

  private buildOfflineFallbackAnswer(
    question: string,
    input: TaxCalculatorInput,
    result: TaxCalculationResult,
    missingAlerts: MissingInfoAlert[],
  ): string {
    const fmt = (n: number) => `₹${this.taxSvc.formatCurrency(n)}`;
    const rec = result.recommendedRegime === 'old' ? result.oldRegime : result.newRegime;
    const q = question.toLowerCase();

    if (q.includes('missing')) {
      return missingAlerts.length > 0
        ? `Missing / unconfirmed items:\n${missingAlerts.map((a) => `• ${a.title}: ${a.message}`).join('\n')}`
        : 'All core income, tax credit, and profile fields look complete for your current estimate.';
    }

    if (q.includes('reduce') || q.includes('save') || q.includes('invest')) {
      return `Tax-saving opportunities for ${result.fyRules.label}:\n${result.suggestions.map((s) => `• ${s}`).join('\n')}`;
    }

    return [
      `Summary for ${result.fyRules.label}:`,
      `• Recommended Regime: ${rec.label} (saves ${fmt(result.taxSaving)})`,
      `• Old Regime Tax: ${fmt(result.oldRegime.totalTax)} | New Regime Tax: ${fmt(result.newRegime.totalTax)}`,
      `• Taxes Paid (TDS + Advance): ${fmt(rec.taxesAlreadyPaid)}`,
      rec.refundDue > 0
        ? `• Expected Refund: ${fmt(rec.refundDue)}`
        : rec.netPayable > 0
          ? `• Remaining Tax Payable: ${fmt(rec.netPayable)}`
          : '• Balance: ₹0 (No additional tax payable)',
    ].join('\n');
  }

  private extractJson<T>(raw: string): T | null {
    const cleaned = raw
      .replace(/^```(?:json)?\s*/i, '')
      .replace(/\s*```$/i, '')
      .trim();
    try {
      return JSON.parse(cleaned) as T;
    } catch {
      const m = cleaned.match(/\{[\s\S]*\}/);
      if (m) {
        try {
          return JSON.parse(m[0]) as T;
        } catch {
          return null;
        }
      }
      return null;
    }
  }
}
