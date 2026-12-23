import { Component, inject, input } from '@angular/core';
import { Router } from '@angular/router';
import { TranslocoDirective } from '@jsverse/transloco';

import { AppManifest } from '../core/app-manifest';
import { Auth } from '../core/auth';
import { Icon } from './icon';
import { LangSwitch } from './lang-switch';

/** Encabezado de los paneles. Las acciones propias de cada panel llegan por <ng-content>. */
@Component({
  selector: 'app-panel-header',
  imports: [Icon, TranslocoDirective, LangSwitch],
  template: `
    <header class="panel-header" *transloco="let t">
      <div class="panel-header__brand">
        <img src="icono/icono.png" alt="" width="28" height="28" />
        <h1>{{ title() }}</h1>
      </div>
      <div class="panel-header__user">
        <span class="panel-header__email">{{ auth.session()?.user?.email }}</span>
        <ng-content />
        @if (manifest.canInstall()) {
          <button type="button" class="button button--sm" (click)="manifest.install()">
            <app-icon name="download" [size]="16" />
            <span class="button__text">{{ t('appBar.install') }}</span>
          </button>
        }
        <app-lang-switch />
        <button type="button" class="button button--ghost button--sm" (click)="signOut()">
          <app-icon name="logout" [size]="16" />
          <span class="button__text">{{ t('panelHeader.signOut') }}</span>
        </button>
      </div>
    </header>
  `,
})
export class PanelHeader {
  protected readonly auth = inject(Auth);
  protected readonly manifest = inject(AppManifest);
  private readonly router = inject(Router);

  readonly title = input.required<string>();

  protected async signOut(): Promise<void> {
    await this.auth.signOut();
    await this.router.navigate(['/login']);
  }
}
