/** Служебные метаданные Yandex 360 Vault (если присутствуют в архиве). */
export interface Y360Meta {
  uid?: string;
  uidValidity?: string;
  folder?: string;
  internalDate?: string;
}

/** Запись индекса сообщения (без тела — только смещения и основные заголовки). */
export interface MsgIndexEntry {
  /** Смещение начала заголовков (сразу после строки-разделителя From_). */
  start: number;
  /** Смещение конца содержимого письма (без пустой строки-разделителя mbox). */
  end: number;
  size: number;
  /** Строка-разделитель mbox без префикса «From ». */
  envelope: string;
  subject?: string;
  from?: string;
  to?: string;
  cc?: string;
  messageId?: string;
  /** Момент Date в мс или null, если дату не удалось разобрать. */
  dateMs?: number | null;
  rawDate?: string;
  /** Эвристика по заголовкам MIME: точность ниже полного разбора. */
  hasAttachments: boolean;
  /** MIME-типы вложений, распознанные по заголовкам (для фильтра «тип вложения»). */
  attachMimes?: string[];
  /** X-Mozilla-Status: null = признак отсутствует. */
  read: boolean | null;
  flagged: boolean | null;
  y360?: Y360Meta;
}

export type WarningCode = 'ambiguous-separator' | 'nonstandard-envelope' | 'missing-from-line';

export interface ScanWarning {
  offset: number;
  code: WarningCode;
  message: string;
}

export interface IndexProgress {
  messages: number;
  bytes: number;
  totalBytes: number;
  done: boolean;
}

export interface ParsedAttachment {
  filename: string | null;
  mimeType: string;
  disposition: string | null;
  contentId?: string;
  related?: boolean;
  /** Приблизительный размер вложения в байтах. */
  size: number;
  index: number;
  /** Вложение — целое письмо message/rfc822 (можно разобрать рекурсивно). */
  isEmbeddedEmail?: boolean;
}

export interface ParsedMessage {
  subject?: string;
  from?: string;
  to?: string;
  cc?: string;
  date?: string;
  messageId?: string;
  html?: string;
  text?: string;
  headers: { key: string; value: string }[];
  attachments: ParsedAttachment[];
  parseWarnings: string[];
}
