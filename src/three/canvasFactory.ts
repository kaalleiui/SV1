import * as THREE from 'three';

export type Any2DCanvas = HTMLCanvasElement | OffscreenCanvas;
export type Any2DContext = CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D;

/**
 * Worker-safe 2D canvas factory: returns an HTMLCanvasElement on the DOM thread
 * and an OffscreenCanvas inside Dedicated Web Workers (where `document` is undefined).
 */
export function create2dCanvas(width: number, height: number): Any2DCanvas {
  if (typeof document !== 'undefined') {
    const c = document.createElement('canvas');
    c.width = width;
    c.height = height;
    return c;
  }
  if (typeof OffscreenCanvas !== 'undefined') {
    return new OffscreenCanvas(width, height);
  }
  throw new Error('2D canvas creation is unavailable in this runtime.');
}

export function get2dContext(canvas: Any2DCanvas): Any2DContext {
  const ctx = canvas.getContext('2d') as Any2DContext | null;
  if (!ctx) {
    throw new Error('Could not initialize 2D rendering context.');
  }
  return ctx;
}

export function createCanvasTexture(canvas: Any2DCanvas): THREE.CanvasTexture {
  return new THREE.CanvasTexture(canvas as HTMLCanvasElement);
}

