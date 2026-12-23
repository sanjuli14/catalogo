import { Component, OnDestroy, effect, inject } from '@angular/core';
import { RouterLink, RouterLinkActive, RouterOutlet } from '@angular/router';
import { TranslocoDirective, translate } from '@jsverse/transloco';

import { AppManifest } from '../../core/app-manifest';
import { CatalogApi } from '../../core/catalog-api';
import { Language } from '../../core/i18n';

import { Icon, IconName } from '../../shared/icon';
import { PanelHeader } from '../../shared/panel-header';
import { CurrentBusiness } from './current-business';

/** Secciones del menú. key: admin.tabs.{key} en los archivos de traducción. */
const SECTIONS: { path: string; icon: IconName; key: string }[] = [
  { path: 'productos', icon: 'bag', key: 'products' },
  { path: 'categorias', icon: 'layers', key: 'categories' },
  { path: 'fidelidad', icon: 'gift', key: 'loyalty' },
  { path: 'estadisticas', icon: 'chart', key: 'stats' },
  { path: 'compartir', icon: 'share', key: 'share' },
  { path: 'negocio', icon: 'store', key: 'business' },
];

@Component({
  selector: 'app-admin',
  imports: [PanelHeader, RouterLink, RouterLinkActive, RouterOutlet, Icon, TranslocoDirective],
  providers: [CurrentBusiness],
  template: `
    <ng-container *transloco="let t">
      <app-panel-header [title]="current.business()?.name ?? t('admin.title')">
        @if (current.business(); as business) {
          <a
            class="button button--ghost button--sm"
            [href]="'/' + business.slug"
            target="_blank"
            rel="noopener"
          >
            <app-icon name="arrowUpRight" [size]="16" />
            <span class="button__text">{{ t('admin.viewCatalog') }}</span>
          </a>
        }
      </app-panel-header>
      @if (current.managedBySuperadmin) {
        <p class="superadmin-bar">
          {{ t('admin.asSuperadmin') }}
          <a routerLink="/superadmin">← {{ t('admin.allBusinesses') }}</a>
        </p>
      }

      @if (!current.id()) {
        <main class="panel">
          <p class="alert">{{ t('admin.noBusiness') }}</p>
        </main>
      } @else {
        <div class="admin-layout">
          <nav class="section-nav" [attr.aria-label]="t('admin.sections')">
            @for (section of sections; track section.path) {
              <a
                #link
                [routerLink]="section.path"
                routerLinkActive
                ariaCurrentWhenActive="page"
                (isActiveChange)="
                  $event && link.scrollIntoView({ block: 'nearest', inline: 'nearest' })
                "
              >
                <app-icon [name]="section.icon" [size]="18" /> {{ t('admin.tabs.' + section.key) }}
              </a>
            }
          </nav>

          <main class="panel">
            @if (current.business()?.status === 'pending') {
              <p class="notice">{{ t('admin.pending') }}</p>
            }
            @if (current.business()?.status === 'suspended') {
              <p class="alert">{{ t('admin.suspended') }}</p>
            }
            @if (current.error(); as error) {
              <p class="alert">{{ error }}</p>
            }
            <router-outlet />
          </main>
        </div>
      }
    </ng-container>
  `,
})
export class Admin implements OnDestroy {
  protected readonly current = inject(CurrentBusiness);
  protected readonly sections = SECTIONS;
  private readonly manifest = inject(AppManifest);
  private readonly api = inject(CatalogApi);
  private readonly language = inject(Language);

  constructor() {
    // Instalado desde aquí, el panel del dueño queda como app con el logo de su negocio.
    // El superadmin administrando otro negocio sigue con la app de la plataforma.
    effect(() => {
      const business = this.current.business();
      this.language.current();
      if (!business || this.current.managedBySuperadmin) return;
      void this.manifest.use({
        name: translate('appBar.adminName', { name: business.name }),
        shortName: business.name,
        startPath: '/admin',
        color: business.primary_color,
        iconUrl: business.icon_path ? this.api.imageUrl(business.icon_path) : null,
        logoUrl: business.logo_path ? this.api.imageUrl(business.logo_path) : null,
      });
    });
  }

  ngOnDestroy(): void {
    this.manifest.reset();
  }
}
