import { Injectable } from '@angular/core';
import { environment } from '../../../../environments/environment';
import { AiCodeProposal, HtmlDocument } from '../models/html-viewer.models';

interface AiCodeJsonResponse {
  summary?: string;
  html?: string;
  css?: string;
  js?: string;
}

@Injectable({ providedIn: 'root' })
export class HtmlAiService {
  async requestCodeModification(
    prompt: string,
    doc: HtmlDocument,
    history: Array<{ role: 'user' | 'assistant'; content: string }> = [],
  ): Promise<AiCodeProposal> {
    const endpoints = this.getCandidateEndpoints();
    const systemInstructions = this.buildSystemPrompt();

    const userMessage = [
      `User Request: ${prompt}`,
      '',
      'Current Document Name: ' + doc.name,
      '',
      '--- CURRENT HTML ---',
      doc.html || '(empty)',
      '',
      '--- CURRENT CSS ---',
      doc.css || '(empty)',
      '',
      '--- CURRENT JAVASCRIPT ---',
      doc.js || '(empty)',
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

        const parsed = this.parseAiResponse(rawText, doc);
        return {
          id: `proposal-${Date.now()}`,
          prompt,
          summary: parsed.summary || 'Proposed code updates ready to review.',
          html: parsed.html ?? doc.html,
          css: parsed.css ?? doc.css,
          js: parsed.js ?? doc.js,
          status: 'pending',
          createdAt: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
        };
      } catch (err: unknown) {
        if (err instanceof Error) {
          lastError =
            err.name === 'AbortError'
              ? 'AI service timed out. Please try again.'
              : err.message;
        }
      }
    }

    throw new Error(
      `${lastError} Ensure the U2Tools AI backend is running and reachable.`,
    );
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

  private buildSystemPrompt(): string {
    return `You are an expert HTML, CSS, and JavaScript frontend engineer embedded inside the U2Tools HTML Viewer.

Your job is to modify the user's current HTML, CSS, and JavaScript according to their natural-language request.

Respond ONLY with a valid JSON object matching this exact schema:
{
  "summary": "Brief 1-2 sentence explanation of the changes made",
  "html": "Complete updated HTML body fragment (do not include <html>, <head>, or <body> wrappers)",
  "css": "Complete updated CSS",
  "js": "Complete updated JavaScript"
}

Rules:
- Return ONLY valid JSON. Do not wrap in markdown code fences or add commentary outside the JSON.
- Preserve existing working features and IDs unless the user explicitly asks to remove or replace them.
- Keep HTML clean, semantic, properly indented (2 spaces), and responsive.
- If a section (html, css, or js) does not need changes, return its existing content unchanged.`;
  }

  private parseAiResponse(rawText: string, fallbackDoc: HtmlDocument): AiCodeJsonResponse {
    const cleaned = rawText
      .replace(/^```(?:json)?\s*/i, '')
      .replace(/\s*```$/i, '')
      .trim();

    try {
      const parsed = JSON.parse(cleaned) as AiCodeJsonResponse;
      if (
        parsed &&
        (typeof parsed.html === 'string' ||
          typeof parsed.css === 'string' ||
          typeof parsed.js === 'string')
      ) {
        return {
          summary: parsed.summary || 'Updated code based on your request.',
          html: typeof parsed.html === 'string' ? parsed.html : fallbackDoc.html,
          css: typeof parsed.css === 'string' ? parsed.css : fallbackDoc.css,
          js: typeof parsed.js === 'string' ? parsed.js : fallbackDoc.js,
        };
      }
    } catch {
      // Try extracting JSON object embedded in text
      const jsonMatch = cleaned.match(/\{[\s\S]*\}/);
      if (jsonMatch) {
        try {
          const parsed = JSON.parse(jsonMatch[0]) as AiCodeJsonResponse;
          return {
            summary: parsed.summary || 'Updated code based on your request.',
            html: typeof parsed.html === 'string' ? parsed.html : fallbackDoc.html,
            css: typeof parsed.css === 'string' ? parsed.css : fallbackDoc.css,
            js: typeof parsed.js === 'string' ? parsed.js : fallbackDoc.js,
          };
        } catch {
          // Fall through to code-block extraction
        }
      }
    }

    // Fallback: extract fenced html/css/js blocks if the model returned markdown
    const htmlMatch = rawText.match(/```html\s*([\s\S]*?)```/i);
    const cssMatch = rawText.match(/```css\s*([\s\S]*?)```/i);
    const jsMatch = rawText.match(/```(?:js|javascript)\s*([\s\S]*?)```/i);

    if (htmlMatch || cssMatch || jsMatch) {
      return {
        summary: 'Proposed code updates extracted from AI response.',
        html: htmlMatch ? htmlMatch[1].trim() : fallbackDoc.html,
        css: cssMatch ? cssMatch[1].trim() : fallbackDoc.css,
        js: jsMatch ? jsMatch[1].trim() : fallbackDoc.js,
      };
    }

    throw new Error('AI response could not be parsed into HTML/CSS/JS updates.');
  }
}
