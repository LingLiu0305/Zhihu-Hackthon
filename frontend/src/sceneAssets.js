// Replaceable V1 scene manifest: each layer has its own source and dimensions.
const root = '/assets/main-menu-v1'
const image = path => Object.freeze({ src: `${root}/${path}`, ready: true })

export const sceneAssets = Object.freeze({
  canvas: Object.freeze({ width: 853, height: 1844 }),
  background: image('00_background/background.png'),
  objects: Object.freeze({
    window: image('01_functions/window.png'),
    memo: image('01_functions/memo.png'),
    backpack: image('01_functions/backpack.png'),
    journal: image('01_functions/journal.png'),
  }),
  character: image('03_character/kanshan.png'),
  labels: Object.freeze({
    window: image('02_ui/window_label.png'),
    memo: image('02_ui/memo_label.png'),
    backpack: image('02_ui/backpack_label.png'),
    journal: image('02_ui/journal_label.png'),
  }),
  icons: Object.freeze({
    back: image('04_ui/back.svg'),
    history: image('04_ui/history.svg'),
  }),
})

export const sceneAssetUrl = asset => asset?.ready ? asset.src : null
