/** Enlace para escribirle al negocio por WhatsApp con un mensaje ya escrito. */
export function whatsappChatUrl(phone: string, message: string): string {
  return `https://wa.me/${phone.replace(/\D/g, '')}?text=${encodeURIComponent(message)}`;
}

/** Enlace para compartir un texto por WhatsApp eligiendo el contacto. */
export function whatsappShareUrl(message: string): string {
  return `https://wa.me/?text=${encodeURIComponent(message)}`;
}

/**
 * WhatsApp no deja escapar * _ ~ `: en textos escritos por personas (nombres, direcciones)
 * se cambian por caracteres parecidos para que no abran negritas o cursivas sin querer.
 */
export function plain(text: string): string {
  return text.replace(/[*_~`]/g, (c) => ({ '*': '∗', _: '‗', '~': '∼', '`': 'ˋ' })[c]!);
}
