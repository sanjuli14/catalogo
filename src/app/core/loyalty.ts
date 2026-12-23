import { Injectable, inject } from '@angular/core';

import { Supabase } from './supabase';

/** Tarjeta de fidelidad del negocio: cuántos sellos hacen falta y qué se gana. */
export interface LoyaltyProgram {
  business_id: string;
  is_active: boolean;
  stamps_required: number;
  reward: string;
}

/** La tarjeta de un cliente, como la ve el dueño. */
export interface LoyaltyCard {
  id: string;
  business_id: string;
  name: string;
  phone: string;
  token: string;
  stamps: number;
  last_stamp_at: string | null;
  created_at: string;
}

export interface LoyaltyMove {
  kind: 'stamp' | 'redeem' | 'reversal' | 'adjust';
  amount: number;
  /** Motivo de un ajuste: solo lo ve el dueño. */
  note?: string | null;
  created_at: string;
}

/** La tarjeta como la ve el cliente con su enlace privado. */
export interface PublicLoyaltyCard {
  business_id: string;
  name: string;
  stamps: number;
  stamps_required: number;
  reward: string;
  business: { slug: string; name: string; logo_path: string | null; primary_color: string };
  history: LoyaltyMove[];
}

const CARD_COLUMNS = 'id, business_id, name, phone, token, stamps, last_stamp_at, created_at';
/** Máximo de filas por consulta de Supabase. */
const PAGE = 1000;
const STORAGE_KEY = 'catalogo.tarjetas';

/** Enlace privado de la tarjeta: se le envía al cliente por WhatsApp. */
export function loyaltyCardUrl(token: string): string {
  return `${location.origin}/tarjeta/${token}`;
}

/** Acceso a la tarjeta de fidelidad. Lanza el error de Supabase si algo falla. */
@Injectable({ providedIn: 'root' })
export class LoyaltyApi {
  private readonly supabase = inject(Supabase).client;

  /** null si el negocio nunca la configuró (o, para el público, si está apagada). */
  async getProgram(businessId: string): Promise<LoyaltyProgram | null> {
    const { data, error } = await this.supabase
      .from('loyalty_programs')
      .select('business_id, is_active, stamps_required, reward')
      .eq('business_id', businessId)
      .maybeSingle<LoyaltyProgram>();
    if (error) throw error;
    return data;
  }

  async saveProgram(program: LoyaltyProgram): Promise<void> {
    const { error } = await this.supabase.from('loyalty_programs').upsert(program);
    if (error) throw error;
  }

  async listCards(businessId: string): Promise<LoyaltyCard[]> {
    const cards: LoyaltyCard[] = [];
    for (;;) {
      const { data, error } = await this.supabase
        .from('loyalty_cards')
        .select(CARD_COLUMNS)
        .eq('business_id', businessId)
        .order('created_at', { ascending: false })
        .order('id')
        .range(cards.length, cards.length + PAGE - 1);
      if (error) throw error;
      cards.push(...(data as LoyaltyCard[]));
      if (data.length < PAGE) return cards;
    }
  }

  async createCard(businessId: string, name: string, phone: string): Promise<LoyaltyCard> {
    const { data, error } = await this.supabase
      .from('loyalty_cards')
      .insert({ business_id: businessId, name, phone })
      .select(CARD_COLUMNS)
      .single<LoyaltyCard>();
    if (error) throw error;
    return data;
  }

  async updateCard(id: string, name: string, phone: string): Promise<LoyaltyCard> {
    const { data, error } = await this.supabase
      .from('loyalty_cards')
      .update({ name, phone })
      .eq('id', id)
      .select(CARD_COLUMNS)
      .single<LoyaltyCard>();
    if (error) throw error;
    return data;
  }

  /** Borra al cliente con su historial. */
  async deleteCard(id: string): Promise<void> {
    const { error } = await this.supabase.from('loyalty_cards').delete().eq('id', id);
    if (error) throw error;
  }

  async history(cardId: string): Promise<LoyaltyMove[]> {
    const { data, error } = await this.supabase
      .from('loyalty_transactions')
      .select('kind, amount, note, created_at')
      .eq('card_id', cardId)
      .order('id', { ascending: false })
      .limit(20);
    if (error) throw error;
    return data;
  }

  /** Premios entregados desde siempre, sin contar los que se deshicieron. */
  async redeemedCount(businessId: string): Promise<number> {
    const moves = () =>
      this.supabase
        .from('loyalty_transactions')
        .select('id', { count: 'exact', head: true })
        .eq('business_id', businessId);
    const [redeemed, undone] = await Promise.all([
      moves().eq('kind', 'redeem'),
      // Deshacer un premio devuelve los sellos: es el único 'reversal' que suma.
      moves().eq('kind', 'reversal').gt('amount', 0),
    ]);
    const error = redeemed.error ?? undone.error;
    if (error) throw error;
    return (redeemed.count ?? 0) - (undone.count ?? 0);
  }

  stamp(cardId: string): Promise<LoyaltyCard> {
    // "Un sello por día" es el día de quien lo suma, no el del servidor.
    const time_zone = Intl.DateTimeFormat().resolvedOptions().timeZone;
    return this.move('loyalty_stamp', { target_card: cardId, time_zone });
  }

  redeem(cardId: string): Promise<LoyaltyCard> {
    return this.move('loyalty_redeem', { target_card: cardId });
  }

  undo(cardId: string): Promise<LoyaltyCard> {
    return this.move('loyalty_undo', { target_card: cardId });
  }

  adjust(cardId: string, change: number, reason: string): Promise<LoyaltyCard> {
    return this.move('loyalty_adjust', { target_card: cardId, change, reason });
  }

  /** Anula el enlace (y el QR) de la tarjeta y le da otro. Conserva los sellos. */
  renewLink(cardId: string): Promise<LoyaltyCard> {
    return this.move('loyalty_renew_link', { target_card: cardId });
  }

  /** null si el enlace no existe o la tarjeta está apagada. */
  async getByToken(token: string): Promise<PublicLoyaltyCard | null> {
    const { data, error } = await this.supabase.rpc('loyalty_card_by_token', { card_token: token });
    // 22P02: el enlace está incompleto (no es un uuid).
    if (error?.code === '22P02') return null;
    if (error) throw error;
    return data as PublicLoyaltyCard | null;
  }

  private async move(fn: string, args: Record<string, unknown>): Promise<LoyaltyCard> {
    const { data, error } = await this.supabase.rpc(fn, args).single<LoyaltyCard>();
    if (error) throw error;
    return data;
  }
}

/** Tarjetas abiertas en este navegador, por negocio: así el catálogo muestra la del cliente. */
export function rememberCard(businessId: string, token: string): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify({ ...readCards(), [businessId]: token }));
  } catch {
    // Sin almacenamiento: la tarjeta se sigue viendo con su enlace.
  }
}

export function rememberedCard(businessId: string): string | null {
  const token = readCards()[businessId];
  return typeof token === 'string' ? token : null;
}

function readCards(): Record<string, unknown> {
  try {
    const value: unknown = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? '{}');
    return value && typeof value === 'object' ? (value as Record<string, unknown>) : {};
  } catch {
    return {};
  }
}
