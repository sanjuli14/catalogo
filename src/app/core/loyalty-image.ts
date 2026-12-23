import { translate } from '@jsverse/transloco';

import { readableTextColor } from './color';
import { PublicLoyaltyCard } from './loyalty';
import { loadBitmap } from './qr';

const WIDTH = 1080;
const PADDING = 84;
const QR_SIZE = 660;
const FONT = `'Inter', system-ui, -apple-system, 'Segoe UI', Roboto, sans-serif`;

/**
 * La tarjeta como imagen, para guardarla en el teléfono y enseñarla sin abrir el catálogo.
 * No lleva los sellos: quedarían viejos en la próxima compra. El QR siempre abre los actuales.
 */
export async function loyaltyCardImage(
  card: PublicLoyaltyCard,
  qr: HTMLCanvasElement,
  logoUrl: string | null,
): Promise<Blob> {
  const brand = card.business.primary_color;
  const onBrand = readableTextColor(brand);
  const inner = WIDTH - PADDING * 2;
  // Sin la fuente cargada, el canvas usaría otra.
  const [logo] = await Promise.all([
    logoUrl ? loadBitmap(logoUrl) : null,
    document.fonts.load(`650 58px ${FONT}`).catch(() => null),
  ]);

  const canvas = document.createElement('canvas');
  const context = canvas.getContext('2d')!;
  const font = (weight: number, size: number) => (context.font = `${weight} ${size}px ${FONT}`);

  // Primero se parten los textos: de sus renglones sale el alto de la imagen.
  font(650, 58);
  const nameLines = wrap(context, card.business.name, inner - 176, 2);
  font(650, 54);
  const rewardLines = wrap(context, card.reward, inner, 3);
  font(500, 38);
  const hintLines = wrap(context, translate('loyalty.qrHint'), inner, 3);

  const headHeight = Math.max(136, nameLines.length * 68 + 56);
  const rewardTop = PADDING + headHeight + 72;
  const brandHeight = rewardTop + 52 + rewardLines.length * 66 + 48;
  const qrTop = brandHeight + 56;
  const hintTop = qrTop + QR_SIZE + 32;

  canvas.width = WIDTH;
  canvas.height = hintTop + hintLines.length * 52 + 64;
  context.fillStyle = '#ffffff';
  context.fillRect(0, 0, WIDTH, canvas.height);
  context.fillStyle = brand;
  context.fillRect(0, 0, WIDTH, brandHeight);
  context.textBaseline = 'top';

  // Logo (o la inicial) en su recuadro blanco.
  context.fillStyle = '#ffffff';
  context.beginPath();
  // roundRect no existe en Safari < 16: ahí va sin esquinas redondeadas.
  if (context.roundRect) context.roundRect(PADDING, PADDING, 136, 136, 30);
  else context.rect(PADDING, PADDING, 136, 136);
  context.fill();
  if (logo) {
    const scale = Math.min(112 / logo.width, 112 / logo.height);
    const [w, h] = [logo.width * scale, logo.height * scale];
    context.drawImage(logo, PADDING + 68 - w / 2, PADDING + 68 - h / 2, w, h);
    logo.close();
  } else {
    font(650, 62);
    context.fillStyle = '#17171c';
    context.textAlign = 'center';
    context.fillText(card.business.name.charAt(0), PADDING + 68, PADDING + 40);
    context.textAlign = 'left';
  }

  context.fillStyle = onBrand;
  const nameTop = PADDING + (headHeight - (nameLines.length * 68 + 48)) / 2;
  font(650, 58);
  nameLines.forEach((line, i) => context.fillText(line, PADDING + 176, nameTop + i * 68));
  font(400, 38);
  const [owner] = wrap(context, translate('loyalty.cardOf', { name: card.name }), inner - 176, 1);
  context.fillText(owner, PADDING + 176, nameTop + nameLines.length * 68 + 4);

  font(400, 38);
  context.fillText(
    translate('loyalty.imageReward', { total: card.stamps_required }),
    PADDING,
    rewardTop,
  );
  font(650, 54);
  rewardLines.forEach((line, i) => context.fillText(line, PADDING, rewardTop + 52 + i * 66));

  context.drawImage(qr, (WIDTH - QR_SIZE) / 2, qrTop, QR_SIZE, QR_SIZE);
  context.fillStyle = '#17171c';
  context.textAlign = 'center';
  font(500, 38);
  hintLines.forEach((line, i) => context.fillText(line, WIDTH / 2, hintTop + i * 52));

  return new Promise((resolve, reject) =>
    canvas.toBlob((blob) => (blob ? resolve(blob) : reject(new Error('canvas'))), 'image/png'),
  );
}

/** Parte el texto en renglones; si no cabe en `max`, el último termina en "…". */
function wrap(context: CanvasRenderingContext2D, text: string, width: number, max: number) {
  const fits = (value: string) => context.measureText(value).width <= width;
  const lines: string[] = [];
  let line = '';
  for (const word of text.trim().split(/\s+/)) {
    const next = line ? `${line} ${word}` : word;
    if (line && !fits(next)) {
      lines.push(line);
      line = word;
    } else {
      line = next;
    }
  }
  lines.push(line);
  const shown = lines.slice(0, max);
  if (lines.length > max) shown[max - 1] += '…';
  // También acorta una palabra sola que no quepa en el renglón.
  return shown.map((value) => {
    if (fits(value)) return value;
    let short = value.replace(/…$/, '');
    while (short && !fits(`${short}…`)) short = short.slice(0, -1);
    return `${short}…`;
  });
}
