import { Component, computed, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { TranslocoDirective, translate } from '@jsverse/transloco';

import { CatalogApi } from '../../../core/catalog-api';
import { errorMessage, formatPrice, normalize } from '../../../core/format';
import { Category, Item } from '../../../core/models';
import { Icon } from '../../../shared/icon';
import { CurrentBusiness } from '../current-business';

/** Cada filtro lleva su título en items.filters.{filtro}. */
const FILTERS = ['all', 'visible', 'soldOut', 'hidden'] as const;
type Filter = (typeof FILTERS)[number];

function matches(item: Item, filter: Filter): boolean {
  switch (filter) {
    case 'all':
      return true;
    case 'visible':
      return item.is_visible;
    case 'soldOut':
      return !item.is_available;
    case 'hidden':
      return !item.is_visible;
  }
}

@Component({
  selector: 'app-items',
  imports: [RouterLink, Icon, TranslocoDirective],
  styles: `
    .price {
      min-width: 84px;
      font-size: 14px;
      font-weight: 550;
      text-align: right;
      font-variant-numeric: tabular-nums;
    }

    /* Ancho fijo: al pasar de "Disponible" a "Agotado" las columnas no se corren. */
    .switch__text {
      min-width: 72px;
      text-align: left;
    }

    /* Celular: el precio junto al nombre; los controles debajo, a todo el ancho. */
    @media (max-width: 767px) {
      .list__row {
        flex-wrap: nowrap;
        display: grid;
        grid-template-columns: auto minmax(0, 1fr) auto;
      }

      .price {
        align-self: start;
        min-width: 0;
        max-width: 96px;
        padding-top: 1px;
      }

      .list__actions {
        grid-column: 1 / -1;
        flex-wrap: nowrap;
        gap: 0;
      }

      .list__actions .icon-button {
        flex: 0 1 40px;
        min-width: 0;
        height: 40px;
      }

      .list__actions .switch {
        margin-right: auto;
      }
    }
  `,
  template: `
    <ng-container *transloco="let t">
      <section class="section-header">
        <div>
          <h2>{{ t('items.title') }}</h2>
          <p class="muted">{{ t('items.lead') }}</p>
        </div>
        <a class="button" routerLink="nuevo">
          <app-icon name="plus" [size]="18" /> {{ t('items.addNew') }}
        </a>
      </section>

      @if (items().length) {
        <div class="toolbar">
          <div class="segmented" role="group" [attr.aria-label]="t('items.filterLabel')">
            @for (option of filters; track option) {
              <button
                type="button"
                [attr.aria-pressed]="filter() === option"
                (click)="filter.set(option)"
              >
                {{ t('items.filters.' + option) }}
                <span class="segmented__count">{{ counts()[option] }}</span>
              </button>
            }
          </div>
          <div class="toolbar__search">
            <app-icon name="search" [size]="16" />
            <input
              class="input"
              type="search"
              [placeholder]="t('items.search')"
              [attr.aria-label]="t('items.search')"
              [value]="search()"
              (input)="search.set($any($event.target).value)"
            />
          </div>
        </div>
      }

      @if (error(); as error) {
        <p class="alert">{{ error }}</p>
      }

      @if (loading()) {
        <p class="muted">{{ t('common.loading') }}</p>
      } @else if (!items().length) {
        <p class="empty">
          {{ t('items.empty') }} <a routerLink="nuevo">{{ t('items.addFirst') }}</a
          >.
        </p>
      } @else if (!visible().length) {
        <p class="empty">{{ t('items.noMatches') }}</p>
      } @else {
        <ul class="list">
          @for (item of visible(); track item.id; let i = $index, last = $last) {
            <li class="list__row" [class.is-muted]="!item.is_visible">
              @if (item.photos.length) {
                <img class="thumb" [src]="api.imageUrl(item.photos[0])" alt="" />
              } @else {
                <span class="thumb thumb--empty" aria-hidden="true"
                  ><app-icon name="image" [size]="22"
                /></span>
              }

              <div class="list__grow">
                <a class="list__title" [routerLink]="item.id">{{ item.name }}</a>
                <div class="list__meta">
                  <span>{{
                    (item.category_id && categoryNames().get(item.category_id)) ||
                      t('itemForm.noCategory')
                  }}</span>
                  @if (item.kind === 'service') {
                    <span class="badge">{{ t('kind.service') }}</span>
                  }
                  @if (item.compare_at_price !== null) {
                    <span class="badge">{{ t('items.onSale') }}</span>
                  }
                  @if (item.variants.length) {
                    <span class="badge">{{
                      t('items.variants', { n: item.variants.length })
                    }}</span>
                  }
                  @if (item.is_pinned) {
                    <span class="badge">{{ t('items.pinned') }}</span>
                  }
                  @if (!item.is_visible) {
                    <span class="badge badge--warn">{{ t('items.hidden') }}</span>
                  }
                </div>
              </div>

              <span class="price">{{ price(item) }}</span>

              <div class="list__actions">
                <button
                  type="button"
                  role="switch"
                  class="switch"
                  [disabled]="busy()"
                  [attr.aria-checked]="item.is_available"
                  [attr.aria-label]="t('itemForm.available') + ': ' + item.name"
                  (click)="toggle(item, 'is_available')"
                >
                  <span class="switch__text">{{
                    t(item.is_available ? 'itemForm.available' : 'card.soldOut')
                  }}</span>
                </button>
                <button
                  type="button"
                  class="icon-button"
                  [disabled]="i === 0 || filtering() || busy()"
                  (click)="move(i, -1)"
                  [attr.aria-label]="t('common.moveUp')"
                  [title]="t('common.moveUp')"
                >
                  <app-icon name="chevronUp" [size]="18" />
                </button>
                <button
                  type="button"
                  class="icon-button"
                  [disabled]="last || filtering() || busy()"
                  (click)="move(i, 1)"
                  [attr.aria-label]="t('common.moveDown')"
                  [title]="t('common.moveDown')"
                >
                  <app-icon name="chevronDown" [size]="18" />
                </button>
                <button
                  type="button"
                  class="icon-button"
                  [disabled]="busy()"
                  (click)="toggle(item, 'is_visible')"
                  [attr.aria-label]="t(item.is_visible ? 'items.hide' : 'items.show')"
                  [title]="t(item.is_visible ? 'items.hide' : 'items.show')"
                >
                  <app-icon [name]="item.is_visible ? 'eye' : 'eyeOff'" [size]="18" />
                </button>
                <a
                  class="icon-button"
                  [routerLink]="item.id"
                  [attr.aria-label]="t('items.edit')"
                  [title]="t('items.edit')"
                >
                  <app-icon name="pencil" [size]="16" />
                </a>
                <button
                  type="button"
                  class="icon-button icon-button--danger"
                  [disabled]="busy()"
                  (click)="remove(item)"
                  [attr.aria-label]="t('common.delete')"
                  [title]="t('common.delete')"
                >
                  <app-icon name="trash" [size]="16" />
                </button>
              </div>
            </li>
          }
        </ul>
      }
    </ng-container>
  `,
})
export class Items {
  protected readonly api = inject(CatalogApi);
  protected readonly current = inject(CurrentBusiness);
  private readonly businessId = this.current.id()!;

  protected readonly items = signal<Item[]>([]);
  protected readonly categories = signal<Category[]>([]);
  protected readonly categoryNames = computed(
    () => new Map(this.categories().map((c) => [c.id, c.name])),
  );
  protected readonly filters = FILTERS;
  protected readonly filter = signal<Filter>('all');
  protected readonly search = signal('');
  /** Con filtros no se puede reordenar: las posiciones son las de la lista completa. */
  protected readonly filtering = computed(
    () => this.filter() !== 'all' || this.search().trim() !== '',
  );
  protected readonly counts = computed(() => {
    const items = this.items();
    return Object.fromEntries(
      FILTERS.map((f) => [f, items.filter((i) => matches(i, f)).length]),
    ) as Record<Filter, number>;
  });
  protected readonly visible = computed(() => {
    const query = normalize(this.search().trim());
    return this.items().filter(
      (i) => matches(i, this.filter()) && (!query || normalize(i.name).includes(query)),
    );
  });
  protected readonly loading = signal(true);
  protected readonly busy = signal(false);
  protected readonly error = signal<string | null>(null);

  constructor() {
    void this.run(async () => {
      const [items, categories] = await Promise.all([
        this.api.listItems(this.businessId),
        this.api.listCategories(this.businessId),
      ]);
      this.items.set(items);
      this.categories.set(categories);
      this.loading.set(false);
    });
  }

  protected price(item: Item): string {
    return formatPrice(item.price, this.current.business()?.currency ?? 'USD');
  }

  protected toggle(item: Item, field: 'is_visible' | 'is_available'): Promise<void> {
    return this.run(async () => {
      const value = !item[field];
      await this.api.updateItem(item.id, { [field]: value });
      this.items.update((list) =>
        list.map((i) => (i.id === item.id ? { ...i, [field]: value } : i)),
      );
    });
  }

  protected remove(item: Item): Promise<void> {
    if (!confirm(translate('items.confirmDelete', { name: item.name }))) {
      return Promise.resolve();
    }
    return this.run(async () => {
      await this.api.deleteItem(item);
      this.items.update((list) => list.filter((i) => i.id !== item.id));
    });
  }

  protected move(index: number, delta: -1 | 1): Promise<void> {
    return this.run(async () => {
      const list = [...this.items()];
      [list[index], list[index + delta]] = [list[index + delta], list[index]];
      this.items.set(list);
      this.items.set(await this.api.savePositions('items', list));
    });
  }

  /** Ejecuta una acción mostrando el estado "ocupado" y el error si falla. */
  private async run(action: () => Promise<void>): Promise<void> {
    this.busy.set(true);
    this.error.set(null);
    try {
      await action();
    } catch (e) {
      this.error.set(errorMessage(e));
      this.loading.set(false);
    } finally {
      this.busy.set(false);
    }
  }
}
