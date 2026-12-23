import { Component, input } from '@angular/core';
import { TranslocoDirective } from '@jsverse/transloco';

import { intlLocale } from '../core/format';
import { LoyaltyMove } from '../core/loyalty';

/** Últimos movimientos de una tarjeta (la usan el panel y la página del cliente). */
@Component({
  selector: 'app-loyalty-history',
  imports: [TranslocoDirective],
  template: `
    <ul class="moves" *transloco="let t">
      @for (move of moves(); track $index) {
        <li>
          <span class="moves__what">
            {{ t('loyalty.moves.' + move.kind) }}
            @if (move.note) {
              <small>{{ move.note }}</small>
            }
          </span>
          <span class="moves__amount">{{ move.amount > 0 ? '+' : '' }}{{ move.amount }}</span>
          <time [attr.datetime]="move.created_at">{{ date(move.created_at) }}</time>
        </li>
      } @empty {
        <li class="muted">{{ t('loyalty.noMoves') }}</li>
      }
    </ul>
  `,
  styles: `
    .moves {
      margin: 0;
      padding: 0;
      font-size: 14px;
      list-style: none;
    }

    .moves li {
      display: flex;
      gap: 12px;
      align-items: baseline;
      padding: 8px 0;
    }

    .moves li + li {
      border-top: 1px solid var(--color-border);
    }

    .moves__what {
      flex: 1;
      min-width: 0;
      overflow-wrap: anywhere;
    }

    small {
      display: block;
      color: var(--color-muted);
      font-size: 13px;
    }

    .moves__amount {
      font-weight: 600;
      font-variant-numeric: tabular-nums;
    }

    time {
      min-width: 56px;
      color: var(--color-muted);
      font-size: 13px;
      text-align: right;
    }
  `,
})
export class LoyaltyHistory {
  readonly moves = input.required<LoyaltyMove[]>();

  protected date(iso: string): string {
    return new Date(iso).toLocaleDateString(intlLocale(), { day: 'numeric', month: 'short' });
  }
}
