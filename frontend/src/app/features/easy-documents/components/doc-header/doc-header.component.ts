import { Component, ElementRef, HostListener, OnDestroy, OnInit, ViewChild, effect, inject, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { AnnotationTool, EasyDocumentsService } from '../../easy-documents.service';
import { RouterLink } from '@angular/router';

@Component({
  selector: 'app-doc-header',
  standalone: true,
  imports: [CommonModule, RouterLink],
  template: `
    <header class="doc-header glass-card">
      <div class="header-left">
        <button class="hamburger-btn" (click)="docService.toggleSidebarMobile()" aria-label="Toggle Menu">
          <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
            <path d="M4 6h16M4 12h16M4 18h16"/>
          </svg>
        </button>
        <a routerLink="/" class="back-link" title="Back to U2Tools">
          <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
            <path d="M19 12H5m0 0l7-7m-7 7l7 7"/>
          </svg>
        </a>
        <h1 class="doc-title">{{ docService.config()?.title || docService.t('Documentation') }}</h1>

        <div class="page-tabs-wrapper desktop-only">
          @if (showTabArrows()) {
            <button
              type="button"
              class="tabs-nav-arrow"
              [disabled]="!canScrollLeft()"
              (click)="scrollTabs(-180)"
              title="Scroll pages left"
              aria-label="Scroll pages left"
            >
              ‹
            </button>
          }

          <nav class="page-tabs" #pageTabsNav (scroll)="updateTabsScrollState()">
            @for (page of docService.filteredPages(); track page.name; let i = $index) {
              <button
                type="button"
                class="tab-btn"
                [class.active]="docService.currentPageIndex() === i"
                (click)="docService.currentPageIndex.set(i)"
              >
                {{ page.name }}
              </button>
            }
          </nav>

          @if (showTabArrows()) {
            <button
              type="button"
              class="tabs-nav-arrow"
              [disabled]="!canScrollRight()"
              (click)="scrollTabs(180)"
              title="Scroll pages right"
              aria-label="Scroll pages right"
            >
              ›
            </button>
          }
        </div>
      </div>

      <div class="header-right">
        <div class="search-container">
          <input type="text" [placeholder]="docService.t('Search...')" (input)="onSearch($event)">
          <span class="search-icon">🔍</span>
        </div>

        @if (docService.activeAnnotationTool() !== 'none') {
          <div class="active-tool-pill" title="Annotation tool active">
            <span class="tool-color-dot" [style.background]="docService.annotationColor()"></span>
            <span>{{ getToolLabel(docService.activeAnnotationTool()) }}</span>
            <button type="button" class="pill-mini-btn" (click)="docService.undoAnnotation()" title="Undo">↩</button>
            <button type="button" class="pill-mini-btn" (click)="docService.clearAnnotations()" title="Clear All">🧹</button>
            <button type="button" class="pill-mini-btn close-tool" (click)="docService.setAnnotationTool('none')" title="Turn Off Tool">✕</button>
          </div>
        }

        <div class="controls-dropdown" #controlsDropdown>
          <button
            type="button"
            class="btn btn-secondary btn-sm controls-trigger"
            (click)="toggleControlsMenu($event)"
            [attr.aria-expanded]="showControlsDropdown"
          >
            <span>⚙️ Controls</span>
            <span class="caret" [class.open]="showControlsDropdown">▾</span>
          </button>

          @if (showControlsDropdown) {
            <div class="dropdown-menu controls-menu">
              <button type="button" class="menu-item" (click)="triggerUpload()">
                <span class="menu-icon">📤</span>
                <span class="menu-label">{{ docService.t('Upload 📤').replace(' 📤', '') }}</span>
              </button>

              <div class="menu-divider"></div>
              <div class="menu-section-title">{{ docService.t('Export ⬇️').replace(' ⬇️', '') }}</div>
              <button type="button" class="menu-item menu-sub-item" (click)="exportPDF()">
                <span class="menu-icon">📕</span>
                <span class="menu-label">{{ docService.t('PDF') }}</span>
              </button>
              <button type="button" class="menu-item menu-sub-item" (click)="exportWord()">
                <span class="menu-icon">📘</span>
                <span class="menu-label">{{ docService.t('Word') }}</span>
              </button>
              <button type="button" class="menu-item menu-sub-item" (click)="exportExcel()">
                <span class="menu-icon">📗</span>
                <span class="menu-label">{{ docService.t('Excel') }}</span>
              </button>

              <div class="menu-divider"></div>

              <button type="button" class="menu-item" (click)="toggleLanguage()">
                <span class="menu-icon">🌐</span>
                <span class="menu-label">Language: {{ docService.currentLanguage() === 'en' ? 'EN' : 'TA' }}</span>
              </button>

              <button type="button" class="menu-item" (click)="toggleTheme()">
                <span class="menu-icon">{{ docService.isDarkMode() ? '☀️' : '🌙' }}</span>
                <span class="menu-label">{{ docService.isDarkMode() ? 'Light Theme' : 'Dark Theme' }}</span>
              </button>

              <button type="button" class="menu-item" (click)="toggleFullScreen()">
                <span class="menu-icon">{{ isFullscreen() ? '🗗' : '⛶' }}</span>
                <span class="menu-label">{{ isFullscreen() ? 'Exit Full Screen' : 'Full Screen' }}</span>
              </button>

              <button type="button" class="menu-item" (click)="toggleImageFullSize()">
                <span class="menu-icon">🖼️</span>
                <span class="menu-label">Image Fit: {{ docService.isImageFullSize() ? 'Full Screen' : 'Default' }}</span>
              </button>

              <button type="button" class="menu-item" (click)="forceSync()">
                <span [class]="'sync-dot inline-dot ' + docService.syncStatus()"></span>
                <span class="menu-label">Sync: {{ getSyncText() }}</span>
              </button>

              <div class="menu-divider"></div>
              <div class="menu-section-title">Highlight / Explain Tools</div>

              <div class="annotation-tools-grid">
                <button
                  type="button"
                  class="tool-chip"
                  [class.active]="docService.activeAnnotationTool() === 'pen'"
                  (click)="selectAnnotationTool('pen')"
                  title="Freehand Pen"
                >
                  ✏️ Pen
                </button>
                <button
                  type="button"
                  class="tool-chip"
                  [class.active]="docService.activeAnnotationTool() === 'marker'"
                  (click)="selectAnnotationTool('marker')"
                  title="Highlighter Marker"
                >
                  🖍️ Marker
                </button>
                <button
                  type="button"
                  class="tool-chip"
                  [class.active]="docService.activeAnnotationTool() === 'laser'"
                  (click)="selectAnnotationTool('laser')"
                  title="Laser Pointer"
                >
                  🔴 Laser
                </button>
                <button
                  type="button"
                  class="tool-chip"
                  [class.active]="docService.activeAnnotationTool() === 'text'"
                  (click)="selectAnnotationTool('text')"
                  title="Add Text Note"
                >
                  🔤 Text
                </button>
              </div>

              <div class="color-picker-row">
                <span class="color-label">Color</span>
                <div class="color-swatches">
                  @for (c of presetColors; track c) {
                    <button
                      type="button"
                      class="color-swatch"
                      [style.background]="c"
                      [class.selected]="docService.annotationColor() === c"
                      (click)="docService.setAnnotationColor(c)"
                      [title]="c"
                    ></button>
                  }
                  <input
                    type="color"
                    class="custom-color-input"
                    [value]="docService.annotationColor()"
                    (input)="onColorInput($event)"
                    title="Custom color"
                  />
                </div>
              </div>

              <div class="annotation-actions-row">
                <button type="button" class="mini-action-btn" (click)="docService.undoAnnotation()">↩️ Undo</button>
                <button type="button" class="mini-action-btn" (click)="docService.clearAnnotations()">🧹 Clear</button>
                @if (docService.activeAnnotationTool() !== 'none') {
                  <button type="button" class="mini-action-btn off-btn" (click)="docService.setAnnotationTool('none')">✕ Off</button>
                }
              </div>
            </div>
          }
        </div>
      </div>
    </header>
  `,
  styles: [`
    .doc-header {
      position: fixed;
      top: 0;
      left: 0;
      right: 0;
      height: 64px;
      display: flex;
      align-items: center;
      justify-content: space-between;
      padding: 0 16px;
      z-index: 1000;
      border-radius: 0;
      border-bottom: 1px solid var(--border-color);
      backdrop-filter: blur(10px);
    }

    .header-left {
      display: flex;
      align-items: center;
      gap: 14px;
      flex: 1;
      min-width: 0;
      margin-right: 12px;
    }

    .back-link {
      color: var(--text-secondary);
      transition: color 0.2s;
      display: inline-flex;
      align-items: center;
      flex-shrink: 0;
    }

    .back-link:hover {
      color: var(--accent-primary);
    }

    .doc-title {
      font-size: 1.2rem;
      font-weight: 700;
      margin: 0;
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
      max-width: 190px;
      flex-shrink: 0;
    }

    .hamburger-btn {
      display: none;
      background: transparent;
      border: none;
      color: var(--text-primary);
      cursor: pointer;
      padding: 8px;
      flex-shrink: 0;
    }

    .page-tabs-wrapper {
      display: flex;
      align-items: center;
      gap: 4px;
      flex: 1;
      min-width: 0;
    }

    .page-tabs {
      display: flex;
      align-items: center;
      gap: 6px;
      overflow-x: auto;
      scrollbar-width: none;
      -ms-overflow-style: none;
      scroll-behavior: smooth;
      flex: 1;
      min-width: 0;
    }

    .page-tabs::-webkit-scrollbar {
      display: none;
    }

    .tabs-nav-arrow {
      width: 26px;
      height: 28px;
      border-radius: 6px;
      border: 1px solid var(--border-color);
      background: var(--bg-surface);
      color: var(--text-primary);
      font-size: 1.05rem;
      font-weight: 700;
      line-height: 1;
      cursor: pointer;
      display: inline-flex;
      align-items: center;
      justify-content: center;
      flex-shrink: 0;
      transition: all 0.2s;
    }

    .tabs-nav-arrow:hover:not(:disabled) {
      background: var(--accent-surface, rgba(99, 102, 241, 0.12));
      color: var(--accent-primary, #6366f1);
      border-color: var(--accent-primary, #6366f1);
    }

    .tabs-nav-arrow:disabled {
      opacity: 0.35;
      cursor: default;
    }

    .tab-btn {
      padding: 6px 12px;
      padding-bottom: 5px;
      border-radius: 8px;
      border: none;
      background: transparent;
      color: var(--text-secondary);
      cursor: pointer;
      font-weight: 500;
      white-space: nowrap;
      flex-shrink: 0;
      transition: all 0.2s;
    }

    .tab-btn.active {
      background: var(--accent-surface);
      color: var(--accent-primary);
    }

    .header-right {
      display: flex;
      align-items: center;
      gap: 12px;
      flex-shrink: 0;
    }

    /* Sync Status Badge */
    .sync-badge {
      display: inline-flex;
      align-items: center;
      gap: 6px;
      padding: 6px 12px;
      border-radius: 20px;
      font-size: 0.76rem;
      font-weight: 700;
      background: rgba(148, 163, 184, 0.06);
      border: 1px solid var(--border-color, rgba(148, 163, 184, 0.15));
      cursor: pointer;
      user-select: none;
    }
    .sync-badge:hover {
      background: rgba(148, 163, 184, 0.12);
    }
    .sync-dot {
      width: 8px;
      height: 8px;
      border-radius: 50%;
      background: #94a3b8;
    }
    
    .sync-badge.synced {
      color: #10b981;
    }
    .sync-badge.synced .sync-dot {
      background: #10b981;
    }
    
    .sync-badge.syncing {
      color: #3b82f6;
    }
    .sync-badge.syncing .sync-dot {
      background: #3b82f6;
      animation: pulse 1.2s infinite alternate;
    }
    
    .sync-badge.offline {
      color: #64748b;
    }
    .sync-badge.offline .sync-dot {
      background: #64748b;
    }
    
    .sync-badge.failed {
      color: #ef4444;
    }
    .sync-badge.failed .sync-dot {
      background: #ef4444;
    }

    @keyframes pulse {
      0% { opacity: 0.3; transform: scale(0.9); }
      100% { opacity: 1; transform: scale(1.1); }
    }

    .search-container {
      position: relative;
    }

    .search-container input {
      padding: 8px 12px 8px 12px;
      border-radius: 8px;
      border: 1px solid var(--border-color);
      background: var(--bg-surface);
      color: var(--text-primary);
      width: 200px;
    }

    .search-icon {
      position: absolute;
      right: 12px;
      top: 50%;
      transform: translateY(-50%);
      font-size: 0.8rem;
    }

    .icon-btn {
      background: transparent;
      border: none;
      font-size: 1.1rem;
      cursor: pointer;
      padding: 8px;
      border-radius: 8px;
      transition: background 0.2s;
    }

    .icon-btn:hover {
      background: var(--accent-surface);
    }

    .controls-dropdown {
      position: relative;
    }

    .controls-trigger {
      display: inline-flex;
      align-items: center;
      gap: 6px;
      padding: 7px 12px;
      border-radius: 8px;
      font-weight: 600;
    }

    .controls-trigger .caret {
      font-size: 0.75rem;
      transition: transform 0.2s;
      display: inline-block;
    }

    .controls-trigger .caret.open {
      transform: rotate(180deg);
    }

    .dropdown-menu {
      position: absolute;
      top: 100%;
      right: 0;
      margin-top: 8px;
      background: var(--bg-card, var(--bg-surface));
      border: 1px solid var(--border-color);
      border-radius: 12px;
      box-shadow: 0 12px 30px rgba(15, 23, 42, 0.18);
      padding: 8px;
      display: flex;
      flex-direction: column;
      gap: 2px;
      min-width: 210px;
      z-index: 1200;
    }

    .menu-section-title {
      font-size: 0.72rem;
      font-weight: 700;
      text-transform: uppercase;
      letter-spacing: 0.05em;
      color: var(--text-secondary);
      padding: 4px 10px 2px;
    }

    .menu-divider {
      height: 1px;
      background: var(--border-color);
      margin: 4px 0;
    }

    .dropdown-menu .menu-item {
      padding: 8px 10px;
      border-radius: 8px;
      border: none;
      background: transparent;
      color: var(--text-primary);
      cursor: pointer;
      text-align: left;
      display: flex;
      align-items: center;
      gap: 10px;
      font-size: 0.86rem;
      font-weight: 500;
      transition: background 0.15s;
    }

    .dropdown-menu .menu-sub-item {
      padding-left: 18px;
    }

    .dropdown-menu .menu-item:hover {
      background: var(--accent-surface, rgba(99, 102, 241, 0.1));
    }

    .menu-icon {
      width: 18px;
      text-align: center;
      flex-shrink: 0;
    }

    .inline-dot {
      margin: 0 5px;
      flex-shrink: 0;
    }

    .inline-dot.synced { background: #10b981; }
    .inline-dot.syncing { background: #3b82f6; }
    .inline-dot.offline { background: #64748b; }
    .inline-dot.failed { background: #ef4444; }

    .active-tool-pill {
      display: inline-flex;
      align-items: center;
      gap: 6px;
      padding: 4px 10px;
      border-radius: 999px;
      background: rgba(99, 102, 241, 0.12);
      border: 1px solid rgba(99, 102, 241, 0.35);
      font-size: 0.78rem;
      font-weight: 700;
      color: var(--text-primary);
    }

    .tool-color-dot {
      width: 10px;
      height: 10px;
      border-radius: 50%;
      border: 1px solid rgba(255, 255, 255, 0.6);
    }

    .pill-mini-btn {
      background: transparent;
      border: none;
      cursor: pointer;
      padding: 2px 4px;
      border-radius: 4px;
      color: inherit;
      font-size: 0.78rem;
      line-height: 1;
    }

    .pill-mini-btn:hover {
      background: rgba(99, 102, 241, 0.2);
    }

    .pill-mini-btn.close-tool:hover {
      background: rgba(239, 68, 68, 0.2);
      color: #ef4444;
    }

    .annotation-tools-grid {
      display: grid;
      grid-template-columns: repeat(2, 1fr);
      gap: 6px;
      padding: 4px 4px 6px;
    }

    .tool-chip {
      padding: 7px 8px;
      border-radius: 8px;
      border: 1px solid var(--border-color);
      background: var(--bg-surface);
      color: var(--text-primary);
      font-size: 0.8rem;
      font-weight: 600;
      cursor: pointer;
      display: flex;
      align-items: center;
      justify-content: center;
      gap: 4px;
      transition: all 0.15s;
    }

    .tool-chip:hover {
      border-color: var(--accent-primary, #6366f1);
    }

    .tool-chip.active {
      background: var(--accent-primary, #6366f1);
      border-color: var(--accent-primary, #6366f1);
      color: #ffffff;
    }

    .color-picker-row {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 8px;
      padding: 4px 6px 6px;
    }

    .color-label {
      font-size: 0.76rem;
      font-weight: 600;
      color: var(--text-secondary);
    }

    .color-swatches {
      display: flex;
      align-items: center;
      gap: 5px;
    }

    .color-swatch {
      width: 18px;
      height: 18px;
      border-radius: 50%;
      border: 2px solid transparent;
      cursor: pointer;
      padding: 0;
      transition: transform 0.15s;
    }

    .color-swatch:hover {
      transform: scale(1.15);
    }

    .color-swatch.selected {
      border-color: var(--text-primary);
      box-shadow: 0 0 0 2px rgba(99, 102, 241, 0.35);
    }

    .custom-color-input {
      width: 22px;
      height: 22px;
      padding: 0;
      border: none;
      background: transparent;
      cursor: pointer;
    }

    .annotation-actions-row {
      display: flex;
      gap: 6px;
      padding: 2px 4px 4px;
    }

    .mini-action-btn {
      flex: 1;
      padding: 6px 8px;
      border-radius: 7px;
      border: 1px solid var(--border-color);
      background: var(--bg-surface);
      color: var(--text-primary);
      font-size: 0.76rem;
      font-weight: 600;
      cursor: pointer;
    }

    .mini-action-btn:hover {
      background: var(--accent-surface, rgba(99, 102, 241, 0.1));
    }

    .mini-action-btn.off-btn {
      color: #ef4444;
      border-color: rgba(239, 68, 68, 0.35);
    }

    @media (max-width: 1024px) {
      .desktop-only {
        display: none !important;
      }
      .hamburger-btn {
        display: block;
      }
      .search-container input {
        width: 120px;
      }
    }

    @media (max-width: 640px) {
      .doc-header {
        padding: 0 8px;
      }
      .btn-sm {
        padding: 4px 8px;
        font-size: 0.7rem;
      }
      .search-container {
        display: none;
      }
      .sync-badge {
        padding: 4px 8px;
      }
      .sync-text {
        display: none;
      }
    }
  `]
})
export class DocHeaderComponent implements OnInit, OnDestroy {
  docService = inject(EasyDocumentsService);
  showControlsDropdown = false;
  isFullscreen = signal<boolean>(false);

  showTabArrows = signal<boolean>(false);
  canScrollLeft = signal<boolean>(false);
  canScrollRight = signal<boolean>(false);

  readonly presetColors = ['#ef4444', '#facc15', '#22c55e', '#3b82f6', '#8b5cf6', '#f97316'];

  @ViewChild('pageTabsNav') pageTabsNav?: ElementRef<HTMLElement>;
  @ViewChild('controlsDropdown') controlsDropdown?: ElementRef<HTMLElement>;

  private resizeObserver?: ResizeObserver;

  constructor() {
    effect(() => {
      // Re-evaluate tab overflow whenever filtered pages change
      this.docService.filteredPages();
      setTimeout(() => this.updateTabsScrollState(), 50);
    });
  }

  ngOnInit() {
    document.addEventListener('fullscreenchange', this.onFullscreenChange);
    window.addEventListener('resize', this.onWindowResize);
    setTimeout(() => {
      const el = this.pageTabsNav?.nativeElement;
      if (el && typeof ResizeObserver !== 'undefined') {
        this.resizeObserver = new ResizeObserver(() => this.updateTabsScrollState());
        this.resizeObserver.observe(el);
      }
      this.updateTabsScrollState();
    }, 100);
  }

  ngOnDestroy() {
    document.removeEventListener('fullscreenchange', this.onFullscreenChange);
    window.removeEventListener('resize', this.onWindowResize);
    this.resizeObserver?.disconnect();
  }

  @HostListener('document:click', ['$event'])
  onDocumentClick(event: MouseEvent) {
    if (!this.showControlsDropdown) return;
    const container = this.controlsDropdown?.nativeElement;
    if (container && !container.contains(event.target as Node)) {
      this.showControlsDropdown = false;
    }
  }

  onFullscreenChange = () => {
    this.isFullscreen.set(!!document.fullscreenElement);
  };

  onWindowResize = () => {
    this.updateTabsScrollState();
  };

  toggleControlsMenu(event: MouseEvent) {
    event.stopPropagation();
    this.showControlsDropdown = !this.showControlsDropdown;
  }

  updateTabsScrollState() {
    const el = this.pageTabsNav?.nativeElement;
    if (!el) {
      this.showTabArrows.set(false);
      return;
    }
    const hasOverflow = el.scrollWidth > el.clientWidth + 2;
    this.showTabArrows.set(hasOverflow);
    this.canScrollLeft.set(el.scrollLeft > 2);
    this.canScrollRight.set(el.scrollLeft + el.clientWidth < el.scrollWidth - 2);
  }

  scrollTabs(delta: number) {
    const el = this.pageTabsNav?.nativeElement;
    if (!el) return;
    el.scrollBy({ left: delta, behavior: 'smooth' });
    setTimeout(() => this.updateTabsScrollState(), 250);
  }

  onSearch(event: any) {
    this.docService.setSearchQuery(event.target.value);
  }

  triggerUpload() {
    this.showControlsDropdown = false;
    if (confirm('Upload a new Excel file? Current content will be replaced.')) {
      const input = document.createElement('input');
      input.type = 'file';
      input.accept = '.xlsx, .xls';
      input.onchange = (e: any) => {
        const file = e.target.files[0];
        if (file) {
          this.docService.parseExcel(file);
        }
      };
      input.click();
    }
  }

  exportPDF() {
    this.showControlsDropdown = false;
    this.docService.exportToPDF();
  }

  exportWord() {
    this.showControlsDropdown = false;
    this.docService.exportToWord();
  }

  exportExcel() {
    this.showControlsDropdown = false;
    this.docService.exportToExcel();
  }

  toggleLanguage() {
    this.docService.toggleLanguage();
  }

  toggleTheme() {
    this.docService.toggleDarkMode();
  }

  toggleImageFullSize() {
    this.docService.toggleImageFullSize();
  }

  selectAnnotationTool(tool: AnnotationTool) {
    this.docService.setAnnotationTool(tool);
    this.showControlsDropdown = false;
  }

  onColorInput(event: Event) {
    const val = (event.target as HTMLInputElement).value;
    if (val) {
      this.docService.setAnnotationColor(val);
    }
  }

  getToolLabel(tool: AnnotationTool): string {
    switch (tool) {
      case 'pen': return 'Pen';
      case 'marker': return 'Marker';
      case 'laser': return 'Laser';
      case 'text': return 'Text';
      default: return '';
    }
  }

  async toggleFullScreen() {
    this.showControlsDropdown = false;
    try {
      if (!document.fullscreenElement) {
        await document.documentElement.requestFullscreen();
      } else {
        await document.exitFullscreen();
      }
    } catch (err) {
      console.error('Fullscreen toggle failed:', err);
    }
  }

  forceSync() {
    this.showControlsDropdown = false;
    const uid = this.docService['authService'].user()?.uid;
    if (!uid) {
      alert('Please sign in to sync documentation to the cloud.');
      return;
    }
    this.docService.syncToFirebase().then(() => {
      alert('Sync completed successfully.');
    }).catch(() => {
      alert('Sync failed.');
    });
  }

  getSyncText(): string {
    const status = this.docService.syncStatus();
    switch (status) {
      case 'synced': return 'Synced';
      case 'syncing': return 'Syncing...';
      case 'failed': return 'Failed';
      default: return 'Offline';
    }
  }
}
