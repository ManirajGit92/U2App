import {
  AfterViewInit,
  Component,
  ElementRef,
  OnDestroy,
  ViewChild,
  effect,
  inject,
  signal,
} from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { EasyDocumentsService } from '../../easy-documents.service';

interface Point {
  x: number;
  y: number;
}

interface StrokeAnnotation {
  kind: 'pen' | 'marker';
  color: string;
  points: Point[];
}

interface TextAnnotation {
  kind: 'text';
  color: string;
  x: number;
  y: number;
  text: string;
}

type PersistedAnnotation = StrokeAnnotation | TextAnnotation;

interface LaserPoint {
  x: number;
  y: number;
  createdAt: number;
}

@Component({
  selector: 'app-doc-annotation-overlay',
  standalone: true,
  imports: [CommonModule, FormsModule],
  template: `
    <div
      class="annotation-layer"
      #layerRef
      [class.is-active]="docService.activeAnnotationTool() !== 'none'"
      [class.cursor-pen]="docService.activeAnnotationTool() === 'pen'"
      [class.cursor-marker]="docService.activeAnnotationTool() === 'marker'"
      [class.cursor-laser]="docService.activeAnnotationTool() === 'laser'"
      [class.cursor-text]="docService.activeAnnotationTool() === 'text'"
    >
      <canvas
        #staticCanvas
        class="annotation-canvas"
      ></canvas>

      <canvas
        #liveCanvas
        class="annotation-canvas live-canvas"
        (pointerdown)="onPointerDown($event)"
        (pointermove)="onPointerMove($event)"
        (pointerup)="onPointerUp($event)"
        (pointerleave)="onPointerLeave()"
      ></canvas>

      @if (textEditor(); as editor) {
        <div
          class="floating-text-input"
          [style.left.px]="editor.x"
          [style.top.px]="editor.y"
          (pointerdown)="$event.stopPropagation()"
        >
          <input
            #textInputRef
            type="text"
            [(ngModel)]="draftText"
            [style.color]="docService.annotationColor()"
            placeholder="Type note & press Enter..."
            (keydown.enter)="commitText()"
            (keydown.escape)="cancelText()"
          />
          <button type="button" class="text-ok-btn" (click)="commitText()" title="Apply Text">✓</button>
          <button type="button" class="text-cancel-btn" (click)="cancelText()" title="Cancel">✕</button>
        </div>
      }
    </div>
  `,
  styles: [`
    .annotation-layer {
      position: absolute;
      inset: 0;
      width: 100%;
      height: 100%;
      pointer-events: none;
      z-index: 40;
      overflow: hidden;
    }

    .annotation-layer.is-active {
      pointer-events: auto;
      touch-action: none;
    }

    .annotation-canvas {
      position: absolute;
      top: 0;
      left: 0;
      width: 100%;
      height: 100%;
      pointer-events: none;
    }

    .annotation-layer.is-active .live-canvas {
      pointer-events: auto;
    }

    .annotation-layer.cursor-pen .live-canvas {
      cursor: crosshair;
    }

    .annotation-layer.cursor-marker .live-canvas {
      cursor: cell;
    }

    .annotation-layer.cursor-laser .live-canvas {
      cursor: none;
    }

    .annotation-layer.cursor-text .live-canvas {
      cursor: text;
    }

    .floating-text-input {
      position: absolute;
      z-index: 50;
      display: flex;
      align-items: center;
      gap: 4px;
      background: rgba(15, 23, 42, 0.92);
      border: 1px solid rgba(99, 102, 241, 0.6);
      border-radius: 8px;
      padding: 4px 6px;
      box-shadow: 0 8px 20px rgba(0, 0, 0, 0.35);
      transform: translateY(-50%);
    }

    .floating-text-input input {
      background: transparent;
      border: none;
      outline: none;
      font-size: 0.95rem;
      font-weight: 700;
      min-width: 190px;
      padding: 2px 4px;
    }

    .floating-text-input input::placeholder {
      color: #94a3b8;
      font-weight: 400;
    }

    .text-ok-btn,
    .text-cancel-btn {
      border: none;
      border-radius: 6px;
      width: 24px;
      height: 24px;
      cursor: pointer;
      font-weight: 700;
      font-size: 0.8rem;
      display: inline-flex;
      align-items: center;
      justify-content: center;
    }

    .text-ok-btn {
      background: #10b981;
      color: #ffffff;
    }

    .text-cancel-btn {
      background: rgba(148, 163, 184, 0.25);
      color: #e2e8f0;
    }
  `],
})
export class DocAnnotationOverlayComponent implements AfterViewInit, OnDestroy {
  readonly docService = inject(EasyDocumentsService);

  @ViewChild('layerRef') layerRef!: ElementRef<HTMLDivElement>;
  @ViewChild('staticCanvas') staticCanvas!: ElementRef<HTMLCanvasElement>;
  @ViewChild('liveCanvas') liveCanvas!: ElementRef<HTMLCanvasElement>;
  @ViewChild('textInputRef') textInputRef?: ElementRef<HTMLInputElement>;

  readonly textEditor = signal<{ x: number; y: number } | null>(null);
  draftText = '';

  private annotations: PersistedAnnotation[] = [];
  private activeStroke: StrokeAnnotation | null = null;
  private isDrawing = false;
  private laserTrail: LaserPoint[] = [];
  private laserRafId: number | null = null;
  private resizeObserver?: ResizeObserver;
  private lastUndoCount = 0;
  private lastClearCount = 0;

  constructor() {
    effect(() => {
      const undoCount = this.docService.annotationUndoTrigger();
      if (undoCount > this.lastUndoCount) {
        this.lastUndoCount = undoCount;
        if (this.annotations.length > 0) {
          this.annotations.pop();
          this.redrawStatic();
        }
      }
    });

    effect(() => {
      const clearCount = this.docService.annotationClearTrigger();
      if (clearCount > this.lastClearCount) {
        this.lastClearCount = clearCount;
        this.annotations = [];
        this.laserTrail = [];
        this.textEditor.set(null);
        this.redrawStatic();
        this.clearLiveCanvas();
      }
    });

    effect(() => {
      const tool = this.docService.activeAnnotationTool();
      if (tool !== 'text') {
        this.textEditor.set(null);
      }
      if (tool !== 'laser') {
        this.laserTrail = [];
        this.clearLiveCanvas();
      }
    });
  }

  ngAfterViewInit(): void {
    this.syncCanvasSize();
    const layerEl = this.layerRef?.nativeElement;
    if (layerEl && typeof ResizeObserver !== 'undefined') {
      this.resizeObserver = new ResizeObserver(() => this.syncCanvasSize());
      this.resizeObserver.observe(layerEl);
    }
  }

  ngOnDestroy(): void {
    this.resizeObserver?.disconnect();
    if (this.laserRafId !== null) {
      cancelAnimationFrame(this.laserRafId);
    }
  }

  private syncCanvasSize(): void {
    const layer = this.layerRef?.nativeElement;
    const sCanvas = this.staticCanvas?.nativeElement;
    const lCanvas = this.liveCanvas?.nativeElement;
    if (!layer || !sCanvas || !lCanvas) return;

    const w = Math.max(1, layer.clientWidth);
    const h = Math.max(1, layer.clientHeight);
    if (sCanvas.width !== w || sCanvas.height !== h) {
      sCanvas.width = w;
      sCanvas.height = h;
      lCanvas.width = w;
      lCanvas.height = h;
      this.redrawStatic();
    }
  }

  private getCoords(event: PointerEvent): Point {
    const rect = this.liveCanvas.nativeElement.getBoundingClientRect();
    return {
      x: event.clientX - rect.left,
      y: event.clientY - rect.top,
    };
  }

  onPointerDown(event: PointerEvent): void {
    const tool = this.docService.activeAnnotationTool();
    if (tool === 'none') return;

    const pt = this.getCoords(event);

    if (tool === 'text') {
      if (this.textEditor()) {
        this.commitText();
      }
      this.draftText = '';
      this.textEditor.set({ x: pt.x, y: pt.y });
      setTimeout(() => this.textInputRef?.nativeElement?.focus(), 20);
      return;
    }

    if (tool === 'pen' || tool === 'marker') {
      this.syncCanvasSize();
      this.isDrawing = true;
      this.liveCanvas.nativeElement.setPointerCapture(event.pointerId);
      this.activeStroke = {
        kind: tool,
        color: this.docService.annotationColor(),
        points: [pt],
      };
      this.drawLiveStroke(this.activeStroke);
    }
  }

  onPointerMove(event: PointerEvent): void {
    const tool = this.docService.activeAnnotationTool();
    if (tool === 'none') return;

    const pt = this.getCoords(event);

    if (tool === 'laser') {
      this.syncCanvasSize();
      this.laserTrail.push({ x: pt.x, y: pt.y, createdAt: performance.now() });
      this.startLaserLoop();
      return;
    }

    if (this.isDrawing && this.activeStroke) {
      this.activeStroke.points.push(pt);
      this.drawLiveStroke(this.activeStroke);
    }
  }

  onPointerUp(event: PointerEvent): void {
    if (!this.isDrawing || !this.activeStroke) return;
    this.isDrawing = false;
    try {
      this.liveCanvas.nativeElement.releasePointerCapture(event.pointerId);
    } catch {
      // ignore if not captured
    }

    if (this.activeStroke.points.length > 0) {
      this.annotations.push(this.activeStroke);
      this.redrawStatic();
    }
    this.activeStroke = null;
    this.clearLiveCanvas();
  }

  onPointerLeave(): void {
    if (this.docService.activeAnnotationTool() === 'laser') {
      // Let remaining laser points fade out naturally
      this.startLaserLoop();
    }
  }

  commitText(): void {
    const editor = this.textEditor();
    const trimmed = this.draftText.trim();
    if (editor && trimmed) {
      this.annotations.push({
        kind: 'text',
        color: this.docService.annotationColor(),
        x: editor.x,
        y: editor.y,
        text: trimmed,
      });
      this.redrawStatic();
    }
    this.draftText = '';
    this.textEditor.set(null);
  }

  cancelText(): void {
    this.draftText = '';
    this.textEditor.set(null);
  }

  private drawStroke(ctx: CanvasRenderingContext2D, stroke: StrokeAnnotation): void {
    if (stroke.points.length === 0) return;

    ctx.save();
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.strokeStyle = stroke.color;

    if (stroke.kind === 'marker') {
      ctx.globalAlpha = 0.35;
      ctx.lineWidth = 20;
    } else {
      ctx.globalAlpha = 1;
      ctx.lineWidth = 3.5;
    }

    ctx.beginPath();
    const pts = stroke.points;
    if (pts.length === 1) {
      ctx.arc(pts[0].x, pts[0].y, ctx.lineWidth / 2, 0, Math.PI * 2);
      ctx.fillStyle = stroke.color;
      ctx.fill();
    } else {
      ctx.moveTo(pts[0].x, pts[0].y);
      for (let i = 1; i < pts.length; i++) {
        ctx.lineTo(pts[i].x, pts[i].y);
      }
      ctx.stroke();
    }
    ctx.restore();
  }

  private drawText(ctx: CanvasRenderingContext2D, item: TextAnnotation): void {
    ctx.save();
    ctx.font = '700 16px -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif';
    ctx.textBaseline = 'middle';

    const metrics = ctx.measureText(item.text);
    const padX = 8;
    const boxH = 26;
    const boxW = metrics.width + padX * 2;

    // Subtle dark pill behind text for high readability on both light & dark themes
    ctx.fillStyle = 'rgba(15, 23, 42, 0.82)';
    ctx.beginPath();
    ctx.roundRect(item.x - padX, item.y - boxH / 2, boxW, boxH, 6);
    ctx.fill();

    ctx.fillStyle = item.color;
    ctx.fillText(item.text, item.x, item.y);
    ctx.restore();
  }

  private redrawStatic(): void {
    const canvas = this.staticCanvas?.nativeElement;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    ctx.clearRect(0, 0, canvas.width, canvas.height);
    for (const item of this.annotations) {
      if (item.kind === 'text') {
        this.drawText(ctx, item);
      } else {
        this.drawStroke(ctx, item);
      }
    }
  }

  private drawLiveStroke(stroke: StrokeAnnotation): void {
    const canvas = this.liveCanvas?.nativeElement;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    this.drawStroke(ctx, stroke);
  }

  private clearLiveCanvas(): void {
    const canvas = this.liveCanvas?.nativeElement;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.clearRect(0, 0, canvas.width, canvas.height);
  }

  private startLaserLoop(): void {
    if (this.laserRafId !== null) return;

    const render = () => {
      const canvas = this.liveCanvas?.nativeElement;
      if (!canvas) {
        this.laserRafId = null;
        return;
      }
      const ctx = canvas.getContext('2d');
      if (!ctx) {
        this.laserRafId = null;
        return;
      }

      const now = performance.now();
      const maxAge = 850;
      this.laserTrail = this.laserTrail.filter((p) => now - p.createdAt < maxAge);

      ctx.clearRect(0, 0, canvas.width, canvas.height);

      if (this.laserTrail.length > 0) {
        const color = this.docService.annotationColor();
        ctx.save();
        ctx.lineCap = 'round';
        ctx.lineJoin = 'round';

        for (let i = 1; i < this.laserTrail.length; i++) {
          const prev = this.laserTrail[i - 1];
          const curr = this.laserTrail[i];
          const ageRatio = 1 - (now - curr.createdAt) / maxAge;
          ctx.globalAlpha = Math.max(0, ageRatio * 0.85);
          ctx.strokeStyle = color;
          ctx.lineWidth = Math.max(2, ageRatio * 7);
          ctx.shadowColor = color;
          ctx.shadowBlur = 12;
          ctx.beginPath();
          ctx.moveTo(prev.x, prev.y);
          ctx.lineTo(curr.x, curr.y);
          ctx.stroke();
        }

        // Bright laser tip
        const tip = this.laserTrail[this.laserTrail.length - 1];
        ctx.globalAlpha = 1;
        ctx.fillStyle = '#ffffff';
        ctx.shadowColor = color;
        ctx.shadowBlur = 18;
        ctx.beginPath();
        ctx.arc(tip.x, tip.y, 5, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();

        this.laserRafId = requestAnimationFrame(render);
      } else {
        this.laserRafId = null;
      }
    };

    this.laserRafId = requestAnimationFrame(render);
  }
}
