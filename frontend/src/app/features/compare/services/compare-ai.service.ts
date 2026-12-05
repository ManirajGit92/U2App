import { Injectable } from '@angular/core';
import { environment } from '../../../../environments/environment';
import { CompareAiProposal, CompareDocument } from '../models/compare.models';

interface CompareAiJsonResponse {
  reply?: string;
  summary?: string;
  content1?: string | null;
  content2?: string | null;
}

@Injectable({ providedIn: 'root' })
export class CompareAiService {
  async askAssistant(
    prompt: string,
    doc: CompareDocument,
    history: Array<{ role: 'user' | 'assistant'; content: string }> = [],
  ): Promise<{ reply: string; proposal?: CompareAiProposal }> {
    const endpoints = this.getCandidateEndpoints();
    const systemInstructions = this.buildSystemPrompt(doc.mode);

    const userMessage = [
      `User Request: ${prompt}`,
      '',
      `Comparison Mode: ${doc.mode.toUpperCase()}`,
      `Document Name: ${doc.name}`,
      '',
      '--- CONTENT 1 ---',
      doc.content1 || '(empty)',
      '',
      '--- CONTENT 2 ---',
      doc.content2 || '(empty)',
    ].join('\n');

    const payload = {
      message: userMessage,
      history: history.slice(-6),
      system_instructions: systemInstructions,
    };

    let lastError = 'Could not reach the configured AI service.';

    for (const url of endpoints) {
      try {
        const controller = new AbortController();
        const timeoutId = setTimeout(() => controller.abort(), 30_000);

        const response = await fetch(url, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(payload),
          signal: controller.signal,
        });

        clearTimeout(timeoutId);

        if (!response.ok) {
          lastError = `AI service returned HTTP ${response.status}.`;
          continue;
        }

        const data = (await response.json()) as { response?: string };
        const rawText = (data?.response ?? '').trim();
        if (!rawText) {
          lastError = 'AI service returned an empty response.';
          continue;
        }

        return this.parseResponse(rawText, prompt, doc);
      } catch (err: unknown) {
        if (err instanceof Error) {
          lastError =
            err.name === 'AbortError'
              ? 'AI service timed out. Please try again.'
              : err.message;
        }
      }
    }

    throw new Error(`${lastError} Ensure the U2Tools AI backend is running and reachable.`);
  }

  private getCandidateEndpoints(): string[] {
    const isLocal =
      typeof window !== 'undefined' &&
      (window.location.hostname === 'localhost' || window.location.hostname === '127.0.0.1');

    const pythonBase = (environment.pythonApiBaseUrl || '').replace(/\/+$/, '');

    const candidates = isLocal
      ? [
          '/api/standup-ai/chat',
          'http://127.0.0.1:8000/api/standup-ai/chat',
          'http://localhost:8000/api/standup-ai/chat',
          pythonBase ? `${pythonBase}/api/standup-ai/chat` : '',
        ]
      : [
          pythonBase ? `${pythonBase}/api/standup-ai/chat` : '',
          '/api/standup-ai/chat',
        ];

    return candidates.filter((url, idx, arr) => Boolean(url) && arr.indexOf(url) === idx);
  }

  private buildSystemPrompt(mode: 'json' | 'text'): string {
    return `You are an expert developer assistant embedded inside the U2Tools Text / JSON Compare workspace (currently in ${mode.toUpperCase()} mode).

Analyze Content 1 and Content 2 and respond to the user's request (explaining differences, finding missing properties, fixing invalid JSON, formatting, merging, or updating).

Respond ONLY with a valid JSON object matching this schema:
{
  "reply": "Clear, concise answer or explanation for the user",
  "content1": null,
  "content2": null
}

Rules:
- If the user ONLY asks a question (e.g. explain differences, find missing properties, impact analysis), set "content1": null and "content2": null.
- If the user asks to modify, fix, format, or merge the content, provide the updated string(s) in "content1" and/or "content2" (for merge requests, put the merged result in "content2" unless the user specifies otherwise).
- Return ONLY valid JSON with no markdown code fences around the outer JSON object.`;
  }

  private parseResponse(
    rawText: string,
    prompt: string,
    doc: CompareDocument,
  ): { reply: string; proposal?: CompareAiProposal } {
    const cleaned = rawText
      .replace(/^```(?:json)?\s*/i, '')
      .replace(/\s*```$/i, '')
      .trim();

    let parsed: CompareAiJsonResponse | null = null;
    try {
      parsed = JSON.parse(cleaned) as CompareAiJsonResponse;
    } catch {
      const jsonMatch = cleaned.match(/\{[\s\S]*\}/);
      if (jsonMatch) {
        try {
          parsed = JSON.parse(jsonMatch[0]) as CompareAiJsonResponse;
        } catch {
          parsed = null;
        }
      }
    }

    if (!parsed) {
      return { reply: rawText };
    }

    const reply = (parsed.reply || parsed.summary || 'Analysis complete.').trim();
    const hasC1 = typeof parsed.content1 === 'string' && parsed.content1 !== doc.content1;
    const hasC2 = typeof parsed.content2 === 'string' && parsed.content2 !== doc.content2;

    if (!hasC1 && !hasC2) {
      return { reply };
    }

    return {
      reply,
      proposal: {
        id: `cmp-prop-${Date.now()}`,
        prompt,
        summary: reply,
        content1: hasC1 ? parsed.content1! : undefined,
        content2: hasC2 ? parsed.content2! : undefined,
        hasCodeChanges: true,
        status: 'pending',
        createdAt: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
      },
    };
  }
}
