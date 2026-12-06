import manifest from './coreAssets.json' with { type: 'json' }
export const coreAssets = Object.fromEntries(manifest.map(asset => [asset.id, asset]))
export const devToolsEnabled = import.meta.env?.DEV === true && new URLSearchParams(globalThis.location?.search || '').get('devTools') === '1'
// Preserve transparent margins; normalize visible character height and foot baseline.
export function characterPlacement(asset) {
  const [x, y, width, height] = asset.bounds
  const scale = 389.25 / height
  return {
    hit: { left: 404 - width * scale / 2, top: 1392 - 389.25, width: width * scale, height: 389.25 },
    image: { position: 'absolute', left: -x * scale, top: -y * scale, width: asset.size[0] * scale, height: asset.size[1] * scale },
    scale,
  }
}
