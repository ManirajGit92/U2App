import { Injectable, signal } from '@angular/core';

@Injectable({ providedIn: 'root' })
export class LayoutStateService {
  readonly manualFullScreen = signal<boolean>(false);

  setManualFullScreen(value: boolean): void {
    this.manualFullScreen.set(value);
  }

  toggleManualFullScreen(): void {
    this.manualFullScreen.update((v) => !v);
  }

  resetManualFullScreen(): void {
    this.manualFullScreen.set(false);
  }
}
