import { Injectable, inject, signal } from '@angular/core';
import { BehaviorSubject, Observable } from 'rxjs';
import * as XLSX from 'xlsx';
import { FirebaseAuthService } from '../../core/services/firebase-auth.service';
import { FirebaseSyncService } from '../../core/services/firebase-sync.service';

const APP_NAME = 'unit-test-tracker';
const LOCAL_STORAGE_KEY = 'u2_unit_test_tracker_state_v1';

export interface TestCase {
  id: string;
  module: string;
  title: string;
  steps: string;
  expectedResult: string;
  priority: 'High' | 'Medium' | 'Low';
}

export interface TestExecution {
  id: string; // references TestCase.id
  status: 'Pass' | 'Fail' | 'Pending';
  testerName: string;
  comments: string;
  executionDate: string;
}

export interface Bug {
  id: string; // auto-generated e.g., BUG-001
  testCaseId: string; // references TestCase.id
  severity: 'Critical' | 'High' | 'Medium' | 'Low';
  status: 'Open' | 'In Progress' | 'Resolved' | 'Closed';
  assignedTo: string;
}

export interface UnitTestState {
  testCases: TestCase[];
  executions: TestExecution[];
  bugs: Bug[];
  tableHeight: number; // in pixels
}

@Injectable({
  providedIn: 'root',
})
export class UnitTestService {
  private authService = inject(FirebaseAuthService);
  private syncService = inject(FirebaseSyncService);

  private initialState: UnitTestState = {
    testCases: [
      {
        id: 'TC-001',
        module: 'Authentication',
        title: 'User Login valid credentials',
        steps: '1. Enter valid email\\n2. Enter valid password\\n3. Click Login',
        expectedResult: 'User accesses dashboard',
        priority: 'High',
      },
      {
        id: 'TC-002',
        module: 'Authentication',
        title: 'User Login invalid password',
        steps: '1. Enter valid email\\n2. Enter invalid password\\n3. Click Login',
        expectedResult: 'Error message shown',
        priority: 'High',
      },
      {
        id: 'TC-003',
        module: 'Cart',
        title: 'Add item to cart',
        steps: '1. Go to details page\\n2. Click Add to Cart',
        expectedResult: 'Item should increment in cart badge',
        priority: 'Medium',
      },
    ],
    executions: [
      {
        id: 'TC-001',
        status: 'Pass',
        testerName: 'Alice',
        comments: 'Worked smoothly',
        executionDate: new Date().toISOString().split('T')[0],
      },
      {
        id: 'TC-002',
        status: 'Fail',
        testerName: 'Alice',
        comments: 'No error message displayed',
        executionDate: new Date().toISOString().split('T')[0],
      },
      { id: 'TC-003', status: 'Pending', testerName: '', comments: '', executionDate: '' },
    ],
    bugs: [
      {
        id: 'BUG-001',
        testCaseId: 'TC-002',
        severity: 'High',
        status: 'Open',
        assignedTo: 'DevTeam Alpha',
      },
    ],
    tableHeight: 450,
  };

  private stateSubject = new BehaviorSubject<UnitTestState>(this.loadFromLocalStorage());
  public state$: Observable<UnitTestState> = this.stateSubject.asObservable();
  public readonly testCasesSignal = signal<TestCase[]>(this.stateSubject.value.testCases);

  constructor() {
    this.syncService.onAuthChange((uid) => {
      if (uid) {
        this.loadFromFirestore();
      } else {
        const local = this.loadFromLocalStorage();
        this.stateSubject.next(local);
        this.testCasesSignal.set(local.testCases);
      }
    });
  }

  private loadFromLocalStorage(): UnitTestState {
    if (typeof window === 'undefined') return this.initialState;
    try {
      const raw = localStorage.getItem(LOCAL_STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw) as Partial<UnitTestState>;
        if (parsed && Array.isArray(parsed.testCases)) {
          return {
            testCases: parsed.testCases,
            executions: Array.isArray(parsed.executions) ? parsed.executions : [],
            bugs: Array.isArray(parsed.bugs) ? parsed.bugs : [],
            tableHeight: typeof parsed.tableHeight === 'number' ? parsed.tableHeight : 450,
          };
        }
      }
    } catch (err) {
      console.warn('UnitTestService: failed to load from localStorage', err);
    }
    return this.initialState;
  }

  private saveToLocalStorage(state: UnitTestState): void {
    if (typeof window === 'undefined') return;
    try {
      localStorage.setItem(LOCAL_STORAGE_KEY, JSON.stringify(state));
    } catch (err) {
      console.warn('UnitTestService: failed to save to localStorage', err);
    }
  }

  // ─── CRUD OPERATIONS ──────────────────────────────────────────

  updateState(partial: Partial<UnitTestState>) {
    const nextState = { ...this.stateSubject.value, ...partial };
    this.stateSubject.next(nextState);
    this.testCasesSignal.set(nextState.testCases);
    this.saveToLocalStorage(nextState);
    this.syncToFirestore();
  }

  // --- Firestore Sync ---
  private async syncToFirestore(): Promise<void> {
    if (!this.authService.isAuthenticated()) return;
    const data = this.stateSubject.value;
    await Promise.all([
      this.syncService.pushToFirestore(
        APP_NAME,
        'testCases',
        data.testCases as unknown as Record<string, unknown>[],
      ),
      this.syncService.pushToFirestore(
        APP_NAME,
        'executions',
        data.executions as unknown as Record<string, unknown>[],
      ),
      this.syncService.pushToFirestore(
        APP_NAME,
        'bugs',
        data.bugs as unknown as Record<string, unknown>[],
      ),
    ]);
  }

  async loadFromFirestore(): Promise<void> {
    if (!this.authService.isAuthenticated()) return;
    try {
      const testCases = await this.syncService.pullFromFirestore<TestCase>(APP_NAME, 'testCases');
      const executions = await this.syncService.pullFromFirestore<TestExecution>(
        APP_NAME,
        'executions',
      );
      const bugs = await this.syncService.pullFromFirestore<Bug>(APP_NAME, 'bugs');

      if (testCases.length > 0 || executions.length > 0 || bugs.length > 0) {
        const merged: UnitTestState = {
          ...this.stateSubject.value,
          testCases: testCases.length > 0 ? testCases : this.stateSubject.value.testCases,
          executions: executions.length > 0 ? executions : this.stateSubject.value.executions,
          bugs: bugs.length > 0 ? bugs : this.stateSubject.value.bugs,
        };
        this.stateSubject.next(merged);
        this.testCasesSignal.set(merged.testCases);
        this.saveToLocalStorage(merged);
      }
    } catch (e) {
      console.error('UnitTestService: failed to load from Firestore', e);
    }
  }

  async syncAllToFirestore(): Promise<void> {
    await this.syncToFirestore();
  }

  updateTableHeight(height: number) {
    this.updateState({ tableHeight: height });
  }

  // --- Test Cases ---
  getExistingTestCaseTitles(): string[] {
    return this.stateSubject.value.testCases.map((t) => t.title);
  }

  addTestCase(tc: TestCase) {
    const currentState = this.stateSubject.value;
    const testCases = [...currentState.testCases, tc];
    // Also create a "Pending" execution slot
    const executions = [
      ...currentState.executions,
      {
        id: tc.id,
        status: 'Pending',
        testerName: '',
        comments: '',
        executionDate: '',
      } as TestExecution,
    ];
    this.updateState({ testCases, executions });
  }

  /**
   * Adds multiple AI-generated test cases in one atomic update with sequential TC-XXX IDs
   * and matching Pending execution records.
   */
  addTestCasesBulk(items: Omit<TestCase, 'id'>[]): TestCase[] {
    if (!items.length) return [];

    const currentState = this.stateSubject.value;
    let maxNum = 0;
    for (const tc of currentState.testCases) {
      const match = tc.id.match(/(\d+)$/);
      if (match) {
        const num = parseInt(match[1], 10);
        if (num > maxNum) maxNum = num;
      }
    }

    const created: TestCase[] = items.map((item) => {
      maxNum += 1;
      return {
        id: `TC-${String(maxNum).padStart(3, '0')}`,
        module: item.module || 'General',
        title: item.title,
        steps: item.steps,
        expectedResult: item.expectedResult,
        priority: item.priority || 'Medium',
      };
    });

    const newExecutions: TestExecution[] = created.map((tc) => ({
      id: tc.id,
      status: 'Pending',
      testerName: '',
      comments: '',
      executionDate: '',
    }));

    this.updateState({
      testCases: [...currentState.testCases, ...created],
      executions: [...currentState.executions, ...newExecutions],
    });

    return created;
  }

  updateTestCase(tc: TestCase) {
    const currentState = this.stateSubject.value;
    const testCases = currentState.testCases.map((t) => (t.id === tc.id ? tc : t));
    this.updateState({ testCases });
  }

  deleteTestCase(id: string) {
    const currentState = this.stateSubject.value;
    const testCases = currentState.testCases.filter((t) => t.id !== id);
    const executions = currentState.executions.filter((e) => e.id !== id);
    const bugs = currentState.bugs.filter((b) => b.testCaseId !== id);
    this.updateState({ testCases, executions, bugs });
  }

  // --- Executions ---
  updateExecution(exec: TestExecution) {
    const currentState = this.stateSubject.value;
    const executions = currentState.executions.map((e) => (e.id === exec.id ? exec : e));
    this.updateState({ executions });
  }

  // --- Bugs ---
  addBug(bug: Bug) {
    const bugs = [...this.stateSubject.value.bugs, bug];
    this.updateState({ bugs });
  }

  updateBug(bug: Bug) {
    const bugs = this.stateSubject.value.bugs.map((b) => (b.id === bug.id ? bug : b));
    this.updateState({ bugs });
  }

  // ─── EXCEL INTEGRATION ───────────────────────────────────────

  exportToExcel() {
    const { testCases, executions, bugs } = this.stateSubject.value;

    const tcSheet = XLSX.utils.json_to_sheet(testCases);
    const execSheet = XLSX.utils.json_to_sheet(executions);
    const bugSheet = XLSX.utils.json_to_sheet(bugs);

    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, tcSheet, 'TestCases');
    XLSX.utils.book_append_sheet(wb, execSheet, 'Executions');
    XLSX.utils.book_append_sheet(wb, bugSheet, 'Bugs');

    XLSX.writeFile(wb, 'UnitTestTracker_DB.xlsx');
  }

  parseExcelFile(file: File): Promise<void> {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = (e: any) => {
        try {
          const data = new Uint8Array(e.target.result);
          const workbook = XLSX.read(data, { type: 'array' });

          const testCases = this.getSheetData<TestCase>(workbook, 'TestCases') || [];
          const executions = this.getSheetData<TestExecution>(workbook, 'Executions') || [];
          const bugs = this.getSheetData<Bug>(workbook, 'Bugs') || [];

          // Only update if sheets exist
          if (workbook.SheetNames.includes('TestCases')) {
            this.updateState({ testCases, executions, bugs });
          }
          resolve();
        } catch (error) {
          reject(error);
        }
      };
      reader.onerror = (error) => reject(error);
      reader.readAsArrayBuffer(file);
    });
  }

  private getSheetData<T>(workbook: XLSX.WorkBook, sheetName: string): T[] | null {
    if (!workbook.Sheets[sheetName]) return null;
    return XLSX.utils.sheet_to_json(workbook.Sheets[sheetName]) as T[];
  }
}
