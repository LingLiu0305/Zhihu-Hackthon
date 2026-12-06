// Original delivery remains in originals/. Only the selected lightweight copy
// is mounted; each WebP plays once with the GIF's original 97-frame timing.
const root = '/assets/kanshan-animation-v1'
export const animationAssets = Object.freeze({
  greeting: { label: '打招呼', src: `${root}/greeting.webp`, still: `${root}/greeting-first.png`, durationMs: 4020 },
  idle: { label: '晃悠跳', src: `${root}/idle.webp`, still: `${root}/idle-first.png`, durationMs: 4020 },
  tired: { label: '累到了', src: `${root}/tired.webp`, still: `${root}/tired-first.png`, durationMs: 4020 },
})
// The 640² animation aligns its visible feet with the enlarged home fox.
export const animationPlacement = Object.freeze({ left: 152, top: 999, size: 538, footY: 631 })
