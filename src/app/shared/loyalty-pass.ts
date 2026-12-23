import { Component, computed, input } from '@angular/core';
import { TranslocoDirective } from '@jsverse/transloco';

import { readableTextColor } from '../core/color';
import { Stamps } from './stamps';

/**
 * La tarjeta de fidelidad, en el color del negocio. La usan la página del cliente y la vista
 * previa del panel. Lo que se ponga dentro (el QR) va en el talón, debajo del corte.
 */
@Component({
  selector: 'app-loyalty-pass',
  imports: [Stamps, TranslocoDirective],
  host: { '[style.--brand]': 'color()', '[style.--on-brand]': 'onBrand()' },
  template: `
    <article class="pass" *transloco="let t">
      <div class="pass__body" [class.is-whole]="!stub()">
        <header class="pass__head">
          @if (logoUrl(); as logo) {
            <img class="pass__logo" [src]="logo" alt="" />
          } @else {
            <span class="pass__logo" aria-hidden="true">{{ business().charAt(0) }}</span>
          }
          <div class="pass__names">
            <strong>{{ business() }}</strong>
            <p>{{ t('loyalty.cardOf', { name: customer() }) }}</p>
          </div>
        </header>

        <app-stamps [stamps]="stamps()" [total]="total()" />

        <div class="pass__foot" [class.is-full]="left() <= 0">
          <p class="pass__reward">
            <span>{{ t('loyalty.reward') }}</span>
            <strong>{{ reward() }}</strong>
          </p>
          <p class="pass__left">
            @if (left() <= 0) {
              {{ t('loyalty.cardFull') }}
            } @else {
              {{ t(left() === 1 ? 'loyalty.leftOne' : 'loyalty.left', { n: left() }) }}
            }
          </p>
        </div>
      </div>
      @if (stub()) {
        <!-- El recorte va en una franja sin texto: así nunca se come una letra. -->
        <div class="pass__tear" aria-hidden="true"></div>
        <div class="pass__stub"><ng-content /></div>
      }
    </article>
  `,
  styles: `
    :host {
      display: block;
      min-width: 0;
    }

    .pass {
      /* En el contenedor, para que la sombra siga la forma del recorte. */
      filter: drop-shadow(0 1px 1px rgb(20 20 30 / 0.14))
        drop-shadow(0 10px 20px rgb(20 20 30 / 0.12));
    }

    .pass__body {
      display: grid;
      gap: 28px;
      padding: 24px 24px 16px;
      border-radius: 18px 18px 0 0;
      background: var(--brand);
      color: var(--on-brand);
    }

    .pass__body.is-whole {
      padding-bottom: 24px;
      border-radius: 18px;
    }

    .pass__head {
      display: flex;
      gap: 14px;
      align-items: center;
    }

    .pass__logo {
      display: grid;
      flex: none;
      place-items: center;
      width: 52px;
      height: 52px;
      border-radius: 12px;
      background: #ffffff;
      color: #17171c;
      font-size: 22px;
      font-weight: 650;
      object-fit: contain;
    }

    .pass__names {
      min-width: 0;
      overflow-wrap: anywhere;
    }

    p {
      margin: 0;
      color: inherit;
    }

    .pass__names strong {
      display: block;
      font-size: 19px;
      font-weight: 650;
      letter-spacing: -0.01em;
      line-height: 1.25;
    }

    .pass__names p {
      font-size: 14px;
    }

    .pass__foot {
      display: flex;
      flex-wrap: wrap;
      gap: 4px 20px;
      align-items: end;
      justify-content: space-between;
      font-size: 14px;
    }

    .pass__reward {
      flex: 1 1 150px;
      min-width: 0;
      overflow-wrap: anywhere;
    }

    .pass__reward span {
      display: block;
    }

    .pass__reward strong {
      display: block;
      font-size: 18px;
      font-weight: 650;
      line-height: 1.3;
    }

    .pass__foot.is-full {
      padding: 14px 16px;
      border-radius: 12px;
      background: var(--on-brand);
      color: var(--brand);
    }

    .is-full .pass__left {
      font-weight: 600;
    }

    .pass__tear {
      height: 24px;
      /* Mitad color, mitad blanco: une las dos partes sin que se note la franja. */
      background: linear-gradient(var(--brand) 50%, #ffffff 50%);
      -webkit-mask-image:
        radial-gradient(circle at 0 50%, transparent 10px, black 10.5px),
        radial-gradient(circle at 100% 50%, transparent 10px, black 10.5px);
      mask-image:
        radial-gradient(circle at 0 50%, transparent 10px, black 10.5px),
        radial-gradient(circle at 100% 50%, transparent 10px, black 10.5px);
      -webkit-mask-position: left, right;
      mask-position: left, right;
      -webkit-mask-size: 51% 100%;
      mask-size: 51% 100%;
      -webkit-mask-repeat: no-repeat;
      mask-repeat: no-repeat;
    }

    .pass__stub {
      padding: 8px 24px 24px;
      border-radius: 0 0 18px 18px;
      background: #ffffff;
    }

    @media (max-width: 359px) {
      .pass__body,
      .pass__stub {
        padding-inline: 18px;
      }
    }
  `,
})
export class LoyaltyPass {
  readonly business = input.required<string>();
  readonly logoUrl = input<string | null>(null);
  readonly color = input.required<string>();
  readonly customer = input.required<string>();
  readonly stamps = input.required<number>();
  readonly total = input.required<number>();
  readonly reward = input.required<string>();
  /** Con talón: la parte blanca de abajo, donde va el QR. */
  readonly stub = input(false);

  protected readonly left = computed(() => this.total() - this.stamps());
  protected readonly onBrand = computed(() => readableTextColor(this.color()));
}
