import { Component, computed, inject, input, signal } from '@angular/core';
import {
  FormsModule,
  NonNullableFormBuilder,
  ReactiveFormsModule,
  Validators,
} from '@angular/forms';
import { TranslocoDirective, translate } from '@jsverse/transloco';

import { CatalogApi } from '../../../core/catalog-api';
import { errorMessage, intlLocale, normalize } from '../../../core/format';
import {
  LoyaltyApi,
  LoyaltyCard,
  LoyaltyMove,
  LoyaltyProgram,
  loyaltyCardUrl,
} from '../../../core/loyalty';
import { plain, whatsappChatUrl } from '../../../core/whatsapp';
import { Icon } from '../../../shared/icon';
import { LoyaltyHistory } from '../../../shared/loyalty-history';
import { LoyaltyPass } from '../../../shared/loyalty-pass';
import { CurrentBusiness } from '../current-business';

/** Cada filtro lleva su título en loyalty.filters.{filtro}. */
const FILTERS = ['all', 'ready', 'away'] as const;
type Filter = (typeof FILTERS)[number];

/** Días sin un sello para contar a un cliente en "Sin volver". */
const AWAY_DAYS = 30;

/**
 * Teléfono con código de país: al menos 10 dígitos, para que no pase un número local (con ese
 * no llega el WhatsApp). Se aceptan +, espacios y guiones: se quitan al guardar.
 */
const PHONE = /^(\D*\d){10,15}\D*$/;

/** Tarjeta de fidelidad: configuración, clientes y sellos. */
@Component({
  selector: 'app-loyalty',
  imports: [
    FormsModule,
    ReactiveFormsModule,
    Icon,
    LoyaltyPass,
    LoyaltyHistory,
    TranslocoDirective,
  ],
  template: `
    <ng-container *transloco="let t">
      <section class="section-header">
        <div>
          <h2>{{ t('loyalty.title') }}</h2>
          <p class="muted">{{ t('loyalty.lead') }}</p>
        </div>
        @if (program()?.is_active) {
          <div class="head-actions">
            <button
              type="button"
              class="button button--ghost"
              [attr.aria-expanded]="showSettings()"
              (click)="showSettings.set(!showSettings())"
            >
              {{ t('loyalty.configure') }}
            </button>
            <button type="button" class="button" (click)="adding.set(!adding())">
              @if (adding()) {
                {{ t('common.cancel') }}
              } @else {
                <app-icon name="plus" [size]="18" /> {{ t('loyalty.addCustomer') }}
              }
            </button>
          </div>
        }
      </section>

      @if (loading()) {
        <p class="muted">{{ t('common.loading') }}</p>
      } @else if (ready()) {
        @if (showSettings() || !program()?.is_active) {
          <form class="card settings" [formGroup]="form" (ngSubmit)="saveProgram()">
            <div class="settings__fields">
              <label class="check">
                <input type="checkbox" formControlName="is_active" /> {{ t('loyalty.active') }}
              </label>
              <label class="field">
                <span>{{ t('loyalty.required') }}</span>
                <input
                  type="number"
                  formControlName="stamps_required"
                  min="2"
                  max="30"
                  step="1"
                  inputmode="numeric"
                />
                <small [class.error-text]="form.controls.stamps_required.invalid">{{
                  t('loyalty.requiredHint')
                }}</small>
              </label>
              <label class="field">
                <span>{{ t('loyalty.reward') }}</span>
                <input
                  formControlName="reward"
                  maxlength="80"
                  [placeholder]="t('loyalty.rewardPlaceholder')"
                />
              </label>
              <button type="submit" class="button" [disabled]="form.invalid || busy()">
                {{ t('common.save') }}
              </button>
            </div>
            <div class="preview">
              <span class="muted">{{ t('loyalty.preview') }}</span>
              @if (current.business(); as b) {
                <app-loyalty-pass
                  [business]="b.name"
                  [logoUrl]="b.logo_path ? catalog.imageUrl(b.logo_path) : null"
                  [color]="b.primary_color"
                  [customer]="t('loyalty.previewName')"
                  [stamps]="previewStamps()"
                  [total]="previewTotal()"
                  [reward]="form.controls.reward.value || t('loyalty.rewardPlaceholder')"
                />
              }
            </div>
          </form>
        }

        @if (adding() && program()?.is_active) {
          <form class="card form-grid" [formGroup]="customerForm" (ngSubmit)="addCustomer()">
            <label class="field">
              <span>{{ t('itemForm.name') }}</span>
              <input formControlName="name" maxlength="80" autocomplete="off" />
            </label>
            <label class="field">
              <span>WhatsApp</span>
              <input
                formControlName="phone"
                inputmode="tel"
                autocomplete="off"
                placeholder="5355551234"
              />
              <small
                [class.error-text]="
                  customerForm.controls.phone.touched &&
                  customerForm.controls.phone.dirty &&
                  customerForm.controls.phone.invalid
                "
                >{{ t('loyalty.phoneHint') }}</small
              >
            </label>
            <div class="form-actions form-grid__full">
              <button type="submit" class="button" [disabled]="customerForm.invalid || busy()">
                {{ t('loyalty.createCard') }}
              </button>
            </div>
          </form>
        }

        @if (cards().length) {
          <section class="stats" [attr.aria-label]="t('items.summary')">
            <div class="stat">
              <span class="stat__label">{{ t('loyalty.customers') }}</span>
              <span class="stat__value">{{ cards().length }}</span>
            </div>
            <div class="stat">
              <span class="stat__label">{{ t('loyalty.readyCount') }}</span>
              <span class="stat__value">{{ counts().ready }}</span>
            </div>
            <div class="stat">
              <span class="stat__label">{{ t('loyalty.redeemed') }}</span>
              <span class="stat__value">{{ redeemed() }}</span>
            </div>
          </section>

          <div class="toolbar">
            <div class="segmented" role="group" [attr.aria-label]="t('items.filterLabel')">
              @for (option of filters; track option) {
                <button
                  type="button"
                  [attr.aria-pressed]="filter() === option"
                  (click)="filter.set(option)"
                >
                  {{ t('loyalty.filters.' + option) }}
                  <span class="segmented__count">{{ counts()[option] }}</span>
                </button>
              }
            </div>
            <div class="toolbar__search">
              <app-icon name="search" [size]="16" />
              <input
                class="input"
                type="search"
                [placeholder]="t('loyalty.search')"
                [attr.aria-label]="t('loyalty.search')"
                [value]="search()"
                (input)="search.set($any($event.target).value)"
              />
            </div>
          </div>
        }

        @if (!cards().length) {
          @if (program()?.is_active) {
            <p class="empty">{{ t('loyalty.empty') }}</p>
          }
        } @else if (!visible().length) {
          <p class="empty">{{ t('loyalty.noMatches') }}</p>
        } @else {
          <ul class="list">
            @for (card of visible(); track card.id) {
              <li class="list__row">
                <div class="list__grow">
                  <span class="list__title">{{ card.name }}</span>
                  <div class="list__meta">
                    <span>+{{ card.phone }}</span>
                    <span>{{
                      card.last_stamp_at
                        ? t('loyalty.lastStamp', { date: date(card.last_stamp_at) })
                        : t('loyalty.neverStamped')
                    }}</span>
                  </div>
                </div>
                <div class="progress">
                  @if (isFull(card)) {
                    <span class="badge badge--ready">{{ t('loyalty.full') }}</span>
                  } @else {
                    <span>{{
                      t('loyalty.count', { n: card.stamps, total: program()!.stamps_required })
                    }}</span>
                  }
                  <span class="bar" aria-hidden="true"
                    ><span [style.width.%]="percent(card)"></span
                  ></span>
                </div>
                <div class="list__actions">
                  @if (isFull(card)) {
                    <button
                      type="button"
                      class="button button--sm main-action"
                      [disabled]="busy() || !program()!.is_active"
                      (click)="redeem(card)"
                    >
                      <app-icon name="gift" [size]="16" /> {{ t('loyalty.redeem') }}
                    </button>
                  } @else {
                    <button
                      type="button"
                      class="button button--sm main-action"
                      [class.button--ghost]="stampedToday(card)"
                      [disabled]="busy() || stampedToday(card) || !program()!.is_active"
                      (click)="stamp(card)"
                    >
                      {{ t(stampedToday(card) ? 'loyalty.stampedToday' : 'loyalty.stamp') }}
                    </button>
                  }
                  <a
                    class="icon-button"
                    [href]="messageUrl(card)"
                    target="_blank"
                    rel="noopener"
                    [attr.aria-label]="t('loyalty.notifyLabel', { name: card.name })"
                    [title]="t('loyalty.notify')"
                  >
                    <app-icon name="whatsapp" [size]="18" />
                  </a>
                  <button
                    type="button"
                    class="icon-button"
                    [attr.aria-expanded]="openId() === card.id"
                    [attr.aria-label]="t('loyalty.details', { name: card.name })"
                    [title]="t('loyalty.details', { name: card.name })"
                    (click)="toggleDetail(card)"
                  >
                    <app-icon
                      [name]="openId() === card.id ? 'chevronUp' : 'chevronDown'"
                      [size]="18"
                    />
                  </button>
                </div>

                @if (openId() === card.id) {
                  <div class="detail">
                    <section>
                      <h3>{{ t('loyalty.history') }}</h3>
                      @if (history(); as moves) {
                        <app-loyalty-history [moves]="moves" />
                      } @else {
                        <p class="muted">{{ t('common.loading') }}</p>
                      }
                      @if (canUndo()) {
                        <button
                          type="button"
                          class="button button--ghost button--sm"
                          [disabled]="busy()"
                          (click)="undo(card)"
                        >
                          {{ t('loyalty.undo') }}
                        </button>
                      }
                    </section>
                    <section>
                      <h3>{{ t('loyalty.adjust') }}</h3>
                      <form class="adjust" (ngSubmit)="adjust(card)">
                        <label class="field">
                          <span>{{ t('loyalty.adjustAmount') }}</span>
                          <input
                            type="number"
                            name="change"
                            step="1"
                            placeholder="1"
                            [(ngModel)]="change"
                          />
                        </label>
                        <label class="field">
                          <span>{{ t('loyalty.adjustReason') }}</span>
                          <input name="reason" maxlength="200" [(ngModel)]="reason" />
                        </label>
                        <button
                          type="submit"
                          class="button button--ghost"
                          [disabled]="!change || !reason.trim() || busy() || !program()!.is_active"
                        >
                          {{ t('loyalty.adjustSave') }}
                        </button>
                      </form>
                      <h3>{{ t('loyalty.customerData') }}</h3>
                      <form class="adjust adjust--even" (ngSubmit)="saveCustomer(card)">
                        <label class="field">
                          <span>{{ t('itemForm.name') }}</span>
                          <input name="editName" maxlength="80" [(ngModel)]="editName" />
                        </label>
                        <label class="field">
                          <span>WhatsApp</span>
                          <input name="editPhone" inputmode="tel" [(ngModel)]="editPhone" />
                        </label>
                        <button
                          type="submit"
                          class="button button--ghost"
                          [disabled]="!editName.trim() || !editPhone.trim() || busy()"
                        >
                          {{ t('common.save') }}
                        </button>
                      </form>
                      <div class="detail__foot">
                        <a
                          class="button button--ghost button--sm"
                          [href]="cardUrl(card)"
                          target="_blank"
                          rel="noopener"
                        >
                          {{ t('loyalty.openCard') }} <app-icon name="arrowUpRight" [size]="16" />
                        </a>
                        <button
                          type="button"
                          class="button button--ghost button--sm"
                          [disabled]="busy()"
                          (click)="renewLink(card)"
                        >
                          {{ t('loyalty.renewLink') }}
                        </button>
                        <button
                          type="button"
                          class="button button--danger button--sm"
                          [disabled]="busy()"
                          (click)="remove(card)"
                        >
                          {{ t('loyalty.deleteCustomer') }}
                        </button>
                      </div>
                    </section>
                  </div>
                }
              </li>
            }
          </ul>
        }
      }

      <!-- Fijos abajo: se ven aunque el cliente esté al final de una lista larga. -->
      <div class="notice-bar" aria-live="polite">
        @if (notice(); as message) {
          <div class="success notice-row">
            <span>{{ message.text }}</span>
            @if (message.card; as card) {
              <a
                class="button button--ghost button--sm"
                [href]="messageUrl(card)"
                target="_blank"
                rel="noopener"
              >
                <app-icon name="whatsapp" [size]="16" /> {{ t('loyalty.notify') }}
              </a>
            }
            <button
              type="button"
              class="icon-button"
              (click)="notice.set(null)"
              [attr.aria-label]="t('common.close')"
            >
              <app-icon name="close" [size]="18" />
            </button>
          </div>
        }
      </div>
      @if (error(); as error) {
        <p class="alert error-bar" role="alert">{{ error }}</p>
      }
    </ng-container>
  `,
  styles: `
    .head-actions {
      display: flex;
      flex-wrap: wrap;
      gap: 8px;
    }

    .settings {
      display: grid;
      gap: 24px;
    }

    .settings__fields {
      display: grid;
      gap: 18px;
      justify-items: start;
      align-content: start;
    }

    .settings__fields .field {
      width: 100%;
    }

    .preview {
      display: grid;
      gap: 12px;
      align-content: start;
      width: 100%;
      min-width: 0;
      max-width: 420px;
      font-size: 14px;
    }

    .notice-row {
      display: flex;
      flex-wrap: wrap;
      gap: 10px;
      align-items: center;
      margin: 0;
      box-shadow: 0 8px 24px rgb(20 20 30 / 0.14);
    }

    .notice-row > span {
      flex: 1 1 160px;
    }

    .progress {
      display: grid;
      gap: 6px;
      width: 120px;
      font-size: 13px;
      font-variant-numeric: tabular-nums;
    }

    .bar {
      height: 6px;
      overflow: hidden;
      border-radius: 3px;
      background: #e4e4e9;
    }

    .bar span {
      display: block;
      height: 100%;
      border-radius: 3px;
      background: var(--color-primary);
    }

    .badge--ready {
      justify-self: start;
      background: var(--color-success-bg);
      color: var(--color-success-text);
    }

    .main-action {
      min-width: 148px;
    }

    .detail {
      display: grid;
      flex: 1 0 100%;
      gap: 24px;
      min-width: 0;
      padding: 16px 0 8px;
      border-top: 1px solid var(--color-border);
    }

    .detail section {
      min-width: 0;
    }

    .detail h3 {
      margin: 0 0 8px;
      font-size: 14px;
    }

    .adjust {
      display: grid;
      grid-template-columns: minmax(0, 1fr) minmax(0, 2fr);
      gap: 12px;
      align-items: end;
      margin-bottom: 24px;
    }

    .adjust--even {
      grid-template-columns: minmax(0, 1fr) minmax(0, 1fr);
    }

    .adjust .button {
      grid-column: 1 / -1;
      justify-self: start;
    }

    .detail__foot {
      display: flex;
      flex-wrap: wrap;
      gap: 8px;
    }

    .notice-bar,
    .error-bar {
      position: sticky;
      z-index: 5;
      bottom: calc(var(--bottom-nav-height) + 12px);
    }

    @media (max-width: 639px) {
      .progress {
        width: 100%;
      }

      .list__actions {
        width: 100%;
      }

      .main-action {
        flex: 1;
      }
    }

    @media (min-width: 900px) {
      .settings,
      .detail {
        grid-template-columns: minmax(0, 1fr) minmax(0, 1fr);
      }
    }
  `,
})
export class Loyalty {
  private readonly api = inject(LoyaltyApi);
  protected readonly catalog = inject(CatalogApi);
  protected readonly current = inject(CurrentBusiness);
  private readonly businessId = this.current.id()!;

  /** ?cliente={token}: el dueño escaneó el QR de la tarjeta de un cliente. */
  readonly cliente = input<string>();

  protected readonly program = signal<LoyaltyProgram | null>(null);
  protected readonly cards = signal<LoyaltyCard[]>([]);
  protected readonly redeemed = signal(0);
  protected readonly loading = signal(true);
  /** Se cargó bien: si falló, no se muestra un formulario vacío que pise la configuración. */
  protected readonly ready = signal(false);
  protected readonly busy = signal(false);
  protected readonly error = signal<string | null>(null);
  protected readonly notice = signal<{ text: string; card?: LoyaltyCard } | null>(null);

  protected readonly showSettings = signal(false);
  protected readonly adding = signal(false);
  protected readonly filters = FILTERS;
  protected readonly filter = signal<Filter>('all');
  protected readonly search = signal('');

  /** Cliente con el detalle abierto; su historial es null mientras carga. */
  protected readonly openId = signal<string | null>(null);
  protected readonly history = signal<LoyaltyMove[] | null>(null);
  protected change: number | null = null;
  protected reason = '';
  protected editName = '';
  protected editPhone = '';

  private readonly fb = inject(NonNullableFormBuilder);
  protected readonly form = this.fb.group({
    is_active: true,
    stamps_required: [
      8,
      [Validators.required, Validators.min(2), Validators.max(30), Validators.pattern(/^\d+$/)],
    ],
    reward: ['', [Validators.required, Validators.pattern(/\S/), Validators.maxLength(80)]],
  });
  protected readonly customerForm = this.fb.group({
    name: ['', [Validators.required, Validators.pattern(/\S/)]],
    phone: ['', [Validators.required, Validators.pattern(PHONE)]],
  });

  protected readonly counts = computed<Record<Filter, number>>(() => ({
    all: this.cards().length,
    ready: this.cards().filter((c) => this.isFull(c)).length,
    away: this.cards().filter(isAway).length,
  }));

  protected readonly visible = computed(() => {
    const query = normalize(this.search().trim());
    const digits = query.replace(/\D/g, '');
    const filter = this.filter();
    return this.cards().filter(
      (c) =>
        (filter === 'all' || (filter === 'ready' ? this.isFull(c) : isAway(c))) &&
        (!query || normalize(c.name).includes(query) || (!!digits && c.phone.includes(digits))),
    );
  });

  /** Se puede deshacer si el último movimiento en pie es un sello o un premio. */
  protected readonly canUndo = computed(() => {
    let undone = 0;
    for (const move of this.history() ?? []) {
      if (move.kind === 'reversal') undone++;
      else if (undone) undone--;
      else return move.kind !== 'adjust';
    }
    return false;
  });

  constructor() {
    void this.run(async () => {
      const [program, cards, redeemed] = await Promise.all([
        this.api.getProgram(this.businessId),
        this.api.listCards(this.businessId),
        this.api.redeemedCount(this.businessId),
      ]);
      this.program.set(program);
      if (program) this.form.patchValue(program);
      this.cards.set(cards);
      this.redeemed.set(redeemed);
      this.ready.set(true);

      const scanned = cards.find((c) => c.token === this.cliente());
      if (scanned) this.search.set(scanned.phone);
    }).then(() => this.loading.set(false));
  }

  protected previewTotal(): number {
    const { valid, value } = this.form.controls.stamps_required;
    return valid ? Number(value) : 8;
  }

  /** Poco más de un tercio, para que la vista previa muestre los dos tipos de sello. */
  protected previewStamps(): number {
    return Math.max(1, Math.round(this.previewTotal() * 0.4));
  }

  protected isFull(card: LoyaltyCard): boolean {
    const program = this.program();
    return !!program && card.stamps >= program.stamps_required;
  }

  protected percent(card: LoyaltyCard): number {
    return Math.min(100, (card.stamps / this.program()!.stamps_required) * 100);
  }

  protected stampedToday(card: LoyaltyCard): boolean {
    return (
      !!card.last_stamp_at &&
      new Date(card.last_stamp_at).toDateString() === new Date().toDateString()
    );
  }

  protected date(iso: string): string {
    return new Date(iso).toLocaleDateString(intlLocale(), { day: 'numeric', month: 'short' });
  }

  protected cardUrl(card: LoyaltyCard): string {
    return loyaltyCardUrl(card.token);
  }

  /** WhatsApp al cliente con su progreso y el enlace de su tarjeta. */
  protected messageUrl(card: LoyaltyCard): string {
    const { stamps_required: total, reward } = this.program()!;
    const left = total - card.stamps;
    const key = left <= 0 ? 'full' : isAway(card) ? 'away' : left === 1 ? 'almost' : 'progress';
    return whatsappChatUrl(
      card.phone,
      translate(`loyalty.messages.${key}`, {
        name: plain(card.name),
        business: plain(this.current.business()?.name ?? ''),
        n: card.stamps,
        total,
        reward: plain(reward),
        url: loyaltyCardUrl(card.token),
      }),
    );
  }

  protected saveProgram(): Promise<void> {
    return this.run(async () => {
      const { is_active, stamps_required, reward } = this.form.getRawValue();
      const program: LoyaltyProgram = {
        business_id: this.businessId,
        is_active,
        stamps_required: Number(stamps_required),
        reward: reward.trim(),
      };
      await this.api.saveProgram(program);
      this.program.set(program);
      this.showSettings.set(false);
      this.notice.set({ text: translate(is_active ? 'loyalty.savedOn' : 'loyalty.savedOff') });
    });
  }

  protected addCustomer(): Promise<void> {
    return this.run(async () => {
      const { name, phone } = this.customerForm.getRawValue();
      const card = await this.api.createCard(this.businessId, name.trim(), digitsOf(phone));
      this.cards.update((list) => [card, ...list]);
      this.customerForm.reset();
      this.adding.set(false);
      this.filter.set('all');
      this.search.set('');
      this.notice.set({ text: translate('loyalty.created', { name: card.name }), card });
    });
  }

  protected stamp(card: LoyaltyCard): Promise<void> {
    return this.apply(
      () => this.api.stamp(card.id),
      (c) =>
        translate(this.isFull(c) ? 'loyalty.stampedFull' : 'loyalty.stamped', {
          name: c.name,
          n: c.stamps,
          total: this.program()!.stamps_required,
        }),
    );
  }

  protected redeem(card: LoyaltyCard): Promise<void> {
    const { reward } = this.program()!;
    if (!confirm(translate('loyalty.confirmRedeem', { name: card.name, reward }))) {
      return Promise.resolve();
    }
    return this.apply(
      () => this.api.redeem(card.id),
      (c) => {
        this.redeemed.update((n) => n + 1);
        return translate('loyalty.redeemedNotice', { name: c.name });
      },
    );
  }

  protected undo(card: LoyaltyCard): Promise<void> {
    return this.apply(
      () => this.api.undo(card.id),
      (c) => {
        // Los sellos suben solo al deshacer un premio.
        if (c.stamps > card.stamps) this.redeemed.update((n) => n - 1);
        return translate('loyalty.undone', { name: c.name, n: c.stamps });
      },
    );
  }

  protected adjust(card: LoyaltyCard): Promise<void> {
    return this.apply(
      () => {
        // Medio sello no existe: el mismo mensaje que da la base para un ajuste no válido.
        if (!Number.isInteger(this.change)) throw { code: 'LY006' };
        return this.api.adjust(card.id, this.change!, this.reason.trim());
      },
      (c) => {
        this.change = null;
        this.reason = '';
        return translate('loyalty.adjusted', { name: c.name, n: c.stamps });
      },
    );
  }

  protected renewLink(card: LoyaltyCard): Promise<void> {
    if (!confirm(translate('loyalty.confirmRenew', { name: card.name }))) {
      return Promise.resolve();
    }
    return this.apply(
      () => this.api.renewLink(card.id),
      (c) => translate('loyalty.renewed', { name: c.name }),
    );
  }

  protected saveCustomer(card: LoyaltyCard): Promise<void> {
    return this.run(async () => {
      if (!PHONE.test(this.editPhone)) throw { code: '23514' };
      this.replace(
        await this.api.updateCard(card.id, this.editName.trim(), digitsOf(this.editPhone)),
      );
      this.notice.set({ text: translate('settings.saved') });
    });
  }

  protected remove(card: LoyaltyCard): Promise<void> {
    if (!confirm(translate('loyalty.confirmDelete', { name: card.name }))) {
      return Promise.resolve();
    }
    return this.run(async () => {
      await this.api.deleteCard(card.id);
      this.cards.update((list) => list.filter((c) => c.id !== card.id));
      this.openId.set(null);
      this.notice.set(null);
      // Con el cliente se borra su historial, también los premios que recibió.
      const redeemed = await this.api.redeemedCount(this.businessId).catch(() => null);
      if (redeemed !== null) this.redeemed.set(redeemed);
    });
  }

  protected toggleDetail(card: LoyaltyCard): void {
    if (this.openId() === card.id) {
      this.openId.set(null);
      return;
    }
    this.openId.set(card.id);
    this.change = null;
    this.reason = '';
    this.editName = card.name;
    this.editPhone = card.phone;
    this.history.set(null);
    // Sin run(): si hay un sello guardándose, no debe reactivar los botones.
    this.loadHistory(card.id).catch((e) => {
      this.closeDetail(card.id);
      this.error.set(errorMessage(e));
    });
  }

  /** Cambia los sellos en el servidor y muestra el saldo que devuelve. */
  private apply(
    action: () => Promise<LoyaltyCard>,
    message: (card: LoyaltyCard) => string,
  ): Promise<void> {
    return this.run(async () => {
      const card = await action();
      this.replace(card);
      this.notice.set({ text: message(card), card });
      // El cambio ya se guardó: si falla el historial no es un error, se cierra el detalle y
      // al abrirlo se vuelve a pedir.
      if (this.openId() === card.id) {
        await this.loadHistory(card.id).catch(() => this.closeDetail(card.id));
      }
    });
  }

  private async loadHistory(cardId: string): Promise<void> {
    const moves = await this.api.history(cardId);
    // Mientras cargaba se pudo abrir otro cliente.
    if (this.openId() === cardId) this.history.set(moves);
  }

  private closeDetail(cardId: string): void {
    if (this.openId() === cardId) this.openId.set(null);
  }

  private replace(card: LoyaltyCard): void {
    this.cards.update((list) => list.map((c) => (c.id === card.id ? card : c)));
  }

  /** Ejecuta una acción mostrando el estado "ocupado" y el error si falla. */
  private async run(action: () => Promise<void>): Promise<void> {
    this.busy.set(true);
    this.error.set(null);
    try {
      await action();
    } catch (e) {
      this.notice.set(null);
      const code = (e as { code?: string } | null)?.code;
      this.error.set(
        // Aquí el único dato que no se puede repetir es el teléfono.
        code === '23505'
          ? translate('loyalty.phoneTaken')
          : code === '23514'
            ? translate('loyalty.phoneHint')
            : errorMessage(e),
      );
    } finally {
      this.busy.set(false);
    }
  }
}

function digitsOf(phone: string): string {
  return phone.replace(/\D/g, '');
}

/** Sin sellos en los últimos 30 días (o registrado hace más y sin ninguno). */
function isAway(card: LoyaltyCard): boolean {
  const last = new Date(card.last_stamp_at ?? card.created_at).getTime();
  return Date.now() - last > AWAY_DAYS * 86_400_000;
}
