import { Component, computed, effect, inject, input, signal } from '@angular/core';
import { TranslocoDirective } from '@jsverse/transloco';

import { CatalogApi } from '../core/catalog-api';
import { PublicLoyaltyCard, loyaltyCardUrl } from '../core/loyalty';
import { loyaltyCardImage } from '../core/loyalty-image';
import { renderQr } from '../core/qr';
import { Icon } from './icon';
import { LoyaltyPass } from './loyalty-pass';

/**
 * La tarjeta del cliente con su QR y el botón para guardarla como imagen. La usan la página
 * /tarjeta/{token} y la hoja del catálogo.
 */
@Component({
  selector: 'app-loyalty-card-view',
  imports: [LoyaltyPass, Icon, TranslocoDirective],
  template: `
    <ng-container *transloco="let t">
      <app-loyalty-pass
        [business]="card().business.name"
        [logoUrl]="logoUrl()"
        [color]="card().business.primary_color"
        [customer]="card().name"
        [stamps]="card().stamps"
        [total]="card().stamps_required"
        [reward]="card().reward"
        [stub]="!!qrUrl()"
      >
        @if (qrUrl(); as src) {
          <div class="qr">
            <img [src]="src" [alt]="t('loyalty.qrAlt')" width="132" height="132" />
            <p>{{ t('loyalty.qrHint') }}</p>
          </div>
        }
      </app-loyalty-pass>
      @if (qrUrl()) {
        <button type="button" class="button button--ghost" [disabled]="saving()" (click)="save()">
          <app-icon name="download" [size]="18" /> {{ t('loyalty.saveImage') }}
        </button>
      }
      @if (failed()) {
        <p class="alert" role="alert">{{ t('loyalty.saveError') }}</p>
      }
    </ng-container>
  `,
  styles: `
    :host {
      display: grid;
      grid-template-columns: minmax(0, 1fr);
      gap: 20px;
    }

    p {
      margin: 0;
    }

    .qr {
      display: flex;
      flex-wrap: wrap;
      gap: 16px;
      align-items: center;
      font-size: 14px;
    }

    /* Si no le queda este ancho al lado del código, baja. */
    .qr p {
      flex: 1 1 100px;
    }

    .qr img {
      flex: none;
      width: 132px;
      height: 132px;
      /* El QR trae su propio margen blanco: así se alinea con el resto. */
      margin: -6px;
    }
  `,
})
export class LoyaltyCardView {
  private readonly catalog = inject(CatalogApi);

  readonly card = input.required<PublicLoyaltyCard>();
  readonly token = input.required<string>();

  protected readonly qrUrl = signal<string | null>(null);
  protected readonly saving = signal(false);
  protected readonly failed = signal(false);
  private qr: HTMLCanvasElement | null = null;

  protected readonly logoUrl = computed(() => {
    const path = this.card().business.logo_path;
    return path ? this.catalog.imageUrl(path) : null;
  });
  private readonly color = computed(() => this.card().business.primary_color);

  constructor() {
    effect(() => void this.drawQr(loyaltyCardUrl(this.token()), this.color()));
  }

  protected async save(): Promise<void> {
    this.saving.set(true);
    this.failed.set(false);
    try {
      const card = this.card();
      const url = URL.createObjectURL(await loyaltyCardImage(card, this.qr!, this.logoUrl()));
      const link = document.createElement('a');
      link.href = url;
      link.download = `tarjeta-${card.business.slug}.png`;
      link.click();
      // Se libera después: si no, algunos navegadores cancelan la descarga.
      setTimeout(() => URL.revokeObjectURL(url), 10_000);
    } catch {
      this.failed.set(true);
    } finally {
      this.saving.set(false);
    }
  }

  private async drawQr(url: string, color: string): Promise<void> {
    try {
      this.qr = await renderQr(url, { color, logoUrl: null, size: 660 });
      this.qrUrl.set(this.qr.toDataURL('image/png'));
    } catch {
      // Sin el QR la tarjeta sirve igual: el negocio busca al cliente por su nombre.
    }
  }
}
