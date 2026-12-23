import { Component, computed, input } from '@angular/core';
import { TranslocoDirective } from '@jsverse/transloco';

import { Icon } from './icon';

/**
 * Cuadrícula de sellos sobre el color del negocio: los ganados llenos, los que faltan con
 * su número y el último con el regalo.
 */
@Component({
  selector: 'app-stamps',
  imports: [Icon, TranslocoDirective],
  template: `
    <div
      class="stamps"
      role="img"
      *transloco="let t"
      [style.--columns]="columns()"
      [class.is-short]="total() < 4"
      [attr.aria-label]="t('loyalty.progress', { n: filled(), total: total() })"
    >
      @for (n of slots(); track n) {
        <span class="stamp" [class.is-filled]="n <= filled()" [class.is-gift]="n === total()">
          @if (n === total()) {
            <app-icon name="gift" [size]="22" />
          } @else if (n <= filled()) {
            <app-icon name="check" [size]="20" [stroke]="2.75" />
          } @else {
            {{ n }}
          }
        </span>
      }
    </div>
  `,
  styles: `
    .stamps {
      display: grid;
      grid-template-columns: repeat(var(--columns), minmax(0, 54px));
      gap: 12px 8px;
      justify-content: space-between;
    }

    .stamps.is-short {
      column-gap: 16px;
      justify-content: start;
    }

    .stamp {
      display: grid;
      place-items: center;
      aspect-ratio: 1;
      border: 1.5px solid color-mix(in srgb, var(--on-brand) 55%, transparent);
      border-radius: 50%;
      color: var(--on-brand);
      font-size: 15px;
      font-weight: 500;
      font-variant-numeric: tabular-nums;
    }

    .stamp.is-gift {
      border: 2px solid var(--on-brand);
    }

    .stamp.is-filled {
      border-color: var(--on-brand);
      background: var(--on-brand);
      color: var(--brand);
    }
  `,
})
export class Stamps {
  readonly stamps = input.required<number>();
  readonly total = input.required<number>();

  /** Si el dueño bajó los sellos necesarios, el saldo puede pasar del total. */
  protected readonly filled = computed(() => Math.min(this.stamps(), this.total()));
  protected readonly slots = computed(() => Array.from({ length: this.total() }, (_, i) => i + 1));

  /** Las columnas que dejan la última fila más completa: 8 va en 4 + 4 y 10 en 5 + 5. */
  protected readonly columns = computed(() => {
    const total = this.total();
    if (total <= 5) return total;
    const gaps = (columns: number) => (columns - (total % columns)) % columns;
    return [5, 6, 4].reduce((best, columns) => (gaps(columns) < gaps(best) ? columns : best));
  });
}
