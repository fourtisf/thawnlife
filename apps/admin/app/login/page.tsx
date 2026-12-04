import { signIn } from '../../lib/session';

const WHY: Record<string, string> = {
  failed: 'Wrong name or password.',
  slow: 'Too many attempts. Wait a minute.',
  expired: 'Your session ended. Sign in again.',
};

export default function Login({ searchParams }: { searchParams: Record<string, string | undefined> }) {
  const why = searchParams.e ? WHY[searchParams.e] : null;
  return (
    <main style={{ maxWidth: 380, margin: '12vh auto', padding: 16 }}>
      <h1>THAWLINE · Live Ops</h1>
      <form action={signIn} className="panel stack">
        {why && <p className="note err">✕ {why}</p>}
        <label>
          Name
          <input name="name" autoComplete="username" required maxLength={64} />
        </label>
        <label>
          Password
          <input name="password" type="password" autoComplete="current-password" required maxLength={256} />
        </label>
        <button type="submit">Sign in</button>
      </form>
    </main>
  );
}
