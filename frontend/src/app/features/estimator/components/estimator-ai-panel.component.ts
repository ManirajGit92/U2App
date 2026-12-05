import {
  ChangeDetectionStrategy,
  Component,
  inject,
  input,
  output,
  signal,
} from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ToastService } from '../../../core/services/toast.service';
import { AiModel } from '../../standup-note/ai-assistant/ai-assistant.service';
import {
  AiEstimationProposal,
  ProjectEstimation,
} from '../models/estimator.models';
import { EstimatorAiService } from '../services/estimator-ai.service';

const QUICK_PROMPTS = [
  'Explain why User Authentication takes this effort',
  'Identify missing requirements & risks',
  'Compare Manual Developer vs OpenAI Codex',
  'Reduce testing effort by 10%',
  'Add an Audit Log & Activity History feature',
  'Which features need the most human review?',
];

@Component({
  selector: 'app-estimator-ai-panel',
  standalone: true,
  imports: [FormsModule],
  templateUrl: './estimator-ai-panel.component.html',
  styleUrls: ['./estimator-ai-panel.component.scss'],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class EstimatorAiPanelComponent {
  readonly aiSvc = inject(EstimatorAiService);
  private readonly toast = inject(ToastService);

  readonly project = input.required<ProjectEstimation>();
  readonly proposalAccepted = output<AiEstimationProposal>();

  readonly promptDraft = signal<string>('');
  readonly copiedMessageId = signal<string | null>(null);
  readonly quickPrompts = QUICK_PROMPTS;

  onModelChange(model: AiModel): void {
    this.aiSvc.setModel(model);
    this.toast.show('AI Model Updated', `Switched to ${model} (shared with Work Tracker AI).`, 'info');
  }

  startNewChat(): void {
    this.aiSvc.createNewSession(this.project().id);
  }

  async sendPrompt(text?: string): Promise<void> {
    const query = (text ?? this.promptDraft()).trim();
    if (!query || this.aiSvc.isProcessing()) return;
    if (!text) {
      this.promptDraft.set('');
    }
    await this.aiSvc.sendChatMessage(query, this.project());
  }

  acceptProposal(proposal: AiEstimationProposal): void {
    const session = this.aiSvc.activeSession();
    if (!session) return;
    this.aiSvc.markProposalStatus(session.id, proposal.id, 'accepted');
    this.proposalAccepted.emit(proposal);
  }

  rejectProposal(proposal: AiEstimationProposal): void {
    const session = this.aiSvc.activeSession();
    if (!session) return;
    this.aiSvc.markProposalStatus(session.id, proposal.id, 'rejected');
    this.toast.show('Proposal Rejected', 'Existing estimation values were not changed.', 'info');
  }

  copyMessage(id: string, text: string): void {
    navigator.clipboard
      .writeText(text)
      .then(() => {
        this.copiedMessageId.set(id);
        setTimeout(() => this.copiedMessageId.set(null), 1800);
      })
      .catch(() => {
        this.toast.show('Copy Failed', 'Unable to copy to clipboard.', 'error');
      });
  }
}
