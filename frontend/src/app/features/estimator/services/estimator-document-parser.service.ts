import { Injectable } from '@angular/core';
import * as XLSX from 'xlsx';
import { UploadedProjectDoc } from '../models/estimator.models';

const MAX_FILE_SIZE_BYTES = 20 * 1024 * 1024; // 20 MB
const ALLOWED_EXTENSIONS = new Set(['pdf', 'docx', 'xlsx', 'xls', 'txt', 'md', 'csv']);

@Injectable({ providedIn: 'root' })
export class EstimatorDocumentParserService {
  validateFile(file: File): string | null {
    if (file.size > MAX_FILE_SIZE_BYTES) {
      return `"${file.name}" exceeds the 20 MB maximum file size.`;
    }
    const ext = this.getExtension(file.name);
    if (!ALLOWED_EXTENSIONS.has(ext)) {
      return `"${file.name}" is not supported. Upload PDF, DOCX, XLSX, or TXT files.`;
    }
    return null;
  }

  async parseFile(file: File): Promise<UploadedProjectDoc> {
    const ext = this.getExtension(file.name);
    let extractedText = '';
    let extractionStatus: 'ready' | 'warning' = 'ready';
    let extractionNote: string | undefined;

    try {
      if (ext === 'txt' || ext === 'md' || ext === 'csv') {
        extractedText = await file.text();
      } else if (ext === 'xlsx' || ext === 'xls') {
        extractedText = await this.extractSpreadsheetText(file);
      } else if (ext === 'docx') {
        extractedText = await this.extractDocxText(file);
      } else if (ext === 'pdf') {
        extractedText = await this.extractPdfText(file);
      }

      extractedText = this.normalizeText(extractedText);

      if (extractedText.length < 20) {
        extractionStatus = 'warning';
        extractionNote =
          'Limited selectable text detected (scanned or compressed file). Add key notes in Business Notes for best accuracy.';
        if (!extractedText) {
          extractedText = `[Uploaded document: ${file.name} (${this.formatFileSize(file.size)})]`;
        }
      }
    } catch {
      extractionStatus = 'warning';
      extractionNote =
        'Could not fully parse binary layout client-side; filename metadata will be included in context.';
      extractedText = `[Uploaded document: ${file.name} (${this.formatFileSize(file.size)})]`;
    }

    return {
      id: `doc-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      name: file.name,
      size: file.size,
      extension: ext,
      uploadedAt: 'Uploaded just now',
      extractedText: extractedText.slice(0, 30_000),
      extractionStatus,
      extractionNote,
    };
  }

  formatFileSize(bytes: number): string {
    if (bytes < 1024) return `${bytes} B`;
    if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
    return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  }

  private getExtension(filename: string): string {
    return filename.split('.').pop()?.toLowerCase() ?? '';
  }

  private async extractSpreadsheetText(file: File): Promise<string> {
    const buffer = await file.arrayBuffer();
    const wb = XLSX.read(buffer, { type: 'array' });
    const sections: string[] = [];

    for (const sheetName of wb.SheetNames) {
      const sheet = wb.Sheets[sheetName];
      const csv = XLSX.utils.sheet_to_csv(sheet).trim();
      if (csv) {
        sections.push(`=== Sheet: ${sheetName} ===\n${csv}`);
      }
    }
    return sections.join('\n\n');
  }

  private async extractDocxText(file: File): Promise<string> {
    const buffer = await file.arrayBuffer();
    const bytes = new Uint8Array(buffer);

    // Attempt reading uncompressed XML text segments if present, or decode printable UTF-8 text
    const decoded = new TextDecoder('utf-8', { fatal: false }).decode(bytes);
    const xmlMatches = decoded.match(/<w:t[^>]*>([^<]+)<\/w:t>/g);
    if (xmlMatches && xmlMatches.length > 0) {
      return xmlMatches
        .map((m) => m.replace(/<[^>]+>/g, ''))
        .join(' ')
        .trim();
    }

    // Fallback: extract readable sentences from text streams
    const readable = decoded.match(/[A-Za-z0-9][A-Za-z0-9 ,.;:()\-_/]{12,}/g) ?? [];
    return readable.slice(0, 400).join('\n');
  }

  private async extractPdfText(file: File): Promise<string> {
    const buffer = await file.arrayBuffer();
    const text = new TextDecoder('latin1').decode(new Uint8Array(buffer));

    // Extract literal strings inside PDF text objects (BT ... ET)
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
        .replace(/\\\\/g, '\\')
        .trim();
      if (cleaned.length > 1 && /[A-Za-z0-9]/.test(cleaned)) {
        chunks.push(cleaned);
      }
    }

    return chunks.join(' ');
  }

  private normalizeText(raw: string): string {
    return raw
      .replace(/\r\n/g, '\n')
      .replace(/[ \t]{2,}/g, ' ')
      .replace(/\n{3,}/g, '\n\n')
      .trim();
  }
}
