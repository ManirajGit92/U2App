export type EditorTab = 'html' | 'css' | 'js';
export type ViewMode = 'colored' | 'mono';
export type LayoutMode = 'split' | 'code-full' | 'preview-full';

export interface HtmlDocument {
  id: string;
  name: string;
  html: string;
  css: string;
  js: string;
  createdAt: string;
  updatedAt: string;
}

export interface TagSummary {
  tag: string;
  count: number;
}

export interface FoldRange {
  startLine: number;
  endLine: number;
  label: string;
  depth: number;
}

export interface HighlightToken {
  text: string;
  cssClass: string;
  tagColorClass?: string;
}

export interface AiCodeProposal {
  id: string;
  prompt: string;
  summary: string;
  html: string;
  css: string;
  js: string;
  status: 'pending' | 'applied' | 'rejected';
  createdAt: string;
}

export interface AiAssistantMessage {
  id: string;
  role: 'user' | 'assistant';
  text: string;
  timestamp: string;
  isError?: boolean;
  proposal?: AiCodeProposal;
}

export interface ConfirmDialogState {
  title: string;
  message: string;
  confirmLabel: string;
  variant: 'danger' | 'primary';
  onConfirm: () => void;
}
