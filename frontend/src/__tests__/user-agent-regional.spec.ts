import { describe, expect, it } from 'vitest';
import { describeUserAgent } from '@/utils/user-agent';
import { regionalPreview } from '@/utils/regional';

describe('describeUserAgent', () => {
  it('reconoce navegador, sistema y tipo de dispositivo', () => {
    expect(
      describeUserAgent(
        'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36',
      ),
    ).toMatchObject({ label: 'Chrome en Windows', kind: 'desktop' });

    expect(
      describeUserAgent(
        'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1',
      ),
    ).toMatchObject({ label: 'Safari en iPhone', kind: 'mobile' });

    expect(
      describeUserAgent(
        'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36 Edg/131.0',
      ).browser,
    ).toBe('Edge');
  });

  it('no falla con user-agent vacío o desconocido', () => {
    expect(describeUserAgent(null)).toMatchObject({ label: 'Dispositivo desconocido', kind: 'unknown' });
    expect(describeUserAgent('curl/8.0').label).toBe('Dispositivo desconocido');
  });
});

describe('regionalPreview', () => {
  it('formatea según locale y moneda', () => {
    const preview = regionalPreview('en-US', 'USD', new Date('2026-12-15T12:00:00Z'));
    expect(preview.money).toBe('$1,234,567.89');
    expect(preview.date).toContain('2026');
  });

  it('devuelve guiones si la moneda no es válida', () => {
    expect(regionalPreview('es-CO', 'XX').money).toBe('—');
  });
});
