// Central manifest for B/C scene art. Set ready=true only after the actual file
// is delivered into frontend/public; false entries keep placeholders without 404s.
const pending = src => Object.freeze({ src, ready: false })

export const sceneAssets = Object.freeze({
  background: pending('/assets/backgrounds/room.webp'),
  windowView: pending('/assets/backgrounds/snow-view.webp'),
  character: Object.freeze({
    home: pending('/assets/characters/fox-idle.png'),
    conversation: pending('/assets/characters/fox-sit.png'),
  }),
  objects: Object.freeze({
    window: pending('/assets/objects/object-window.png'),
    note: pending('/assets/objects/object-note.png'),
    personalBackpack: pending('/assets/objects/bag-user.png'),
    knowledgeBackpack: pending('/assets/objects/bag-fox.png'),
    journal: pending('/assets/objects/journal.png'),
    cushion: pending('/assets/objects/cushion.png'),
    lamp: pending('/assets/objects/lamp.png'),
    frost: pending('/assets/objects/frost.png'),
  }),
  illustrations: Object.freeze({
    noteForest: pending('/assets/illustrations/note-forest.png'),
    noteValley: pending('/assets/illustrations/note-valley.png'),
    noteLibrary: pending('/assets/illustrations/note-library.png'),
  }),
})

export const sceneAssetUrl = asset => asset?.ready ? asset.src : null
