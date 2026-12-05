import { Component, computed, inject, signal } from '@angular/core';
import { RouterOutlet, Router, NavigationEnd } from '@angular/router';
import { CommonModule } from '@angular/common';
import { NavbarComponent } from './shared/components/navbar/navbar.component';
import { AiCharacterAssistantComponent } from './shared/components/ai-character-assistant/ai-character-assistant.component';
import { LayoutStateService } from './core/services/layout-state.service';
import { filter } from 'rxjs';

@Component({
  selector: 'app-root',
  standalone: true,
  imports: [RouterOutlet, NavbarComponent, CommonModule, AiCharacterAssistantComponent],
  template: `
    <app-navbar *ngIf="!isFullScreen()" />
    <main class="main-content" [class.full-screen]="isFullScreen()">
      <router-outlet />
    </main>
    <app-ai-character-assistant *ngIf="!hideFloatingAssistant" />
  `,
  styles: [`
    .main-content {
      padding-top: 5rem;
      min-height: 100vh;
    }
    .main-content.full-screen {
      padding-top: 0;
      height: 100vh;
      overflow: hidden;
      display: flex;
      flex-direction: column;
    }
    @media (max-width: 768px) {
      .main-content:not(.full-screen) {
        padding-top: 6rem;
      }
    }
  `],
})
export class App {
  private readonly routeFullScreen = signal<boolean>(false);
  private readonly layoutState = inject(LayoutStateService);
  readonly isFullScreen = computed(
    () => this.routeFullScreen() || this.layoutState.manualFullScreen(),
  );
  hideFloatingAssistant = false;
  router = inject(Router);

  constructor() {
    this.checkFullScreen(window.location.pathname);
    this.router.events.pipe(
      filter(event => event instanceof NavigationEnd)
    ).subscribe((event: any) => {
      this.layoutState.resetManualFullScreen();
      this.checkFullScreen(event.urlAfterRedirects);
    });
  }

  private checkFullScreen(url: string) {
    this.hideFloatingAssistant =
      url.includes('/ai-girl-chat') ||
      url.includes('/html-viewer') ||
      url.includes('/compare') ||
      url.includes('/estimator') ||
      url.includes('/tax-calculator') ||
      url.includes('/real-life-steps');
    this.routeFullScreen.set(
      url.includes('/ai-girl-chat') ||
      url.includes('/free-billing') ||
      url.includes('/lodge-booking') ||
      url.includes('/easy-documents') ||
      url.includes('/billing-templates') ||
      url.includes('/goal-quest')
    );
  }
}
