// Original delivery remains in originals/. Only the selected lightweight copy
// is mounted; each WebP plays once with the GIF's original 97-frame timing.
const root = '/assets/kanshan-animation-v1'
export const animationAssets = Object.freeze({
  greeting: { label: '打招呼', src: `${root}/greeting.webp`, still: `${root}/greeting-first.png`, durationMs: 4020 },
  idle: { label: '晃悠跳', src: `${root}/idle.webp`, still: `${root}/idle-first.png`, durationMs: 4020 },
  tired: { label: '累到了', src: `${root}/tired.webp`, still: `${root}/tired-first.png`, durationMs: 4020 },
})
// 640² source: visible standing figure starts at x139, y112 and rests at y631.
// One uniform scale aligns that foot baseline with the existing seated layer.
export const animationPlacement = Object.freeze({ left: 164, top: 918, size: 480, footY: 631 })
