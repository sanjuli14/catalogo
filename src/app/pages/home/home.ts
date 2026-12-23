import { Component, inject } from '@angular/core';
import { RouterLink } from '@angular/router';
import { TranslocoDirective } from '@jsverse/transloco';

import { Auth, homeFor } from '../../core/auth';
import { Icon, IconName } from '../../shared/icon';
import { LangSwitch } from '../../shared/lang-switch';

/** key: home.features.{key}.title / .text en los archivos de traducción. */
const FEATURES: { icon: IconName; key: string }[] = [
  { icon: 'whatsapp', key: 'whatsapp' },
  { icon: 'sparkles', key: 'brand' },
  { icon: 'download', key: 'share' },
];

/** Productos de la muestra (dibujos en public/icono/muestra). */
const PREVIEW = [
  { name: 'cappuccino', price: '$2.75', image: 'capuchino' },
  { name: 'cake', price: '$18.00', image: 'cake' },
  { name: 'croissant', price: '$1.50', image: 'croissant' },
  { name: 'lemonade', price: '$2.00', image: 'limonada' },
];

@Component({
  selector: 'app-home',
  imports: [RouterLink, Icon, TranslocoDirective, LangSwitch],
  template: `
    <div class="landing" *transloco="let t">
      <header class="nav">
        <div class="wrap nav__inner">
          <a class="nav__brand" routerLink="/">
            <img src="icono/icono.png" alt="" width="30" height="30" />
            {{ t('common.appName') }}
          </a>
          <div class="nav__actions">
            <app-lang-switch />
            @if (auth.profile(); as profile) {
              <a class="button button--sm" [routerLink]="homeFor(profile.role)">{{
                t('common.goToPanel')
              }}</a>
            } @else {
              <a class="button button--ghost button--sm" routerLink="/login">{{
                t('common.signIn')
              }}</a>
            }
          </div>
        </div>
      </header>

      <main>
        <section class="wrap hero">
          <div>
            <h1>{{ t('home.headline') }} {{ t('home.headlineAccent') }}</h1>
            <p class="hero__lead">{{ t('home.lead') }}</p>
            <div class="hero__cta">
              @if (auth.profile(); as profile) {
                <a class="button button--lg" [routerLink]="homeFor(profile.role)">{{
                  t('common.goToPanel')
                }}</a>
              } @else {
                <a class="button button--lg" routerLink="/registro">{{ t('home.create') }}</a>
                <a class="button button--ghost button--lg" routerLink="/login">{{
                  t('home.haveAccount')
                }}</a>
              }
            </div>
            <p class="hero__note">{{ t('home.kicker') }}</p>
          </div>

          <!-- Muestra de un catálogo, con la misma forma que el de verdad. -->
          <div class="sample" role="img" [attr.aria-label]="t('home.previewLabel')">
            <div class="sample__bar">
              <span class="sample__logo">C</span>
              <span class="sample__name">{{ t('home.preview.business') }}</span>
              <app-icon name="share" [size]="16" />
            </div>
            <div class="sample__body">
              <span class="sample__order">
                <app-icon name="whatsapp" [size]="16" /> {{ t('home.preview.order') }}
              </span>
              <div class="sample__chips">
                <span class="is-active">{{ t('home.preview.all') }}</span
                ><span>{{ t('home.preview.drinks') }}</span
                ><span>{{ t('home.preview.desserts') }}</span>
              </div>
              <div class="sample__grid">
                @for (product of preview; track product.name) {
                  <div class="sample__product">
                    <img
                      [src]="'icono/muestra/' + product.image + '.svg'"
                      alt=""
                      width="200"
                      height="200"
                    />
                    <span class="sample__title">{{ t('home.preview.' + product.name) }}</span>
                    <span class="sample__foot">
                      <strong>{{ product.price }}</strong>
                      <span class="sample__add"><app-icon name="plus" [size]="14" /></span>
                    </span>
                  </div>
                }
              </div>
            </div>
          </div>
        </section>

        <section class="features">
          <div class="wrap features__grid">
            @for (feature of features; track feature.key) {
              <div class="feature">
                <app-icon [name]="feature.icon" [size]="22" />
                <h2>{{ t('home.features.' + feature.key + '.title') }}</h2>
                <p>{{ t('home.features.' + feature.key + '.text') }}</p>
              </div>
            }
          </div>
        </section>

        <section class="wrap closing">
          <h2>{{ t('home.closing') }} {{ t('home.closingAccent') }}</h2>
          @if (auth.profile(); as profile) {
            <a class="button button--lg" [routerLink]="homeFor(profile.role)">{{
              t('common.goToPanel')
            }}</a>
          } @else {
            <a class="button button--lg" routerLink="/registro">{{ t('home.create') }}</a>
          }
        </section>
      </main>
    </div>
  `,
  styles: `
    .landing {
      min-height: 100dvh;
      background: var(--color-surface);
    }

    .wrap {
      width: 100%;
      max-width: 1160px;
      margin: 0 auto;
      padding-inline: 20px;
    }

    .nav {
      border-bottom: 1px solid var(--color-border);
    }

    .nav__inner {
      display: flex;
      gap: 12px;
      align-items: center;
      justify-content: space-between;
      min-height: 64px;
    }

    .nav__actions {
      display: flex;
      gap: 8px;
      align-items: center;
    }

    /* Celulares angostos: sin borde ni aire de más, para que entren los dos botones. */
    @media (max-width: 379px) {
      .nav__inner {
        gap: 4px;
        padding-inline: 12px;
      }

      .nav__actions {
        gap: 4px;
      }

      .nav__actions .button {
        padding: 0 10px;
      }

      .nav__brand img {
        display: none;
      }
    }

    .nav__brand {
      display: flex;
      gap: 10px;
      align-items: center;
      color: var(--color-text);
      font-weight: 650;
      letter-spacing: -0.01em;
      text-decoration: none;
    }

    .nav__brand img {
      border-radius: 8px;
    }

    .hero {
      display: grid;
      gap: 48px;
      align-items: center;
      padding-block: 48px 56px;
    }

    .hero > * {
      min-width: 0;
    }

    h1 {
      max-width: 14ch;
      margin: 0;
      font-size: clamp(36px, 5.2vw, 60px);
      line-height: 1.08;
      letter-spacing: -0.03em;
      text-wrap: balance;
    }

    .hero__lead {
      max-width: 46ch;
      margin: 20px 0 0;
      color: var(--color-muted);
      font-size: 18px;
      line-height: 1.55;
    }

    .hero__cta {
      display: flex;
      flex-wrap: wrap;
      gap: 10px;
      margin-top: 28px;
    }

    .hero__note {
      margin: 14px 0 0;
      color: var(--color-muted);
      font-size: 14px;
    }

    .button--lg {
      min-height: 48px;
      padding: 0 20px;
      font-size: 15px;
    }

    /* ---------- Muestra de catálogo (con los colores de un negocio de ejemplo) ---------- */
    .sample {
      justify-self: center;
      width: 100%;
      max-width: 460px;
      overflow: hidden;
      border: 1px solid var(--color-border);
      border-radius: 16px;
      background: #ffffff;
      box-shadow: var(--shadow-lg);
    }

    .sample__bar {
      display: flex;
      gap: 10px;
      align-items: center;
      padding: 12px 16px;
      border-bottom: 1px solid var(--color-border);
    }

    .sample__logo {
      display: grid;
      place-items: center;
      width: 32px;
      height: 32px;
      border-radius: 8px;
      background: #a3400d;
      color: #ffffff;
      font-weight: 600;
    }

    .sample__name {
      flex: 1;
      font-size: 15px;
      font-weight: 650;
    }

    .sample__body {
      display: grid;
      gap: 14px;
      padding: 16px;
    }

    .sample__order {
      display: flex;
      gap: 8px;
      align-items: center;
      justify-content: center;
      min-height: 40px;
      border-radius: 8px;
      background: #a3400d;
      color: #ffffff;
      font-size: 14px;
      font-weight: 600;
    }

    .sample__chips {
      display: flex;
      gap: 6px;
    }

    .sample__chips span {
      padding: 4px 12px;
      border: 1px solid var(--color-border);
      border-radius: 16px;
      font-size: 13px;
      font-weight: 550;
    }

    .sample__chips .is-active {
      border-color: var(--color-text);
      background: var(--color-text);
      color: #ffffff;
    }

    .sample__grid {
      display: grid;
      grid-template-columns: repeat(2, minmax(0, 1fr));
      gap: 16px;
    }

    .sample__product {
      display: grid;
      font-size: 14px;
    }

    .sample__product img {
      display: block;
      width: 100%;
      height: auto;
      aspect-ratio: 1.25;
      object-fit: cover;
      margin-bottom: 8px;
      border-radius: 10px;
    }

    .sample__foot {
      display: flex;
      align-items: center;
      justify-content: space-between;
      font-variant-numeric: tabular-nums;
    }

    .sample__add {
      display: grid;
      place-items: center;
      width: 28px;
      height: 28px;
      border-radius: 7px;
      background: var(--color-text);
      color: #ffffff;
    }

    /* ---------- Beneficios y cierre ---------- */
    .features {
      border-block: 1px solid var(--color-border);
      background: var(--color-bg);
    }

    .features__grid {
      display: grid;
      gap: 32px 48px;
      padding-block: 48px;
    }

    .feature app-icon {
      color: var(--color-primary);
    }

    .feature h2 {
      margin: 12px 0 0;
      font-size: 18px;
    }

    .feature p {
      max-width: 38ch;
      margin: 4px 0 0;
      color: var(--color-muted);
      font-size: 15px;
    }

    .closing {
      display: flex;
      flex-wrap: wrap;
      gap: 20px;
      align-items: center;
      justify-content: space-between;
      padding-block: 56px;
    }

    .closing h2 {
      margin: 0;
      font-size: clamp(26px, 3.4vw, 36px);
      letter-spacing: -0.025em;
    }

    @media (min-width: 720px) {
      .wrap {
        padding-inline: 32px;
      }

      .features__grid {
        grid-template-columns: repeat(3, minmax(0, 1fr));
      }
    }

    @media (min-width: 960px) {
      .hero {
        grid-template-columns: minmax(0, 6fr) minmax(0, 5fr);
        gap: 64px;
        padding-block: 64px 72px;
      }

      .sample {
        justify-self: end;
      }
    }
  `,
})
export class Home {
  protected readonly auth = inject(Auth);
  protected readonly homeFor = homeFor;
  protected readonly features = FEATURES;
  protected readonly preview = PREVIEW;
}
