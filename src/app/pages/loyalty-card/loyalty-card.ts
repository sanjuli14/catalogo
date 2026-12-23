import { Component, OnInit, computed, inject, input, signal } from '@angular/core';
import { Title } from '@angular/platform-browser';
import { RouterLink } from '@angular/router';
import { TranslocoDirective } from '@jsverse/transloco';

import { Auth } from '../../core/auth';
import { errorMessage } from '../../core/format';
import { LoyaltyApi, PublicLoyaltyCard, rememberCard } from '../../core/loyalty';
import { LangSwitch } from '../../shared/lang-switch';
import { LoyaltyHistory } from '../../shared/loyalty-history';
import { LoyaltyCardView } from '../../shared/loyalty-card-view';

/** /tarjeta/{token}: la tarjeta de un cliente. El enlace es privado y solo permite verla. */
@Component({
  selector: 'app-loyalty-card',
  imports: [RouterLink, LoyaltyCardView, LoyaltyHistory, LangSwitch, TranslocoDirective],
  template: `
    <main class="page" *transloco="let t">
      @if (loading()) {
        <p class="muted">{{ t('common.loading') }}</p>
      } @else if (card(); as c) {
        @if (isOwner()) {
          <a class="button" routerLink="/admin/fidelidad" [queryParams]="{ cliente: token() }">{{
            t('loyalty.openInPanel')
          }}</a>
        }
        <h1 class="visually-hidden">{{ t('loyalty.title') }}: {{ c.business.name }}</h1>
        <app-loyalty-card-view [card]="c" [token]="token()" />
        <a class="button button--ghost" [routerLink]="['/', c.business.slug]">{{
          t('product.fullCatalog')
        }}</a>

        @if (c.history.length) {
          <section class="history">
            <h2>{{ t('loyalty.history') }}</h2>
            <app-loyalty-history [moves]="c.history" />
          </section>
        }
        <app-lang-switch class="lang" />
      } @else {
        <section class="card gone">
          <h1>{{ t(error() ? 'loyalty.loadError' : 'loyalty.cardGone') }}</h1>
          <p class="muted">{{ error() ?? t('loyalty.cardGoneText') }}</p>
          <a class="button button--ghost" routerLink="/">{{ t('notFound.home') }}</a>
        </section>
      }
    </main>
  `,
  styles: `
    .page {
      display: grid;
      grid-template-columns: minmax(0, 420px);
      gap: 20px;
      justify-content: center;
      padding: 32px 16px 48px;
    }

    h1,
    h2,
    p {
      margin: 0;
    }

    .gone {
      display: grid;
      gap: 16px;
    }

    .gone h1 {
      font-size: 20px;
    }

    .history {
      padding: 12px 8px 0;
    }

    .history h2 {
      margin-bottom: 4px;
      font-size: 15px;
      font-weight: 650;
    }

    .lang {
      justify-self: center;
    }
  `,
})
export class LoyaltyCardPage implements OnInit {
  private readonly api = inject(LoyaltyApi);
  private readonly auth = inject(Auth);
  private readonly title = inject(Title);

  readonly token = input.required<string>();

  protected readonly card = signal<PublicLoyaltyCard | null>(null);
  protected readonly loading = signal(true);
  protected readonly error = signal<string | null>(null);

  /** El dueño escaneó el QR del cliente: puede ir directo a sumarle el sello. */
  protected readonly isOwner = computed(() => {
    const card = this.card();
    return !!card && this.auth.profile()?.business_id === card.business_id;
  });

  // En ngOnInit (no en el constructor): el router ya asignó el token de la ruta.
  ngOnInit(): void {
    void this.load();
  }

  private async load(): Promise<void> {
    try {
      const [card] = await Promise.all([this.api.getByToken(this.token()), this.auth.ready]);
      this.card.set(card);
      if (!card) return;
      this.title.setTitle(card.business.name);
      // El dueño y el superadmin abren tarjetas de otros. El dueño de otro negocio sí puede
      // ser cliente de este.
      const isStaff = this.isOwner() || this.auth.profile()?.role === 'superadmin';
      if (!isStaff) rememberCard(card.business_id, this.token());
    } catch (e) {
      this.error.set(errorMessage(e));
    } finally {
      this.loading.set(false);
    }
  }
}
