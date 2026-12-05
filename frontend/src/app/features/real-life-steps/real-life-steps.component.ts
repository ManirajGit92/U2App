import {
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  HostListener,
  OnDestroy,
  OnInit,
  ViewChild,
  computed,
  inject,
  signal,
} from '@angular/core';
import { FormsModule } from '@angular/forms';
import { RouterModule } from '@angular/router';
import { Subscription } from 'rxjs';
import { LayoutStateService } from '../../core/services/layout-state.service';
import { ToastService } from '../../core/services/toast.service';
import {
  CellConfig,
  ExcelRulesPreview,
  GameState,
  MovePreview,
  Player,
  RealLifeStepsService,
  SavedGameSlot,
} from './real-life-steps.service';

interface CellTokenBadge {
  playerId: string;
  playerName: string;
  color: string;
  tokenId: string;
  isCurrentPlayer: boolean;
}

@Component({
  selector: 'app-real-life-steps',
  standalone: true,
  imports: [FormsModule, RouterModule],
  templateUrl: './real-life-steps.component.html',
  styleUrls: ['./real-life-steps.component.scss'],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: {
    '[class.is-fullscreen]': 'isFullScreen()',
  },
})
export class RealLifeStepsComponent implements OnInit, OnDestroy {
  readonly gameService = inject(RealLifeStepsService);
  private readonly layoutState = inject(LayoutStateService);
  private readonly toast = inject(ToastService);

  @ViewChild('boardViewport') boardViewportRef?: ElementRef<HTMLElement>;
  @ViewChild('excelInput') excelInputRef?: ElementRef<HTMLInputElement>;

  private subs = new Subscription();
  private audioCtx: AudioContext | null = null;
  private priorLogsCount = 0;

  // Core reactive state
  readonly boardCells = signal<CellConfig[]>([]);
  readonly gameState = signal<GameState>(this.gameService.currentState);

  // Setup state
  readonly playerCount = signal<number>(2);
  readonly tokensPerPlayer = signal<number>(1);
  readonly gameName = signal<string>('Life Journey Game');
  readonly setupPlayerNames = signal<string[]>(['Player 1', 'Player 2']);

  // Game Options
  readonly soundEnabled = signal<boolean>(true);
  readonly animationsEnabled = signal<boolean>(true);
  readonly showCellInfoOnHover = signal<boolean>(true);
  readonly confirmBeforeAction = signal<boolean>(true);

  // Gameplay UI state
  readonly isRolling = signal<boolean>(false);
  readonly rolledDiceValue = signal<number | null>(null);
  readonly selectedTokenId = signal<string>('T1');
  readonly pendingMove = signal<MovePreview | null>(null);
  readonly hoveredCell = signal<CellConfig | null>(null);
  readonly selectedCell = signal<CellConfig | null>(null);

  // Player inline rename
  readonly renamingPlayerId = signal<string | null>(null);
  readonly renamePlayerDraft = signal<string>('');

  // Zoom & Fullscreen
  readonly zoomLevel = signal<number>(1);
  readonly isFullScreen = this.layoutState.manualFullScreen;
  readonly isNativeBoardFullscreen = signal<boolean>(false);

  // Modals
  readonly showSaveLoadModal = signal<boolean>(false);
  readonly saveSlotLabel = signal<string>('');
  readonly savedGames = signal<SavedGameSlot[]>([]);
  readonly showResetConfirm = signal<boolean>(false);
  readonly keepBoardRulesOnReset = signal<boolean>(true);
  readonly showAllEventsModal = signal<boolean>(false);
  readonly pendingExcelPreview = signal<ExcelRulesPreview | null>(null);

  // Derived serpentine 10x10 rows (cells 1..100, bottom row 1..10, top row 100..91)
  readonly serpentineCells = computed<CellConfig[]>(() => {
    const all = this.boardCells();
    if (all.length < 101) return [];
    const ordered: CellConfig[] = [];

    for (let rowFromTop = 0; rowFromTop < 10; rowFromTop++) {
      const bandFromBottom = 9 - rowFromTop; // 9 = 91..100, 0 = 1..10
      const start = bandFromBottom * 10 + 1;
      const rowCells: CellConfig[] = [];
      for (let i = 0; i < 10; i++) {
        rowCells.push(all[start + i]);
      }
      // Even bandFromBottom (0: 1..10, 2: 21..30) goes left-to-right; odd (1: 11..20, 9: 91..100) goes right-to-left
      if (bandFromBottom % 2 === 1) {
        rowCells.reverse();
      }
      ordered.push(...rowCells);
    }
    return ordered;
  });

  readonly tokensByCell = computed<Map<number, CellTokenBadge[]>>(() => {
    const state = this.gameState();
    const map = new Map<number, CellTokenBadge[]>();
    state.players.forEach((p, idx) => {
      const isCurrent = idx === state.currentPlayerIndex;
      p.tokens.forEach((t) => {
        const pos = Math.max(1, Math.min(100, t.position || 1));
        const list = map.get(pos) ?? [];
        list.push({
          playerId: p.id,
          playerName: p.name,
          color: p.color,
          tokenId: t.id,
          isCurrentPlayer: isCurrent,
        });
        map.set(pos, list);
      });
    });
    return map;
  });

  readonly currentPlayer = computed<Player | null>(() => {
    const s = this.gameState();
    if (!s.isStarted || s.players.length === 0) return null;
    return s.players[s.currentPlayerIndex] ?? null;
  });

  readonly activePlayerTokens = computed(() => {
    const p = this.currentPlayer();
    if (!p) return [];
    return p.tokens.filter((t) => !t.isFinished);
  });

  readonly rankedPlayers = computed(() => {
    return [...this.gameState().players].sort(
      (a, b) => b.money + b.investments - (a.money + a.investments),
    );
  });

  readonly inspectedCell = computed<CellConfig | null>(
    () => this.selectedCell() ?? (this.showCellInfoOnHover() ? this.hoveredCell() : null),
  );

  ngOnInit(): void {
    this.subs.add(
      this.gameService.board$.subscribe((board) => {
        this.boardCells.set([...board]);
      }),
    );

    this.subs.add(
      this.gameService.state$.subscribe((state) => {
        this.gameState.set(state);
        if (state.isStarted && state.logs.length > this.priorLogsCount) {
          this.priorLogsCount = state.logs.length;
          this.detectSoundTriggers(state);
        }
      }),
    );

    // Auto-start a ready-to-play 2-player game if not yet started so board is immediately interactive
    if (!this.gameService.currentState.isStarted) {
      this.gameService.startGame(
        this.setupPlayerNames(),
        this.tokensPerPlayer(),
        this.gameName(),
      );
    }

    this.refreshSavedGames();
  }

  ngOnDestroy(): void {
    this.subs.unsubscribe();
    this.layoutState.resetManualFullScreen();
  }

  @HostListener('document:fullscreenchange')
  onFullscreenChange(): void {
    const el = this.boardViewportRef?.nativeElement;
    this.isNativeBoardFullscreen.set(Boolean(el && document.fullscreenElement === el));
  }

  // ── Game Setup & Players ──────────────────────────────────────────────────

  onPlayerCountChange(count: number): void {
    const safe = Math.max(2, Math.min(4, Number(count) || 2));
    this.playerCount.set(safe);
    const existing = this.setupPlayerNames();
    this.setupPlayerNames.set(
      Array.from({ length: safe }, (_, i) => existing[i] || `Player ${i + 1}`),
    );
  }

  startNewGame(): void {
    this.initAudio();
    this.pendingMove.set(null);
    this.rolledDiceValue.set(null);
    this.priorLogsCount = 0;
    this.gameService.startGame(
      this.setupPlayerNames(),
      this.tokensPerPlayer(),
      this.gameName().trim() || 'Life Journey Game',
    );
    this.playSound('start', 520, 'sine');
    this.toast.show('New Game Started', `Started "${this.gameName()}" with ${this.playerCount()} players.`, 'success');
  }

  startRenamePlayer(player: Player): void {
    this.renamingPlayerId.set(player.id);
    this.renamePlayerDraft.set(player.name);
  }

  commitRenamePlayer(playerId: string): void {
    const next = this.renamePlayerDraft().trim();
    if (next) {
      this.gameService.renamePlayer(playerId, next);
    }
    this.renamingPlayerId.set(null);
  }

  // ── Dice Rolling & Movement Confirmation ──────────────────────────────────

  rollDice(): void {
    const state = this.gameState();
    if (!state.isStarted || state.winner || this.isRolling() || this.pendingMove()) return;

    this.initAudio();
    this.playSound('dice', 300, 'square');
    this.isRolling.set(true);

    const delay = this.animationsEnabled() ? 420 : 60;
    setTimeout(() => {
      this.isRolling.set(false);
      const roll = Math.floor(Math.random() * 6) + 1;
      this.rolledDiceValue.set(roll);

      const tokens = this.activePlayerTokens();
      if (tokens.length === 0) {
        this.gameService.externalDiceRoll(roll, '');
        return;
      }

      const defaultTokenId = tokens[0].id;
      this.selectedTokenId.set(defaultTokenId);
      const preview = this.gameService.previewMove(roll, defaultTokenId);

      if (!preview) return;

      if (this.confirmBeforeAction() || tokens.length > 1) {
        this.pendingMove.set(preview);
      } else {
        this.executeMove(preview);
      }
    }, delay);
  }

  selectPendingToken(tokenId: string): void {
    const roll = this.rolledDiceValue();
    if (roll === null) return;
    this.selectedTokenId.set(tokenId);
    const preview = this.gameService.previewMove(roll, tokenId);
    if (preview) {
      this.pendingMove.set(preview);
    }
  }

  confirmPendingMove(): void {
    const move = this.pendingMove();
    if (!move) return;
    this.executeMove(move);
  }

  cancelPendingMove(): void {
    this.pendingMove.set(null);
    this.rolledDiceValue.set(null);
  }

  private executeMove(move: MovePreview): void {
    this.pendingMove.set(null);
    this.playSound('move', 420, 'triangle');
    this.gameService.externalDiceRoll(move.diceValue, move.tokenId);
  }

  // ── Board Visual Helpers ──────────────────────────────────────────────────

  getCellCategoryClass(cell: CellConfig): string {
    if (cell.position === 1 || cell.position === 100 || cell.eventType === 'SafeZone') {
      return 'cell-gold';
    }
    if (cell.actionType === 'GainMoney' || cell.actionType === 'InvestMoney') {
      return 'cell-green';
    }
    if (cell.actionType === 'LoseMoney') {
      return 'cell-red';
    }
    if (cell.actionType === 'MoveForward' || cell.actionType === 'MoveBackward') {
      return 'cell-blue';
    }
    if (cell.actionType === 'Hold' || cell.actionType === 'SkipTurn') {
      return 'cell-purple';
    }
    return 'cell-normal';
  }

  isActivePlayerCell(position: number): boolean {
    const cp = this.currentPlayer();
    if (!cp) return false;
    return cp.tokens.some((t) => !t.isFinished && t.position === position);
  }

  isDestinationPreviewCell(position: number): boolean {
    return this.pendingMove()?.destinationPosition === position;
  }

  getPlayerLeadPosition(player: Player): number {
    return Math.max(...player.tokens.map((t) => t.position), 1);
  }

  // ── Zoom & Fullscreen ─────────────────────────────────────────────────────

  toggleWorkspaceFullScreen(): void {
    this.layoutState.toggleManualFullScreen();
  }

  toggleNativeBoardFullscreen(): void {
    const el = this.boardViewportRef?.nativeElement;
    if (!el) return;
    if (document.fullscreenElement === el) {
      document.exitFullscreen?.();
      return;
    }
    el.requestFullscreen?.().catch(() => {});
  }

  zoomIn(): void {
    this.zoomLevel.update((z) => Math.min(1.6, Math.round((z + 0.1) * 10) / 10));
  }

  zoomOut(): void {
    this.zoomLevel.update((z) => Math.max(0.6, Math.round((z - 0.1) * 10) / 10));
  }

  resetZoom(): void {
    this.zoomLevel.set(1);
  }

  // ── Save / Load / Reset ───────────────────────────────────────────────────

  openSaveLoadModal(): void {
    this.saveSlotLabel.set(this.gameState().gameName || this.gameName());
    this.refreshSavedGames();
    this.showSaveLoadModal.set(true);
  }

  saveGameSlot(): void {
    const slot = this.gameService.saveCurrentGame(this.saveSlotLabel());
    this.refreshSavedGames();
    this.toast.show('Game Saved', `Saved "${slot.label}".`, 'success');
  }

  loadGameSlot(id: string): void {
    if (this.gameService.loadSavedGame(id)) {
      this.pendingMove.set(null);
      this.showSaveLoadModal.set(false);
      this.toast.show('Game Loaded', 'Restored saved game state and board.', 'success');
    }
  }

  deleteGameSlot(id: string): void {
    this.gameService.deleteSavedGame(id);
    this.refreshSavedGames();
  }

  private refreshSavedGames(): void {
    this.savedGames.set(this.gameService.listSavedGames());
  }

  confirmResetGame(): void {
    this.gameService.resetGame(this.keepBoardRulesOnReset());
    this.pendingMove.set(null);
    this.rolledDiceValue.set(null);
    this.priorLogsCount = 0;
    this.showResetConfirm.set(false);
    this.startNewGame();
  }

  // ── Excel Rules Download / Upload with Preview ────────────────────────────

  downloadExcelRules(): void {
    this.gameService.downloadTemplate();
    this.toast.show('Excel Downloaded', 'Downloaded RealLifeSteps_Board_Template.xlsx.', 'success');
  }

  triggerExcelUpload(): void {
    this.excelInputRef?.nativeElement.click();
  }

  async onExcelSelected(event: Event): Promise<void> {
    const input = event.target as HTMLInputElement;
    const file = input.files?.[0];
    input.value = '';
    if (!file) return;

    try {
      const preview = await this.gameService.parseExcelRulesPreview(file);
      this.pendingExcelPreview.set(preview);
    } catch {
      this.toast.show('Invalid Excel File', 'Could not read board rules workbook.', 'error');
    }
  }

  confirmApplyExcelRules(): void {
    const preview = this.pendingExcelPreview();
    if (!preview) return;
    this.gameService.applyBoardRules(preview.validCells);
    this.pendingExcelPreview.set(null);
    this.toast.show(
      'Board Rules Applied',
      `Updated ${preview.changedCount} cells from "${preview.fileName}".`,
      'success',
    );
  }

  // ── Sound Synthesizer ─────────────────────────────────────────────────────

  private initAudio(): void {
    if (!this.soundEnabled() || this.audioCtx) return;
    try {
      const AudioCtor = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      this.audioCtx = new AudioCtor();
    } catch {
      // ignore
    }
  }

  private playSound(type: string, freq = 440, waveType: OscillatorType = 'sine'): void {
    if (!this.soundEnabled() || !this.audioCtx) return;
    try {
      const osc = this.audioCtx.createOscillator();
      const gain = this.audioCtx.createGain();
      osc.type = waveType;
      osc.frequency.setValueAtTime(freq, this.audioCtx.currentTime);
      gain.gain.setValueAtTime(0.08, this.audioCtx.currentTime);
      if (type === 'error' || type === 'crash') {
        osc.type = 'sawtooth';
        osc.frequency.exponentialRampToValueAtTime(80, this.audioCtx.currentTime + 0.25);
      } else if (type === 'tada' || type === 'coin' || type === 'cash') {
        osc.frequency.setValueAtTime(600, this.audioCtx.currentTime);
        osc.frequency.setValueAtTime(900, this.audioCtx.currentTime + 0.1);
      }
      osc.connect(gain);
      gain.connect(this.audioCtx.destination);
      osc.start();
      osc.stop(this.audioCtx.currentTime + 0.22);
    } catch {
      // ignore
    }
  }

  private detectSoundTriggers(state: GameState): void {
    if (!this.soundEnabled()) return;
    const lastLog = state.logs[state.logs.length - 1] ?? '';
    if (lastLog.includes('ATTACK!')) this.playSound('crash', 200, 'sawtooth');
    else if (lastLog.includes('WON')) this.playSound('tada', 720, 'square');
    else if (state.lastAction?.kind === 'gain') this.playSound('coin', 640, 'triangle');
    else if (state.lastAction?.kind === 'loss') this.playSound('error', 180, 'sawtooth');
  }
}
