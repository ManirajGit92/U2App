import { Injectable, computed, signal } from '@angular/core';
import { CompareDocument, CompareMode } from '../models/compare.models';

const STORAGE_DOCS_KEY = 'u2app.compare.documents.v2';
const STORAGE_ACTIVE_ID_KEY = 'u2app.compare.activeDocId.v2';

const DEFAULT_COMPARE_DOCUMENTS: Array<Omit<CompareDocument, 'id' | 'createdAt' | 'updatedAt'>> = [
  {
    name: 'Order Compare',
    mode: 'json',
    content1: `{
  "userId": 101,
  "username": "arjun_k",
  "email": "arjun@example.com",
  "isActive": true,
  "balance": 1250.75,
  "lastLogin": null,
  "roles": [
    "user",
    "editor"
  ],
  "address": {
    "street": "42 Anna Salai",
    "city": "Chennai",
    "postalCode": "600002",
    "country": "India"
  },
  "orders": [
    {
      "orderId": "ORD-8845",
      "item": "USB-C Hub",
      "quantity": 2,
      "price": 29.50,
      "delivered": false
    }
  ]
}`,
    content2: `{
  "userId": 101,
  "username": "arjun_k",
  "email": "arjun@example.com",
  "isActive": true,
  "balance": 1500.00,
  "lastLogin": null,
  "roles": [
    "user",
    "editor",
    "admin"
  ],
  "address": {
    "street": "42 Anna Salai",
    "city": "Chennai",
    "postalCode": "600002",
    "country": "India"
  },
  "orders": [
    {
      "orderId": "ORD-8845",
      "item": "USB-C Hub",
      "quantity": 3,
      "price": 29.50,
      "delivered": true
    }
  ]
}`,
  },
  {
    name: 'User Data Check',
    mode: 'json',
    content1: `{
  "id": "usr_4092",
  "name": "Priya Nair",
  "plan": "starter",
  "seats": 3,
  "legacyFlag": true,
  "notifications": {
    "email": true,
    "sms": false
  }
}`,
    content2: `{
  "id": "usr_4092",
  "name": "Priya Nair",
  "plan": "pro",
  "seats": 10,
  "notifications": {
    "email": true,
    "sms": true,
    "slack": true
  }
}`,
  },
  {
    name: 'Address Compare',
    mode: 'json',
    content1: `{
  "billing": {
    "line1": "12 MG Road",
    "city": "Bengaluru",
    "state": "KA",
    "zip": "560001"
  },
  "shippingSameAsBilling": true
}`,
    content2: `{
  "billing": {
    "line1": "12 MG Road",
    "city": "Bengaluru",
    "state": "Karnataka",
    "zip": "560001"
  },
  "shippingSameAsBilling": false,
  "deliveryNote": "Leave at front desk"
}`,
  },
  {
    name: 'Product JSON',
    mode: 'json',
    content1: `{
  "sku": "PRD-901",
  "title": "Mechanical Keyboard",
  "price": 89.99,
  "inStock": true,
  "tags": ["hardware", "rgb"]
}`,
    content2: `{
  "sku": "PRD-901",
  "title": "Mechanical Keyboard Pro",
  "price": 109.99,
  "inStock": true,
  "tags": ["hardware", "rgb", "wireless"],
  "warrantyMonths": 24
}`,
  },
];

@Injectable({ providedIn: 'root' })
export class CompareDocumentService {
  readonly documents = signal<CompareDocument[]>([]);
  readonly activeDocumentId = signal<string>('');
  readonly searchQuery = signal<string>('');

  readonly activeDocument = computed<CompareDocument>(() => {
    const id = this.activeDocumentId();
    const list = this.documents();
    return (
      list.find((doc) => doc.id === id) ??
      list[0] ?? {
        id: 'empty',
        name: 'Untitled Compare',
        mode: 'json',
        content1: '',
        content2: '',
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      }
    );
  });

  readonly filteredDocuments = computed<CompareDocument[]>(() => {
    const q = this.searchQuery().trim().toLowerCase();
    const list = this.documents();
    if (!q) return list;
    return list.filter((doc) => doc.name.toLowerCase().includes(q));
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

  createDocument(mode: CompareMode = 'json', name?: string): CompareDocument {
    const now = new Date().toISOString();
    const count = this.documents().length + 1;
    const newDoc: CompareDocument = {
      id: `cmp-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      name: (name || `Compare ${count}`).trim(),
      mode,
      content1: mode === 'json' ? '{\n  "key": "value 1"\n}' : 'Line 1\nLine 2',
      content2: mode === 'json' ? '{\n  "key": "value 2"\n}' : 'Line 1\nLine 2 updated',
      createdAt: now,
      updatedAt: now,
    };

    this.documents.update((list) => [newDoc, ...list]);
    this.activeDocumentId.set(newDoc.id);
    this.persistAll();
    return newDoc;
  }

  renameDocument(id: string, nextName: string): void {
    const trimmed = nextName.trim();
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
      const fresh = this.buildDefaults()[0];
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

  updateActiveDocument(patch: Partial<Pick<CompareDocument, 'content1' | 'content2' | 'mode'>>): void {
    const activeId = this.activeDocumentId();
    const now = new Date().toISOString();

    this.documents.update((list) =>
      list.map((doc) =>
        doc.id === activeId
          ? {
              ...doc,
              content1: patch.content1 !== undefined ? patch.content1 : doc.content1,
              content2: patch.content2 !== undefined ? patch.content2 : doc.content2,
              mode: patch.mode !== undefined ? patch.mode : doc.mode,
              updatedAt: now,
            }
          : doc,
      ),
    );
    this.persistDocuments();
  }

  private buildDefaults(): CompareDocument[] {
    const now = new Date().toISOString();
    return DEFAULT_COMPARE_DOCUMENTS.map((item, idx) => ({
      id: `default-cmp-${idx + 1}`,
      ...item,
      createdAt: now,
      updatedAt: now,
    }));
  }

  private loadFromStorage(): void {
    if (typeof window === 'undefined') {
      const defaults = this.buildDefaults();
      this.documents.set(defaults);
      this.activeDocumentId.set(defaults[0].id);
      return;
    }

    try {
      const raw = localStorage.getItem(STORAGE_DOCS_KEY);
      if (raw) {
        const parsed = JSON.parse(raw) as CompareDocument[];
        if (Array.isArray(parsed) && parsed.length > 0) {
          this.documents.set(parsed);
          const savedActive = localStorage.getItem(STORAGE_ACTIVE_ID_KEY);
          if (savedActive && parsed.some((d) => d.id === savedActive)) {
            this.activeDocumentId.set(savedActive);
          } else {
            this.activeDocumentId.set(parsed[0].id);
          }
          return;
        }
      }
    } catch {
      // Fall back to defaults
    }

    const defaults = this.buildDefaults();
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
      // Ignore quota errors
    }
  }

  private persistActiveId(): void {
    if (typeof window === 'undefined') return;
    try {
      localStorage.setItem(STORAGE_ACTIVE_ID_KEY, this.activeDocumentId());
    } catch {
      // Ignore quota errors
    }
  }
}
