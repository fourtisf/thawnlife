import { Application, Text } from 'pixi.js';
import { GAME_DATA } from '@thawline/content';

async function boot(): Promise<void> {
  const app = new Application();
  await app.init({ background: '#06101b', resizeTo: window, antialias: true });
  document.getElementById('app')!.appendChild(app.canvas);
  const title = new Text({
    text: GAME_DATA.meta.name,
    style: { fill: '#e8f3ff', fontSize: 48, fontFamily: 'Georgia', letterSpacing: 6 },
  });
  title.anchor.set(0.5);
  const place = () => title.position.set(app.screen.width / 2, app.screen.height / 2);
  place();
  app.renderer.on('resize', place);
  app.stage.addChild(title);
  (window as unknown as { __THAW_READY__: boolean }).__THAW_READY__ = true;
}

void boot();
