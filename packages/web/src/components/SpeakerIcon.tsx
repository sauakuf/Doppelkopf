/** Lautsprecher wie im Ton-Knopf der Kopfzeile; `muted` zeigt ihn durchgestrichen. */
export function SpeakerIcon({ muted = false, className = 'mute-icon' }: { muted?: boolean; className?: string }) {
  return (
    <svg className={className} viewBox="0 0 24 24" aria-hidden="true">
      <path d="M4 9h4l5-4v14l-5-4H4z" />
      {muted ? <path d="M16 9.5l5 5M21 9.5l-5 5" /> : <path d="M16.5 9a4 4 0 0 1 0 6M19 6.5a8 8 0 0 1 0 11" />}
    </svg>
  );
}
