import type { useKontra } from './table-feel';

/** Große Einblendung bei Kontra und Re; für Bildschirmleser unsichtbar, dort steht es in den Meldungen. */
export function KontraBanner({ banner }: Pick<ReturnType<typeof useKontra>, 'banner'>) {
  return (
    banner && (
      <div key={banner.id} className={`banner ${banner.party} i${banner.intensity}`} aria-hidden="true">
        {banner.text}
      </div>
    )
  );
}
