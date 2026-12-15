/**
 * Descripción legible de un user-agent para la lista de sesiones
 * ("Chrome en Windows"). Heurística simple: no pretende ser exhaustiva.
 */
export type DeviceKind = 'desktop' | 'mobile' | 'tablet' | 'unknown';

export interface DeviceInfo {
  browser: string;
  os: string;
  kind: DeviceKind;
  /** "Chrome en Windows", "Safari en iPhone" o "Dispositivo desconocido". */
  label: string;
}

const BROWSERS: [RegExp, string][] = [
  [/Edg(e|A|iOS)?\//, 'Edge'],
  [/OPR\/|Opera/, 'Opera'],
  [/SamsungBrowser\//, 'Samsung Internet'],
  [/Firefox\/|FxiOS\//, 'Firefox'],
  [/Chrome\/|CriOS\//, 'Chrome'],
  [/Safari\//, 'Safari'],
];

const SYSTEMS: [RegExp, string][] = [
  [/iPad/, 'iPad'],
  [/iPhone|iPod/, 'iPhone'],
  [/Android/, 'Android'],
  [/Windows/, 'Windows'],
  [/Mac OS X|Macintosh/, 'macOS'],
  [/CrOS/, 'ChromeOS'],
  [/Linux/, 'Linux'],
];

export function describeUserAgent(userAgent: string | null | undefined): DeviceInfo {
  const ua = userAgent ?? '';
  const browser = BROWSERS.find(([pattern]) => pattern.test(ua))?.[1] ?? '';
  const os = SYSTEMS.find(([pattern]) => pattern.test(ua))?.[1] ?? '';

  let kind: DeviceKind = 'unknown';
  if (/iPad|Tablet/.test(ua) || (/Android/.test(ua) && !/Mobile/.test(ua))) kind = 'tablet';
  else if (/Mobi|iPhone|iPod|Android/.test(ua)) kind = 'mobile';
  else if (os) kind = 'desktop';

  let label = 'Dispositivo desconocido';
  if (browser && os) label = `${browser} en ${os}`;
  else if (browser || os) label = browser || os;

  return { browser, os, kind, label };
}
