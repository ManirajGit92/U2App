export type CompareMode = 'json' | 'text';
export type DiffKind = 'added' | 'removed' | 'modified';
export type FullscreenEditorTarget = 'none' | 'left' | 'right';

export interface CompareOptions {
  highlightDifferences: boolean;
  ignoreWhitespace: boolean;
  ignoreCase: boolean;
  compareJsonStructures: boolean;
  syncScroll: boolean;
}

export interface CompareDocument {
  id: string;
  name: string;
  mode: CompareMode;
  content1: string;
  content2: string;
  createdAt: string;
  updatedAt: string;
}

export interface DiffAnchor {
  leftLine: number;
  rightLine: number;
  kind: DiffKind;
  label?: string;
}

export interface InlineDiffResult {
  leftLineKinds: Record<number, DiffKind>;
  rightLineKinds: Record<number, DiffKind>;
  diffAnchors: DiffAnchor[];
  addedCount: number;
  removedCount: number;
  modifiedCount: number;
  totalDiffs: number;
  matchPercentage: number;
  leftJsonError: string | null;
  rightJsonError: string | null;
}

export interface CompareFoldRange {
  startLine: number;
  endLine: number;
  label: string;
  depth: number;
}

export interface CompareHighlightToken {
  text: string;
  cssClass: string;
}

export interface CompareAiProposal {
  id: string;
  prompt: string;
  summary: string;
  content1?: string;
  content2?: string;
  hasCodeChanges: boolean;
  status: 'pending' | 'applied' | 'rejected';
  createdAt: string;
}

export interface CompareAiMessage {
  id: string;
  role: 'user' | 'assistant';
  text: string;
  timestamp: string;
  isError?: boolean;
  proposal?: CompareAiProposal;
}

export interface CompareConfirmDialog {
  title: string;
  message: string;
  confirmLabel: string;
  variant: 'danger' | 'primary';
  onConfirm: () => void;
}
