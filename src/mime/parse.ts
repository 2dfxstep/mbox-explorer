import PostalMime from 'postal-mime';
import type { Email } from 'postal-mime';
import type { ParsedMessage } from '../types';
import { toParsedMessage } from './convert';
import { fallbackParse } from './fallback';

/** Разбор одного письма (байты без строк-разделителей mbox). */
export async function parseMessage(bytes: Uint8Array): Promise<Email> {
  return await PostalMime.parse(bytes);
}

/**
 * Безопасный разбор: при ошибке postal-mime включает резервный разбор,
 * чтобы письмо всё равно было видно (с предупреждением).
 */
export async function parseMessageSafe(bytes: Uint8Array): Promise<{ message: ParsedMessage; email: Email | null; fallback: boolean }> {
  try {
    const email = await PostalMime.parse(bytes);
    return { message: toParsedMessage(email), email, fallback: false };
  } catch (e) {
    const message = fallbackParse(bytes);
    message.parseWarnings = [
      ...message.parseWarnings,
      'Почтовая библиотека не смогла разобрать письмо' + (e instanceof Error ? `: ${e.message}` : '') + '.',
    ];
    return { message, email: null, fallback: true };
  }
}
