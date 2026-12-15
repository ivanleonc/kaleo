/**
 * Opciones regionales compartidas (empresa y cuenta de usuario) y una
 * vista previa de cómo se formatean montos y fechas.
 */
export interface Option {
  label: string;
  value: string;
}

export const CURRENCY_OPTIONS: Option[] = [
  { label: 'COP — Peso colombiano', value: 'COP' },
  { label: 'USD — Dólar estadounidense', value: 'USD' },
  { label: 'EUR — Euro', value: 'EUR' },
  { label: 'MXN — Peso mexicano', value: 'MXN' },
  { label: 'CLP — Peso chileno', value: 'CLP' },
  { label: 'PEN — Sol peruano', value: 'PEN' },
  { label: 'ARS — Peso argentino', value: 'ARS' },
  { label: 'BRL — Real brasileño', value: 'BRL' },
];

export const LOCALE_OPTIONS: Option[] = [
  { label: 'Español (Colombia) — es-CO', value: 'es-CO' },
  { label: 'Español (México) — es-MX', value: 'es-MX' },
  { label: 'Español (Chile) — es-CL', value: 'es-CL' },
  { label: 'Español (Perú) — es-PE', value: 'es-PE' },
  { label: 'Español (Argentina) — es-AR', value: 'es-AR' },
  { label: 'English (US) — en-US', value: 'en-US' },
  { label: 'Português (Brasil) — pt-BR', value: 'pt-BR' },
];

/** Ejemplo de formato: monto, número y fecha con el locale/moneda dados. */
export function regionalPreview(
  locale: string,
  currency: string,
  date: Date = new Date(),
): { money: string; number: string; date: string } {
  try {
    return {
      money: new Intl.NumberFormat(locale, { style: 'currency', currency }).format(1234567.89),
      number: new Intl.NumberFormat(locale).format(1234567.89),
      date: new Intl.DateTimeFormat(locale, { dateStyle: 'long' }).format(date),
    };
  } catch {
    return { money: '—', number: '—', date: '—' };
  }
}
