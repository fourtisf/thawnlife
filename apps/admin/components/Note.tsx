/** The result of the last action (`?ok=` / `?err=`). */
export function Note({ sp }: { sp: Record<string, string | string[] | undefined> }) {
  const ok = typeof sp.ok === 'string' ? sp.ok : null;
  const err = typeof sp.err === 'string' ? sp.err : null;
  if (err) return <p className="note err">✕ {err}</p>;
  if (ok) return <p className="note ok">✓ {ok}</p>;
  return null;
}
