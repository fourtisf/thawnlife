/** What a batch instruction carries (the parts used here). */
export interface BatchLike {
  action: string;
  size: number;
  batcher: { geometry: unknown; shader: unknown };
}

/** The renderer's batch pipe (the parts used here; `_adaptor` is internal to Pixi). */
export interface BatchPipeLike {
  execute(batch: BatchLike): void;
  _adaptor?: { start(pipe: unknown, geometry: unknown, shader: unknown): void };
}

/**
 * Pixi 8.23 bug: a shape with no triangles (an empty path, a zero-size arc) whose blend mode
 * differs from its neighbours ends up in a batch of its own with size 0. The WebGL draw treats size
 * 0 as "draw the whole index buffer", so it either fails (GL "insufficient buffer size") or, when
 * the batch starts at 0, draws the whole town again with the wrong blend mode and textures: the
 * screen flickers and looks broken. An empty batch draws nothing, so it is skipped; a batch that
 * starts the geometry still binds it for the batches after it.
 */
export function guardEmptyBatches(pipes: unknown): boolean {
  const pipe = (pipes as { batch?: BatchPipeLike } | null)?.batch;
  const adaptor = pipe?._adaptor;
  if (!pipe || !adaptor || typeof pipe.execute !== 'function') return false;
  const execute = pipe.execute.bind(pipe);
  pipe.execute = (batch: BatchLike): void => {
    if (batch.size > 0) {
      execute(batch);
      return;
    }
    if (batch.action === 'startBatch') adaptor.start(pipe, batch.batcher.geometry, batch.batcher.shader);
  };
  return true;
}
