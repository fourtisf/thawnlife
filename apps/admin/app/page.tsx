import { GAME_DATA } from '@thawline/content';

export default function Home() {
  return (
    <main style={{ maxWidth: 960, margin: '40px auto', padding: 16 }}>
      <h1>{GAME_DATA.meta.name} · Live Ops</h1>
      <div className="panel">
        <p>Dashboard scaffold. Player lookup, mail broadcast, events, offers and KPIs arrive in M7.</p>
        <p>
          Content loaded: {Object.keys(GAME_DATA.heroes).length} heroes, {GAME_DATA.quests.length} quests.
        </p>
      </div>
    </main>
  );
}
