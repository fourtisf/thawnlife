import { describe, expect, it } from 'vitest';
import { guardEmptyBatches, type BatchLike } from '../src/render/pixi-fixes';

const batcher = { geometry: 'geo', shader: 'shader' };
const batch = (action: string, size: number): BatchLike => ({ action, size, batcher });

function pipes() {
  const log: string[] = [];
  const batch = {
    execute(b: BatchLike) {
      log.push(`${b.action}:${b.size}`);
    },
    _adaptor: {
      start(pipe: unknown, geometry: unknown, shader: unknown) {
        log.push(`bind:${pipe === batch}:${String(geometry)}:${String(shader)}`);
      },
    },
  };
  return { pipes: { batch }, log };
}

describe('guardEmptyBatches', () => {
  it('skips empty batches and keeps the others', () => {
    const { pipes: p, log } = pipes();
    expect(guardEmptyBatches(p)).toBe(true);
    p.batch.execute(batch('startBatch', 6));
    p.batch.execute(batch('renderBatch', 0));
    p.batch.execute(batch('renderBatch', 6));
    expect(log).toEqual(['startBatch:6', 'renderBatch:6']);
  });

  it('still binds the geometry when the empty batch is the one that starts it', () => {
    const { pipes: p, log } = pipes();
    guardEmptyBatches(p);
    p.batch.execute(batch('startBatch', 0));
    p.batch.execute(batch('renderBatch', 12));
    expect(log).toEqual(['bind:true:geo:shader', 'renderBatch:12']);
  });

  it('leaves a renderer without a batch pipe alone', () => {
    expect(guardEmptyBatches({})).toBe(false);
    expect(guardEmptyBatches(null)).toBe(false);
    expect(guardEmptyBatches({ batch: { execute() {} } })).toBe(false);
  });
});
