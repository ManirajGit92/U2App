import { Injectable, computed, signal } from '@angular/core';
import { EditorTab, HtmlDocument, ViewMode } from '../models/html-viewer.models';

const STORAGE_DOCS_KEY = 'u2app.htmlViewer.documents.v2';
const STORAGE_ACTIVE_ID_KEY = 'u2app.htmlViewer.activeDocId.v2';
const STORAGE_VIEW_MODE_KEY = 'u2app.htmlViewer.viewMode.v2';

export const PLAYGROUND_DEMO_HTML = `<div class="hero-card">
  <header class="header">
    <nav class="navbar">
      <div class="brand">
        <span class="brand-badge">&lt;/&gt;</span>
        <span class="brand-title">HTML Playground</span>
      </div>
      <ul class="menu">
        <li><a href="#" class="active">Home</a></li>
        <li><a href="#">Playground</a></li>
        <li><a href="#">Tools</a></li>
        <li><a href="#">About</a></li>
      </ul>
    </nav>
  </header>
  <main class="content">
    <section class="hero">
      <span class="eyebrow">LIVE PLAYGROUND</span>
      <h1 class="title">Build HTML, CSS, and JavaScript <span class="accent">together</span></h1>
      <p class="description">
        Edit the structure, style it with the CSS panel, and add interactions with JavaScript.
      </p>
      <div class="actions">
        <button id="demo-btn" class="btn btn-primary">Click me</button>
        <p id="demo-output" class="output">Waiting for interaction...</p>
      </div>
    </section>
  </main>
</div>`;

export const PLAYGROUND_DEMO_CSS = `body {
  margin: 0;
  min-height: 100vh;
  background:
    radial-gradient(circle at 25% 15%, rgba(56, 189, 248, 0.28), transparent 40%),
    radial-gradient(circle at 80% 85%, rgba(168, 85, 247, 0.35), transparent 45%),
    linear-gradient(155deg, #061024 0%, #0d1638 52%, #1d1446 100%);
  color: #f8fafc;
  font-family: "Inter", "Segoe UI", sans-serif;
  display: flex;
  flex-direction: column;
}

.hero-card {
  flex: 1;
  display: flex;
  flex-direction: column;
  padding: 20px 28px 36px;
}

.navbar {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 16px;
  flex-wrap: wrap;
}

.brand {
  display: flex;
  align-items: center;
  gap: 10px;
  font-weight: 700;
  font-size: 1rem;
}

.brand-badge {
  display: inline-grid;
  place-items: center;
  width: 34px;
  height: 34px;
  border-radius: 10px;
  background: linear-gradient(135deg, #7c3aed, #6366f1);
  font-size: 0.85rem;
  font-weight: 800;
}

.menu {
  display: flex;
  align-items: center;
  gap: 8px;
  list-style: none;
  margin: 0;
  padding: 0;
}

.menu a {
  color: #cbd5e1;
  text-decoration: none;
  font-size: 0.88rem;
  font-weight: 500;
  padding: 7px 14px;
  border-radius: 999px;
  transition: all 0.2s ease;
}

.menu a.active,
.menu a:hover {
  background: linear-gradient(135deg, #7c3aed, #6366f1);
  color: #ffffff;
}

.content {
  flex: 1;
  display: grid;
  place-items: center;
  padding: 24px 0;
}

.hero {
  width: min(560px, 100%);
  padding: 36px 32px;
  border-radius: 22px;
  background: rgba(15, 23, 52, 0.65);
  border: 1px solid rgba(148, 163, 184, 0.22);
  box-shadow: 0 24px 60px rgba(4, 9, 28, 0.5);
  backdrop-filter: blur(12px);
}

.eyebrow {
  display: inline-block;
  margin-bottom: 14px;
  font-size: 0.78rem;
  font-weight: 700;
  letter-spacing: 0.16em;
  text-transform: uppercase;
  color: #7dd3fc;
}

.title {
  margin: 0 0 16px;
  font-size: clamp(2rem, 4.2vw, 2.8rem);
  line-height: 1.12;
  font-weight: 800;
}

.accent {
  background: linear-gradient(135deg, #c084fc, #818cf8);
  -webkit-background-clip: text;
  -webkit-text-fill-color: transparent;
}

.description {
  margin: 0 0 26px;
  font-size: 1rem;
  line-height: 1.6;
  color: #cbd5e1;
}

.actions {
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  gap: 14px;
}

.btn-primary {
  border: none;
  border-radius: 999px;
  padding: 12px 26px;
  background: linear-gradient(135deg, #7c3aed, #6366f1);
  color: #ffffff;
  font-size: 0.95rem;
  font-weight: 700;
  cursor: pointer;
  box-shadow: 0 10px 24px rgba(124, 58, 237, 0.4);
  transition: transform 0.15s ease, box-shadow 0.15s ease;
}

.btn-primary:hover {
  transform: translateY(-1px);
  box-shadow: 0 14px 30px rgba(124, 58, 237, 0.55);
}

.output {
  margin: 0;
  font-size: 0.98rem;
  font-weight: 700;
  color: #fde047;
}`;

export const PLAYGROUND_DEMO_JS = `const button = document.getElementById('demo-btn');
const output = document.getElementById('demo-output');
let clicks = 0;

if (button && output) {
  button.addEventListener('click', () => {
    clicks += 1;
    output.textContent = 'Clicked ' + clicks + ' time(s) at ' + new Date().toLocaleTimeString();
  });
}`;

const DEFAULT_TEMPLATES: Array<Omit<HtmlDocument, 'id' | 'createdAt' | 'updatedAt'>> = [
  {
    name: 'Playground Demo',
    html: PLAYGROUND_DEMO_HTML,
    css: PLAYGROUND_DEMO_CSS,
    js: PLAYGROUND_DEMO_JS,
  },
  {
    name: 'Email Template',
    html: `<div class="email-shell">
  <header class="email-header">
    <h1>Welcome to U2Tools</h1>
    <p>Your modern developer workspace is ready.</p>
  </header>
  <main class="email-body">
    <p>Hi there,</p>
    <p>Start building responsive templates, inspect HTML tags, and collaborate with the built-in AI assistant.</p>
    <a href="#" class="cta-btn">Launch Workspace</a>
  </main>
  <footer class="email-footer">
    <p>Sent with care by U2Tools Team</p>
  </footer>
</div>`,
    css: `body {
  margin: 0;
  min-height: 100vh;
  display: grid;
  place-items: center;
  padding: 24px;
  background: linear-gradient(135deg, #1e1b4b, #312e81);
  font-family: "Inter", sans-serif;
}
.email-shell {
  width: min(520px, 100%);
  background: #ffffff;
  border-radius: 18px;
  overflow: hidden;
  box-shadow: 0 20px 50px rgba(15, 23, 42, 0.35);
}
.email-header {
  background: linear-gradient(135deg, #7c3aed, #6366f1);
  color: #ffffff;
  padding: 28px;
}
.email-header h1 { margin: 0 0 6px; font-size: 1.5rem; }
.email-header p { margin: 0; opacity: 0.9; font-size: 0.92rem; }
.email-body { padding: 28px; color: #334155; line-height: 1.65; }
.cta-btn {
  display: inline-block;
  margin-top: 12px;
  padding: 11px 22px;
  border-radius: 10px;
  background: #6d28d9;
  color: #ffffff;
  text-decoration: none;
  font-weight: 600;
}
.email-footer {
  padding: 16px 28px;
  background: #f8fafc;
  color: #64748b;
  font-size: 0.82rem;
  border-top: 1px solid #e2e8f0;
}`,
    js: '',
  },
  {
    name: 'Landing Page',
    html: `<section class="landing">
  <div class="badge">NEW RELEASE 2.0</div>
  <h1>Ship faster with clean UI blocks</h1>
  <p>Compose interactive layouts in seconds with instant live preview and tag-level controls.</p>
  <div class="grid">
    <article class="feature-card">
      <h3>Live Preview</h3>
      <p>Instant feedback for HTML, CSS, and JS edits.</p>
    </article>
    <article class="feature-card">
      <h3>Tag Manager</h3>
      <p>Bulk rename or remove HTML tags safely.</p>
    </article>
  </div>
</section>`,
    css: `body {
  margin: 0;
  min-height: 100vh;
  background: linear-gradient(160deg, #0f172a, #1e1b4b);
  color: #f8fafc;
  font-family: "Inter", sans-serif;
  display: grid;
  place-items: center;
  padding: 24px;
}
.landing { max-width: 600px; text-align: center; }
.badge {
  display: inline-block;
  padding: 6px 14px;
  border-radius: 999px;
  background: rgba(139, 92, 246, 0.2);
  color: #c4b5fd;
  font-size: 0.75rem;
  font-weight: 700;
  letter-spacing: 0.1em;
}
h1 { font-size: 2.3rem; margin: 16px 0 10px; }
p { color: #cbd5e1; line-height: 1.6; }
.grid { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 14px; margin-top: 24px; }
.feature-card {
  padding: 18px;
  border-radius: 14px;
  background: rgba(255, 255, 255, 0.06);
  border: 1px solid rgba(255, 255, 255, 0.12);
  text-align: left;
}
.feature-card h3 { margin: 0 0 6px; color: #a78bfa; }
.feature-card p { margin: 0; font-size: 0.88rem; }`,
    js: '',
  },
  {
    name: 'Card Component',
    html: `<div class="profile-card">
  <div class="avatar">U2</div>
  <h2>Alex Rivera</h2>
  <p class="role">Frontend Architect</p>
  <p class="bio">Building accessible design systems and high-performance Angular interfaces.</p>
  <button id="follow-btn" class="follow-btn">Follow</button>
</div>`,
    css: `body {
  margin: 0;
  min-height: 100vh;
  display: grid;
  place-items: center;
  background: radial-gradient(circle at top, #312e81, #0f172a);
  font-family: "Inter", sans-serif;
}
.profile-card {
  width: 300px;
  padding: 28px 24px;
  border-radius: 20px;
  background: rgba(255, 255, 255, 0.96);
  color: #0f172a;
  text-align: center;
  box-shadow: 0 24px 48px rgba(0, 0, 0, 0.35);
}
.avatar {
  width: 64px;
  height: 64px;
  margin: 0 auto 14px;
  border-radius: 50%;
  display: grid;
  place-items: center;
  background: linear-gradient(135deg, #7c3aed, #6366f1);
  color: #fff;
  font-weight: 800;
  font-size: 1.2rem;
}
h2 { margin: 0; font-size: 1.25rem; }
.role { margin: 4px 0 12px; color: #6d28d9; font-weight: 600; font-size: 0.85rem; }
.bio { margin: 0 0 20px; color: #475569; font-size: 0.88rem; line-height: 1.5; }
.follow-btn {
  width: 100%;
  padding: 10px;
  border: none;
  border-radius: 10px;
  background: #6d28d9;
  color: #fff;
  font-weight: 600;
  cursor: pointer;
}`,
    js: `const btn = document.getElementById('follow-btn');
if (btn) {
  btn.addEventListener('click', () => {
    const following = btn.dataset.following === 'true';
    btn.dataset.following = String(!following);
    btn.textContent = following ? 'Follow' : 'Following ✓';
  });
}`,
  },
];

@Injectable({ providedIn: 'root' })
export class HtmlDocumentService {
  readonly documents = signal<HtmlDocument[]>([]);
  readonly activeDocumentId = signal<string>('');
  readonly searchQuery = signal<string>('');
  readonly viewMode = signal<ViewMode>('colored');

  readonly activeDocument = computed<HtmlDocument>(() => {
    const id = this.activeDocumentId();
    const list = this.documents();
    return (
      list.find((doc) => doc.id === id) ??
      list[0] ?? {
        id: 'empty',
        name: 'Untitled',
        html: '',
        css: '',
        js: '',
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      }
    );
  });

  readonly filteredDocuments = computed<HtmlDocument[]>(() => {
    const query = this.searchQuery().trim().toLowerCase();
    const list = this.documents();
    if (!query) {
      return list;
    }
    return list.filter((doc) => doc.name.toLowerCase().includes(query));
  });

  constructor() {
    this.loadFromStorage();
  }

  selectDocument(id: string): void {
    if (this.documents().some((d) => d.id === id)) {
      this.activeDocumentId.set(id);
      this.persistActiveId();
    }
  }

  createDocument(name?: string): HtmlDocument {
    const now = new Date().toISOString();
    const count = this.documents().length + 1;
    const newDoc: HtmlDocument = {
      id: `doc-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      name: (name || `HTML Document ${count}`).trim(),
      html: `<div class="container">\n  <h1>New HTML Document</h1>\n  <p>Start editing your HTML, CSS, and JavaScript here.</p>\n</div>`,
      css: `body {\n  margin: 0;\n  min-height: 100vh;\n  display: grid;\n  place-items: center;\n  background: linear-gradient(145deg, #0f172a, #1e1b4b);\n  color: #f8fafc;\n  font-family: "Inter", sans-serif;\n}\n\n.container {\n  padding: 32px;\n  border-radius: 16px;\n  background: rgba(255, 255, 255, 0.08);\n  border: 1px solid rgba(255, 255, 255, 0.14);\n}`,
      js: '',
      createdAt: now,
      updatedAt: now,
    };

    this.documents.update((list) => [newDoc, ...list]);
    this.activeDocumentId.set(newDoc.id);
    this.persistAll();
    return newDoc;
  }

  renameDocument(id: string, newName: string): void {
    const trimmed = newName.trim();
    if (!trimmed) return;

    this.documents.update((list) =>
      list.map((doc) =>
        doc.id === id ? { ...doc, name: trimmed, updatedAt: new Date().toISOString() } : doc,
      ),
    );
    this.persistDocuments();
  }

  deleteDocument(id: string): void {
    const remaining = this.documents().filter((doc) => doc.id !== id);
    if (remaining.length === 0) {
      const fresh = this.buildDefaultDocuments()[0];
      this.documents.set([fresh]);
      this.activeDocumentId.set(fresh.id);
    } else {
      this.documents.set(remaining);
      if (this.activeDocumentId() === id) {
        this.activeDocumentId.set(remaining[0].id);
      }
    }
    this.persistAll();
  }

  updateActiveCode(type: EditorTab, value: string): void {
    const activeId = this.activeDocumentId();
    const now = new Date().toISOString();

    this.documents.update((list) =>
      list.map((doc) =>
        doc.id === activeId
          ? {
              ...doc,
              [type]: value,
              updatedAt: now,
            }
          : doc,
      ),
    );
    this.persistDocuments();
  }

  updateActiveDocumentBundle(patch: Partial<Pick<HtmlDocument, 'html' | 'css' | 'js'>>): void {
    const activeId = this.activeDocumentId();
    const now = new Date().toISOString();

    this.documents.update((list) =>
      list.map((doc) =>
        doc.id === activeId
          ? {
              ...doc,
              html: patch.html !== undefined ? patch.html : doc.html,
              css: patch.css !== undefined ? patch.css : doc.css,
              js: patch.js !== undefined ? patch.js : doc.js,
              updatedAt: now,
            }
          : doc,
      ),
    );
    this.persistDocuments();
  }

  loadSampleIntoActive(): void {
    this.updateActiveDocumentBundle({
      html: PLAYGROUND_DEMO_HTML,
      css: PLAYGROUND_DEMO_CSS,
      js: PLAYGROUND_DEMO_JS,
    });
  }

  clearActiveDocument(): void {
    this.updateActiveDocumentBundle({
      html: '',
      css: '',
      js: '',
    });
  }

  setViewMode(mode: ViewMode): void {
    this.viewMode.set(mode);
    if (typeof window !== 'undefined') {
      try {
        localStorage.setItem(STORAGE_VIEW_MODE_KEY, mode);
      } catch {
        // Ignore storage quota errors
      }
    }
  }

  private buildDefaultDocuments(): HtmlDocument[] {
    const now = new Date().toISOString();
    return DEFAULT_TEMPLATES.map((tpl, idx) => ({
      id: `default-doc-${idx + 1}`,
      name: tpl.name,
      html: tpl.html,
      css: tpl.css,
      js: tpl.js,
      createdAt: now,
      updatedAt: now,
    }));
  }

  private loadFromStorage(): void {
    if (typeof window === 'undefined') {
      const defaults = this.buildDefaultDocuments();
      this.documents.set(defaults);
      this.activeDocumentId.set(defaults[0].id);
      return;
    }

    try {
      const savedMode = localStorage.getItem(STORAGE_VIEW_MODE_KEY);
      if (savedMode === 'colored' || savedMode === 'mono') {
        this.viewMode.set(savedMode);
      }

      const rawDocs = localStorage.getItem(STORAGE_DOCS_KEY);
      if (rawDocs) {
        const parsed = JSON.parse(rawDocs) as HtmlDocument[];
        if (Array.isArray(parsed) && parsed.length > 0) {
          this.documents.set(parsed);
          const savedActiveId = localStorage.getItem(STORAGE_ACTIVE_ID_KEY);
          if (savedActiveId && parsed.some((d) => d.id === savedActiveId)) {
            this.activeDocumentId.set(savedActiveId);
          } else {
            this.activeDocumentId.set(parsed[0].id);
          }
          return;
        }
      }
    } catch {
      // Fall back to default documents
    }

    const defaults = this.buildDefaultDocuments();
    this.documents.set(defaults);
    this.activeDocumentId.set(defaults[0].id);
    this.persistAll();
  }

  private persistAll(): void {
    this.persistDocuments();
    this.persistActiveId();
  }

  private persistDocuments(): void {
    if (typeof window === 'undefined') return;
    try {
      localStorage.setItem(STORAGE_DOCS_KEY, JSON.stringify(this.documents()));
    } catch {
      // Ignore storage quota errors
    }
  }

  private persistActiveId(): void {
    if (typeof window === 'undefined') return;
    try {
      localStorage.setItem(STORAGE_ACTIVE_ID_KEY, this.activeDocumentId());
    } catch {
      // Ignore storage quota errors
    }
  }
}
