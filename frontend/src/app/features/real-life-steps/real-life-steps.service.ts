import { Injectable } from '@angular/core';
import { BehaviorSubject } from 'rxjs';
import * as XLSX from 'xlsx';

export type EventType = 'Neutral' | 'Positive' | 'Negative' | 'SafeZone';
export type ActionType =
  | 'None'
  | 'MoveForward'
  | 'MoveBackward'
  | 'GainMoney'
  | 'LoseMoney'
  | 'InvestMoney'
  | 'Hold'
  | 'SkipTurn';

export interface CellConfig {
  position: number;
  title: string;
  description: string;
  eventType: EventType;
  actionType: ActionType;
  actionValue: number;
  image?: string;
  animation?: string;
  sound?: string;
}

export interface Token {
  id: string;
  position: number;
  isFinished: boolean;
}

export interface Player {
  id: string;
  name: string;
  color: string;
  money: number;
  investments: number;
  tokens: Token[];
  skipNextTurn?: boolean;
  totalGained?: number;
  totalLost?: number;
  turnsTaken?: number;
}

export interface GameEventItem {
  id: string;
  playerName: string;
  playerColor: string;
  message: string;
  cellNumber?: number;
  amountDelta?: number;
  kind: 'gain' | 'loss' | 'move' | 'hold' | 'normal' | 'win' | 'attack';
  timestamp: string;
}

export interface LastActionSummary {
  playerName: string;
  cellNumber: number;
  cellTitle: string;
  description: string;
  kind: 'gain' | 'loss' | 'move' | 'hold' | 'normal' | 'win';
}

export interface MovePreview {
  playerId: string;
  playerName: string;
  tokenId: string;
  fromPosition: number;
  diceValue: number;
  destinationPosition: number;
  destinationCell: CellConfig;
  expectedActionText: string;
}

export interface GameState {
  players: Player[];
  currentPlayerIndex: number;
  diceValue: number | null;
  logs: string[];
  winner: string | null;
  tokensPerPlayer: number;
  isStarted: boolean;
  gameName?: string;
  totalTurns?: number;
  totalDiceRolls?: number;
  totalMoneyGained?: number;
  totalMoneyLost?: number;
  events?: GameEventItem[];
  lastAction?: LastActionSummary | null;
}

export interface SavedGameSlot {
  id: string;
  label: string;
  savedAt: string;
  state: GameState;
  board: CellConfig[];
}

export interface ExcelRulesPreview {
  fileName: string;
  validCells: CellConfig[];
  changedCount: number;
  errors: string[];
}

const SAVED_GAMES_STORAGE_KEY = 'u2app.realLifeSteps.savedGames.v2';

@Injectable({
  providedIn: 'root',
})
export class RealLifeStepsService {
  private baseMoney = 1000;

  private defaultBoard: CellConfig[] = Array.from({ length: 101 }, (_, i) => ({
    position: i,
    title: i === 0 || i === 1 ? 'Start' : `Cell ${i}`,
    description: i === 0 || i === 1 ? 'Starting point of your life journey' : 'A safe cell. Land and continue on your next turn.',
    eventType: 'Neutral',
    actionType: 'None',
    actionValue: 0,
    image: '',
    animation: '',
    sound: '',
  }));

  private boardSubject = new BehaviorSubject<CellConfig[]>([]);
  public board$ = this.boardSubject.asObservable();

  private stateSubject = new BehaviorSubject<GameState>({
    players: [],
    currentPlayerIndex: 0,
    diceValue: null,
    logs: [],
    winner: null,
    tokensPerPlayer: 1,
    isStarted: false,
    gameName: 'Life Journey Game',
    totalTurns: 0,
    totalDiceRolls: 0,
    totalMoneyGained: 0,
    totalMoneyLost: 0,
    events: [],
    lastAction: null,
  });
  public state$ = this.stateSubject.asObservable();

  constructor() {
    this.setupDefaultBoard();
  }

  get currentBoard(): CellConfig[] {
    return this.boardSubject.value;
  }

  get currentState(): GameState {
    return this.stateSubject.value;
  }

  private setupDefaultBoard() {
    const board = this.defaultBoard.map((c) => ({ ...c }));

    // Start & Goal
    board[1] = {
      position: 1,
      title: 'START',
      description: 'Start your Life Journey!',
      eventType: 'SafeZone',
      actionType: 'None',
      actionValue: 0,
      image: '🏁',
      animation: 'pulse',
      sound: 'safe',
    };

    // Gain Money / Positive Events
    board[5] = {
      position: 5,
      title: 'Salary',
      description: 'Monthly salary credited! Gain ₹500',
      eventType: 'Positive',
      actionType: 'GainMoney',
      actionValue: 500,
      image: '💰',
      animation: 'bounce',
      sound: 'coin',
    };
    board[15] = {
      position: 15,
      title: 'Lottery Win',
      description: 'Won small lottery! Gain ₹500',
      eventType: 'Positive',
      actionType: 'GainMoney',
      actionValue: 500,
      image: '🎰',
      animation: 'bounce',
      sound: 'tada',
    };
    board[23] = {
      position: 23,
      title: 'Stock Gain',
      description: 'Smart equity pick! Gain ₹400',
      eventType: 'Positive',
      actionType: 'GainMoney',
      actionValue: 400,
      image: '📈',
      animation: 'pulse',
      sound: 'cash',
    };
    board[48] = {
      position: 48,
      title: 'Salary',
      description: 'Performance salary boost! Gain ₹600',
      eventType: 'Positive',
      actionType: 'GainMoney',
      actionValue: 600,
      image: '💰',
      animation: 'bounce',
      sound: 'cash',
    };
    board[60] = {
      position: 60,
      title: 'Stock Profit',
      description: 'Dividend & stock gain! Gain ₹1000',
      eventType: 'Positive',
      actionType: 'GainMoney',
      actionValue: 1000,
      image: '📈',
      animation: 'pulse',
      sound: 'cash',
    };
    board[80] = {
      position: 80,
      title: 'Investment',
      description: 'Invest ₹500 for 1.5x future returns',
      eventType: 'Positive',
      actionType: 'InvestMoney',
      actionValue: 500,
      image: '📊',
      animation: 'zoom-in',
      sound: 'coin',
    };
    board[85] = {
      position: 85,
      title: 'Bonus',
      description: 'Annual performance bonus! Gain ₹750',
      eventType: 'Positive',
      actionType: 'GainMoney',
      actionValue: 750,
      image: '🎁',
      animation: 'bounce',
      sound: 'tada',
    };

    // Movement Cells (Forward / Backward)
    board[30] = {
      position: 30,
      title: 'Move -2',
      description: 'Traffic detour! Move back 2 steps',
      eventType: 'Negative',
      actionType: 'MoveBackward',
      actionValue: 2,
      image: '⏪',
      animation: 'shake',
      sound: 'crash',
    };
    board[45] = {
      position: 45,
      title: 'Move +3',
      description: 'Career fast-track! Advance 3 steps',
      eventType: 'Positive',
      actionType: 'MoveForward',
      actionValue: 3,
      image: '⏩',
      animation: 'slide-up',
      sound: 'coin',
    };
    board[74] = {
      position: 74,
      title: 'Car Accident',
      description: 'Repair delay! Move back 4 steps',
      eventType: 'Negative',
      actionType: 'MoveBackward',
      actionValue: 4,
      image: '🚗',
      animation: 'shake',
      sound: 'crash',
    };

    // Hold / Skip Turn Cells
    board[16] = {
      position: 16,
      title: 'Skip Turn',
      description: 'Exhausted from overtime. Skip your next turn.',
      eventType: 'Negative',
      actionType: 'SkipTurn',
      actionValue: 1,
      image: '⏸️',
      animation: 'shake',
      sound: 'error',
    };
    board[64] = {
      position: 64,
      title: 'Hold',
      description: 'Audit hold! Pause and miss your next turn.',
      eventType: 'Negative',
      actionType: 'Hold',
      actionValue: 1,
      image: '⏸️',
      animation: 'pulse',
      sound: 'error',
    };

    // Lose Money / Negative Events
    board[28] = {
      position: 28,
      title: 'Fine',
      description: 'Traffic & late fee fine. Lose ₹250',
      eventType: 'Negative',
      actionType: 'LoseMoney',
      actionValue: 250,
      image: '⚖️',
      animation: 'shake',
      sound: 'error',
    };
    board[40] = {
      position: 40,
      title: 'Hospital',
      description: 'Unexpected medical bills. Lose ₹300',
      eventType: 'Negative',
      actionType: 'LoseMoney',
      actionValue: 300,
      image: '🏥',
      animation: 'fade-out',
      sound: 'error',
    };
    board[58] = {
      position: 58,
      title: 'Theft',
      description: 'Wallet stolen! Lose ₹200',
      eventType: 'Negative',
      actionType: 'LoseMoney',
      actionValue: 200,
      image: '🥷',
      animation: 'shake',
      sound: 'error',
    };
    board[95] = {
      position: 95,
      title: 'Tax',
      description: 'Year-end tax settlement! Lose ₹400',
      eventType: 'Negative',
      actionType: 'LoseMoney',
      actionValue: 400,
      image: '🧾',
      animation: 'shake',
      sound: 'error',
    };

    // Safe Zones
    [10, 25, 50].forEach((pos) => {
      if (board[pos].actionType === 'None') {
        board[pos] = {
          ...board[pos],
          title: 'Safe Zone',
          description: 'Protected rest stop — safe from opponent bumps.',
          eventType: 'SafeZone',
          actionType: 'None',
          actionValue: 0,
          image: '🛡️',
          animation: 'pulse',
          sound: 'safe',
        };
      }
    });

    board[100] = {
      position: 100,
      title: 'Goal',
      description: 'Journey Complete! Congratulations!',
      eventType: 'SafeZone',
      actionType: 'None',
      actionValue: 0,
      image: '🏆',
      animation: 'bounce',
      sound: 'tada',
    };

    this.boardSubject.next(board);
  }

  // Setup game with given config
  startGame(playerNames: string[], tokensPerPlayer: number, gameName = 'Life Journey Game') {
    const colors = ['#ef4444', '#2563eb', '#10b981', '#f59e0b'];
    const players: Player[] = playerNames.map((name, idx) => ({
      id: `P${idx + 1}`,
      name: name.trim() || `Player ${idx + 1}`,
      color: colors[idx % colors.length],
      money: this.baseMoney,
      investments: 0,
      skipNextTurn: false,
      totalGained: 0,
      totalLost: 0,
      turnsTaken: 0,
      tokens: Array.from({ length: tokensPerPlayer }, (_, tIdx) => ({
        id: `T${tIdx + 1}`,
        position: 1,
        isFinished: false,
      })),
    }));

    this.stateSubject.next({
      players,
      currentPlayerIndex: 0,
      diceValue: null,
      logs: [`Game "${gameName}" started with ${players.length} players!`],
      winner: null,
      tokensPerPlayer,
      isStarted: true,
      gameName,
      totalTurns: 0,
      totalDiceRolls: 0,
      totalMoneyGained: 0,
      totalMoneyLost: 0,
      events: [
        {
          id: `ev-${Date.now()}`,
          playerName: players[0]?.name ?? 'System',
          playerColor: players[0]?.color ?? '#6d28d9',
          message: `Started "${gameName}" with ${players.length} players.`,
          cellNumber: 1,
          kind: 'normal',
          timestamp: this.nowTime(),
        },
      ],
      lastAction: {
        playerName: players[0]?.name ?? 'Player 1',
        cellNumber: 1,
        cellTitle: 'START',
        description: 'Roll the dice to begin your Life Journey!',
        kind: 'normal',
      },
    });
  }

  renamePlayer(playerId: string, nextName: string): void {
    const trimmed = nextName.trim();
    if (!trimmed) return;
    const state = this.cloneState(this.stateSubject.value);
    const target = state.players.find((p) => p.id === playerId);
    if (target) {
      target.name = trimmed;
      this.stateSubject.next(state);
    }
  }

  // Preview movement before confirmation (does NOT mutate state)
  previewMove(diceValue: number, tokenId: string): MovePreview | null {
    const state = this.stateSubject.value;
    if (!state.isStarted || state.winner) return null;
    const player = state.players[state.currentPlayerIndex];
    if (!player) return null;
    const token = player.tokens.find((t) => t.id === tokenId && !t.isFinished);
    if (!token) return null;

    const destPos = Math.min(100, token.position + diceValue);
    const destCell = this.boardSubject.value[destPos] ?? this.defaultBoard[destPos];

    return {
      playerId: player.id,
      playerName: player.name,
      tokenId: token.id,
      fromPosition: token.position,
      diceValue,
      destinationPosition: destPos,
      destinationCell: destCell,
      expectedActionText: this.describeCellAction(destCell),
    };
  }

  describeCellAction(cell: CellConfig): string {
    if (cell.position === 100) return 'Reach Goal (100) and complete token!';
    switch (cell.actionType) {
      case 'GainMoney':
        return `Gain ₹${cell.actionValue} (${cell.title})`;
      case 'LoseMoney':
        return `Lose ₹${cell.actionValue} (${cell.title})`;
      case 'InvestMoney':
        return `Invest ₹${cell.actionValue} for 1.5x future returns`;
      case 'MoveForward':
        return `Move forward +${cell.actionValue} steps (${cell.title})`;
      case 'MoveBackward':
        return `Move backward -${cell.actionValue} steps (${cell.title})`;
      case 'Hold':
      case 'SkipTurn':
        return `Hold / Skip next turn (${cell.title})`;
      default:
        return cell.description || 'Normal safe cell — continue on next turn.';
    }
  }

  // Hook for dice rolls and moving a token
  externalDiceRoll(diceValue: number, tokenId: string) {
    const state = this.cloneState(this.stateSubject.value);
    if (state.winner || !state.isStarted) return;

    state.diceValue = diceValue;
    state.totalDiceRolls = (state.totalDiceRolls ?? 0) + 1;
    state.totalTurns = (state.totalTurns ?? 0) + 1;

    const player = state.players[state.currentPlayerIndex];
    player.turnsTaken = (player.turnsTaken ?? 0) + 1;

    const token = player.tokens.find((t) => t.id === tokenId);
    if (!token || token.isFinished) {
      this.appendLog(state, `Player ${player.name} had no active token ${tokenId}. Turn skipped.`);
      this.nextTurn(state);
      return;
    }

    const fromPos = token.position;
    this.appendLog(state, `${player.name} rolled a ${diceValue} for Token ${tokenId}.`);
    this.moveToken(state, player, token, diceValue, fromPos);
  }

  private moveToken(
    state: GameState,
    player: Player,
    token: Token,
    steps: number,
    fromPos: number,
  ) {
    let newPos = token.position + steps;
    if (newPos > 100) {
      newPos = 100;
    }

    token.position = newPos;
    this.appendLog(state, `${player.name}'s Token ${token.id} moved from Cell ${fromPos} to Cell ${newPos}.`);

    if (newPos === 100) {
      token.isFinished = true;
      this.pushEvent(state, {
        playerName: player.name,
        playerColor: player.color,
        message: `${player.name} rolled ${steps} and reached Goal (Cell 100)!`,
        cellNumber: 100,
        kind: 'win',
      });
      state.lastAction = {
        playerName: player.name,
        cellNumber: 100,
        cellTitle: 'Goal (100)',
        description: `${player.name}'s token reached Cell 100!`,
        kind: 'win',
      };
      this.checkWinCondition(state, player);
    } else {
      this.applyCellEffect(state, player, token, fromPos, steps);
      this.checkAttack(state, player, token);
    }

    if (!state.winner) {
      this.nextTurn(state);
    } else {
      this.stateSubject.next(state);
    }
  }

  private applyCellEffect(
    state: GameState,
    player: Player,
    token: Token,
    fromPos: number,
    diceSteps: number,
  ) {
    const board = this.boardSubject.value;
    const cell = board[token.position];

    if (!cell || cell.actionType === 'None') {
      this.pushEvent(state, {
        playerName: player.name,
        playerColor: player.color,
        message: `${player.name} rolled ${diceSteps} and moved from Cell ${fromPos} to Cell ${token.position}.`,
        cellNumber: token.position,
        kind: 'normal',
      });
      state.lastAction = {
        playerName: player.name,
        cellNumber: token.position,
        cellTitle: cell?.title || `Cell ${token.position} – Normal`,
        description: cell?.description || 'A safe cell. Land and continue on the next turn.',
        kind: 'normal',
      };
      return;
    }

    this.appendLog(state, `Event [${cell.title}]: ${cell.description}`);

    switch (cell.actionType) {
      case 'GainMoney': {
        player.money += cell.actionValue;
        player.totalGained = (player.totalGained ?? 0) + cell.actionValue;
        state.totalMoneyGained = (state.totalMoneyGained ?? 0) + cell.actionValue;
        this.pushEvent(state, {
          playerName: player.name,
          playerColor: player.color,
          message: `${player.name} received ₹${cell.actionValue} (${cell.title}) at Cell ${cell.position}.`,
          cellNumber: cell.position,
          amountDelta: cell.actionValue,
          kind: 'gain',
        });
        state.lastAction = {
          playerName: player.name,
          cellNumber: cell.position,
          cellTitle: `${cell.title}`,
          description: `Received ₹${cell.actionValue}! New balance: ₹${player.money}.`,
          kind: 'gain',
        };
        break;
      }

      case 'LoseMoney': {
        const actualLoss = Math.min(player.money, cell.actionValue);
        player.money = Math.max(0, player.money - cell.actionValue);
        player.totalLost = (player.totalLost ?? 0) + actualLoss;
        state.totalMoneyLost = (state.totalMoneyLost ?? 0) + actualLoss;
        this.pushEvent(state, {
          playerName: player.name,
          playerColor: player.color,
          message: `${player.name} lost ₹${actualLoss} due to ${cell.title} at Cell ${cell.position}.`,
          cellNumber: cell.position,
          amountDelta: -actualLoss,
          kind: 'loss',
        });
        state.lastAction = {
          playerName: player.name,
          cellNumber: cell.position,
          cellTitle: `${cell.title}`,
          description: `Lost ₹${actualLoss} (${cell.description}). Remaining balance: ₹${player.money}.`,
          kind: 'loss',
        };
        break;
      }

      case 'InvestMoney': {
        if (player.money >= cell.actionValue) {
          player.money -= cell.actionValue;
          player.investments += Math.round(cell.actionValue * 1.5);
          this.pushEvent(state, {
            playerName: player.name,
            playerColor: player.color,
            message: `${player.name} invested ₹${cell.actionValue} at Cell ${cell.position} (Value: ₹${Math.round(cell.actionValue * 1.5)}).`,
            cellNumber: cell.position,
            amountDelta: cell.actionValue,
            kind: 'gain',
          });
          state.lastAction = {
            playerName: player.name,
            cellNumber: cell.position,
            cellTitle: cell.title,
            description: `Invested ₹${cell.actionValue}! Portfolio value: ₹${player.investments}.`,
            kind: 'gain',
          };
        } else {
          this.pushEvent(state, {
            playerName: player.name,
            playerColor: player.color,
            message: `${player.name} landed on ${cell.title} (Cell ${cell.position}) with insufficient balance to invest.`,
            cellNumber: cell.position,
            kind: 'normal',
          });
          state.lastAction = {
            playerName: player.name,
            cellNumber: cell.position,
            cellTitle: cell.title,
            description: `Insufficient balance (need ₹${cell.actionValue}) to invest.`,
            kind: 'normal',
          };
        }
        break;
      }

      case 'MoveForward': {
        const landedAt = token.position;
        token.position = Math.min(100, token.position + cell.actionValue);
        this.pushEvent(state, {
          playerName: player.name,
          playerColor: player.color,
          message: `${player.name} landed on Cell ${landedAt} (${cell.title}) and moved forward to Cell ${token.position}.`,
          cellNumber: token.position,
          kind: 'move',
        });
        state.lastAction = {
          playerName: player.name,
          cellNumber: token.position,
          cellTitle: `${cell.title} (+${cell.actionValue})`,
          description: `Moved forward ${cell.actionValue} steps to Cell ${token.position}!`,
          kind: 'move',
        };
        if (token.position === 100) {
          token.isFinished = true;
          this.checkWinCondition(state, player);
        }
        break;
      }

      case 'MoveBackward': {
        const landedAt = token.position;
        token.position = Math.max(1, token.position - cell.actionValue);
        this.pushEvent(state, {
          playerName: player.name,
          playerColor: player.color,
          message: `${player.name} landed on Cell ${landedAt} (${cell.title}) and moved back to Cell ${token.position}.`,
          cellNumber: token.position,
          kind: 'move',
        });
        state.lastAction = {
          playerName: player.name,
          cellNumber: token.position,
          cellTitle: `${cell.title} (-${cell.actionValue})`,
          description: `Moved backward ${cell.actionValue} steps to Cell ${token.position}.`,
          kind: 'move',
        };
        break;
      }

      case 'Hold':
      case 'SkipTurn': {
        player.skipNextTurn = true;
        this.pushEvent(state, {
          playerName: player.name,
          playerColor: player.color,
          message: `${player.name} landed on ${cell.title} at Cell ${cell.position} and will skip the next turn.`,
          cellNumber: cell.position,
          kind: 'hold',
        });
        state.lastAction = {
          playerName: player.name,
          cellNumber: cell.position,
          cellTitle: cell.title,
          description: `On hold — ${player.name}'s next turn will be skipped.`,
          kind: 'hold',
        };
        break;
      }
    }
  }

  private checkAttack(state: GameState, attacker: Player, attackerToken: Token) {
    const board = this.boardSubject.value;
    const cell = board[attackerToken.position];
    if (!cell || cell.eventType === 'SafeZone') return;

    state.players.forEach((victim) => {
      if (victim.id === attacker.id) return;
      victim.tokens.forEach((victimToken) => {
        if (
          !victimToken.isFinished &&
          victimToken.position === attackerToken.position &&
          attackerToken.position > 1
        ) {
          const penalty = state.diceValue || 1;
          victimToken.position = Math.max(1, victimToken.position - penalty);
          this.appendLog(
            state,
            `💥 ATTACK! ${attacker.name} bumped ${victim.name}'s Token ${victimToken.id} back by ${penalty} steps to Cell ${victimToken.position}.`,
          );
          this.pushEvent(state, {
            playerName: attacker.name,
            playerColor: attacker.color,
            message: `${attacker.name} bumped ${victim.name} back ${penalty} steps to Cell ${victimToken.position}!`,
            cellNumber: victimToken.position,
            kind: 'attack',
          });
        }
      });
    });
  }

  private checkWinCondition(state: GameState, player: Player) {
    if (player.tokens.every((t) => t.isFinished)) {
      state.winner = player.name;
      this.appendLog(
        state,
        `🏆 GAME OVER! ${player.name} has moved all tokens to 100 and WON The Real Life Steps Game!`,
      );
      this.pushEvent(state, {
        playerName: player.name,
        playerColor: player.color,
        message: `🏆 ${player.name} completed the journey and won with ₹${player.money + player.investments} net worth!`,
        cellNumber: 100,
        kind: 'win',
      });
    }
  }

  private nextTurn(state: GameState) {
    const count = state.players.length;
    if (count === 0) {
      this.stateSubject.next(state);
      return;
    }

    let nextIdx = (state.currentPlayerIndex + 1) % count;
    let attempts = 0;

    while (attempts < count) {
      const candidate = state.players[nextIdx];
      if (candidate.skipNextTurn) {
        candidate.skipNextTurn = false;
        this.appendLog(state, `⏸️ ${candidate.name}'s turn was skipped (Hold/Skip rule).`);
        this.pushEvent(state, {
          playerName: candidate.name,
          playerColor: candidate.color,
          message: `${candidate.name}'s turn was skipped due to Hold/Skip.`,
          kind: 'hold',
        });
        nextIdx = (nextIdx + 1) % count;
        attempts += 1;
        continue;
      }
      break;
    }

    state.currentPlayerIndex = nextIdx;
    this.appendLog(state, `--- Next Turn: ${state.players[nextIdx].name} ---`);
    this.stateSubject.next(state);
  }

  private appendLog(state: GameState, msg: string) {
    state.logs.push(msg);
    if (state.logs.length > 80) state.logs.shift();
  }

  private pushEvent(state: GameState, ev: Omit<GameEventItem, 'id' | 'timestamp'>) {
    const events = state.events ?? [];
    events.unshift({
      ...ev,
      id: `ev-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
      timestamp: this.nowTime(),
    });
    if (events.length > 100) events.pop();
    state.events = events;
  }

  private nowTime(): string {
    return new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
  }

  private cloneState(state: GameState): GameState {
    return structuredClone(state);
  }

  // ── Save / Load Game Slots ────────────────────────────────────────────────

  listSavedGames(): SavedGameSlot[] {
    if (typeof window === 'undefined') return [];
    try {
      const raw = localStorage.getItem(SAVED_GAMES_STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw) as SavedGameSlot[];
        if (Array.isArray(parsed)) return parsed;
      }
    } catch {
      // ignore
    }
    return [];
  }

  saveCurrentGame(label?: string): SavedGameSlot {
    const state = this.stateSubject.value;
    const slot: SavedGameSlot = {
      id: `rls-save-${Date.now()}`,
      label: (label || state.gameName || 'Saved Life Journey').trim(),
      savedAt: new Date().toLocaleString(),
      state: structuredClone(state),
      board: structuredClone(this.boardSubject.value),
    };
    const next = [slot, ...this.listSavedGames()].slice(0, 15);
    this.persistSavedGames(next);
    return slot;
  }

  loadSavedGame(id: string): boolean {
    const slot = this.listSavedGames().find((s) => s.id === id);
    if (!slot) return false;
    this.boardSubject.next(structuredClone(slot.board));
    this.stateSubject.next(structuredClone(slot.state));
    return true;
  }

  deleteSavedGame(id: string): void {
    const next = this.listSavedGames().filter((s) => s.id !== id);
    this.persistSavedGames(next);
  }

  private persistSavedGames(slots: SavedGameSlot[]): void {
    if (typeof window === 'undefined') return;
    try {
      localStorage.setItem(SAVED_GAMES_STORAGE_KEY, JSON.stringify(slots));
    } catch {
      // ignore
    }
  }

  // ── Excel Rules Export, Preview & Import ──────────────────────────────────

  downloadTemplate() {
    const board = this.boardSubject.value;
    const sheetData = board.map((c) => ({
      Position: c.position,
      Title: c.title,
      Description: c.description,
      EventType: c.eventType,
      ActionType: c.actionType,
      ActionValue: c.actionValue,
      Image: c.image || '',
      Animation: c.animation || '',
      Sound: c.sound || '',
    }));

    const ws = XLSX.utils.json_to_sheet(sheetData);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, 'Board Rules');
    XLSX.writeFile(wb, 'RealLifeSteps_Board_Template.xlsx');
  }

  async parseExcelRulesPreview(file: File): Promise<ExcelRulesPreview> {
    const buffer = await file.arrayBuffer();
    const workbook = XLSX.read(new Uint8Array(buffer), { type: 'array' });
    const ws = workbook.Sheets[workbook.SheetNames[0]];
    const rows = XLSX.utils.sheet_to_json<Record<string, unknown>>(ws);

    const validActions = new Set<ActionType>([
      'None',
      'MoveForward',
      'MoveBackward',
      'GainMoney',
      'LoseMoney',
      'InvestMoney',
      'Hold',
      'SkipTurn',
    ]);
    const validEvents = new Set<EventType>(['Neutral', 'Positive', 'Negative', 'SafeZone']);

    const newBoard = this.boardSubject.value.map((cell) => ({ ...cell }));
    const errors: string[] = [];
    let changedCount = 0;

    rows.forEach((row, idx) => {
      const pos = Number(row['Position']);
      if (Number.isNaN(pos) || pos < 0 || pos > 100) {
        errors.push(`Row ${idx + 2}: Invalid Position "${row['Position']}" (must be 0–100).`);
        return;
      }

      const rawAction = String(row['ActionType'] || 'None') as ActionType;
      const rawEvent = String(row['EventType'] || 'Neutral') as EventType;
      const actionType: ActionType = validActions.has(rawAction) ? rawAction : 'None';
      const eventType: EventType = validEvents.has(rawEvent) ? rawEvent : 'Neutral';

      newBoard[pos] = {
        position: pos,
        title: String(row['Title'] || `Cell ${pos}`),
        description: String(row['Description'] || ''),
        eventType,
        actionType,
        actionValue: Number(row['ActionValue']) || 0,
        image: String(row['Image'] || ''),
        animation: String(row['Animation'] || ''),
        sound: String(row['Sound'] || ''),
      };
      changedCount += 1;
    });

    return {
      fileName: file.name,
      validCells: newBoard,
      changedCount,
      errors,
    };
  }

  applyBoardRules(newBoard: CellConfig[]): void {
    this.boardSubject.next(newBoard.map((c) => ({ ...c })));
  }

  uploadConfig(file: File): Promise<void> {
    return this.parseExcelRulesPreview(file).then((preview) => {
      this.applyBoardRules(preview.validCells);
    });
  }

  resetGame(keepBoardRules = true) {
    if (!keepBoardRules) {
      this.setupDefaultBoard();
    }
    this.stateSubject.next({
      players: [],
      currentPlayerIndex: 0,
      diceValue: null,
      logs: [],
      winner: null,
      tokensPerPlayer: 1,
      isStarted: false,
      gameName: 'Life Journey Game',
      totalTurns: 0,
      totalDiceRolls: 0,
      totalMoneyGained: 0,
      totalMoneyLost: 0,
      events: [],
      lastAction: null,
    });
  }
}
