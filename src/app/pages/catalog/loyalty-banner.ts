import {
  Component,
  ElementRef,
  OnInit,
  computed,
  inject,
  input,
  signal,
  viewChild,
} from '@angular/core';
import { RouterLink } from '@angular/router';
import { TranslocoDirective, translate } from '@jsverse/transloco';

import { CustomerProfile } from '../../core/customer';
import { Language } from '../../core/i18n';
import { LoyaltyApi, LoyaltyProgram, PublicLoyaltyCard, rememberedCard } from '../../core/loyalty';
import { Business } from '../../core/models';
import { plain, whatsappChatUrl } from '../../core/whatsapp';
import { Icon } from '../../shared/icon';
import { LoyaltyCardView } from '../../shared/loyalty-card-view';

/**
 * Franja de la tarjeta de fidelidad en el catálogo: el progreso si este navegador ya abrió
 * su tarjeta; si no, qué se gana y cómo pedirla. No aparece si el negocio no la tiene activa.
 */
@Component({
  selector: 'app-loyalty-banner',
  imports: [RouterLink, Icon, LoyaltyCardView, TranslocoDirective],
  template: `
    <ng-container *transloco="let t">
      @if (card(); as c) {
        <button type="button" class="loyalty" aria-haspopup="dialog" (click)="open()">
          <app-icon name="gift" [size]="20" />
          <span class="loyalty__text">
            <strong>{{
              c.stamps >= c.stamps_required
                ? t('loyalty.bannerFull')
                : t('loyalty.bannerProgress', { n: c.stamps, total: c.stamps_required })
            }}</strong>
            {{ c.reward }}
          </span>
          <span class="loyalty__action">{{ t('loyalty.showCard') }}</span>
        </button>

        <dialog
          #dialog
          class="sheet"
          closedby="any"
          aria-labelledby="loyalty-sheet-title"
          (click)="closeOnBackdrop($event)"
        >
          <div class="sheet__body">
            <header class="sheet__head">
              <h2 id="loyalty-sheet-title" class="sheet__title">{{ t('loyalty.title') }}</h2>
              <button
                type="button"
                class="sheet__close"
                (click)="dialog.close()"
                [attr.aria-label]="t('common.close')"
              >
                <app-icon name="close" [size]="18" />
              </button>
            </header>
            @if (opened()) {
              <app-loyalty-card-view [card]="c" [token]="token()!" />
            }
            <a class="sheet__skip" [routerLink]="['/tarjeta', token()]">{{
              t('loyalty.viewHistory')
            }}</a>
          </div>
        </dialog>
      } @else if (program(); as p) {
        <div class="loyalty">
          <app-icon name="gift" [size]="20" />
          <span class="loyalty__text">
            <strong>{{ t('loyalty.bannerTitle', { total: p.stamps_required }) }}</strong>
            {{ p.reward }}
          </span>
          @if (requestUrl(); as url) {
            <a class="loyalty__action" [href]="url" target="_blank" rel="noopener">{{
              t('loyalty.requestCard')
            }}</a>
          }
        </div>
      }
    </ng-container>
  `,
  styleUrl: './sheet.css',
  styles: `
    .loyalty {
      font: inherit;
      display: flex;
      width: 100%;
      border: none;
      text-align: left;
      gap: 12px;
      align-items: center;
      padding: 12px 14px;
      border-radius: var(--radius-sm);
      background: var(--brand-soft);
      color: var(--ink);
      font-size: 14px;
      line-height: 1.4;
      text-decoration: none;
    }

    .loyalty__text {
      flex: 1;
      min-width: 0;
      overflow-wrap: anywhere;
    }

    .loyalty__text strong {
      display: block;
      font-weight: 600;
    }

    .loyalty__action {
      display: inline-flex;
      flex: none;
      align-items: center;
      min-height: 32px;
      color: var(--ink);
      font-weight: 600;
      text-decoration: underline;
      text-underline-offset: 3px;
    }

    :is(a, .loyalty):focus-visible {
      outline: 2px solid var(--ink);
      outline-offset: 2px;
    }
  `,
})
export class LoyaltyBanner implements OnInit {
  private readonly api = inject(LoyaltyApi);
  private readonly customer = inject(CustomerProfile);
  private readonly language = inject(Language);

  readonly business = input.required<Business>();

  protected readonly program = signal<LoyaltyProgram | null>(null);
  protected readonly card = signal<PublicLoyaltyCard | null>(null);
  protected readonly token = signal<string | null>(null);

  /** El QR se genera la primera vez que se abre, no al cargar el catálogo. */
  protected readonly opened = signal(false);
  private readonly dialog = viewChild<ElementRef<HTMLDialogElement>>('dialog');

  protected readonly requestUrl = computed(() => {
    this.language.current();
    const { whatsapp, name } = this.business();
    if (!whatsapp) return null;
    const customer = this.customer.data()?.name;
    return whatsappChatUrl(
      whatsapp,
      customer
        ? translate('loyalty.messages.requestAs', {
            business: plain(name),
            name: plain(customer),
          })
        : translate('loyalty.messages.request', { business: plain(name) }),
    );
  });

  ngOnInit(): void {
    void this.load();
  }

  protected async open(): Promise<void> {
    this.opened.set(true);
    this.dialog()?.nativeElement.showModal();
    // El negocio pudo sumar un sello con el catálogo abierto. Si falla, queda lo que había.
    const fresh = await this.api.getByToken(this.token()!).catch(() => null);
    if (fresh) this.card.set(fresh);
  }

  /** Tocar fuera cierra la hoja en los navegadores sin `closedby` (Safari). */
  protected closeOnBackdrop(event: MouseEvent): void {
    if ('closedBy' in HTMLDialogElement.prototype) return;
    const dialog = this.dialog()!.nativeElement;
    if (event.target !== dialog) return;
    const box = dialog.getBoundingClientRect();
    const inside =
      event.clientX >= box.left &&
      event.clientX <= box.right &&
      event.clientY >= box.top &&
      event.clientY <= box.bottom;
    if (!inside) dialog.close();
  }

  /** Si falla no se muestra: la tarjeta es un extra y el catálogo tiene que abrir igual. */
  private async load(): Promise<void> {
    try {
      const { id } = this.business();
      const program = await this.api.getProgram(id);
      if (!program?.is_active) return;
      const token = rememberedCard(id);
      const card = token ? await this.api.getByToken(token) : null;
      this.token.set(token);
      this.card.set(card);
      this.program.set(program);
    } catch (e) {
      console.warn('No se pudo cargar la tarjeta de fidelidad', e);
    }
  }
}
