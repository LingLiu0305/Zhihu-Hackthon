import { FoxStatus } from '../state/machine.js'
import { sceneAssets, sceneAssetUrl } from '../sceneAssets.js'

const percent = (value, total) => `${value / total * 100}%`
const canvasSize = sceneAssets.canvas
const artPosition = (x, y, width, height) => ({
  left: percent(x, canvasSize.width),
  top: percent(y, canvasSize.height),
  width: percent(width, canvasSize.width),
  height: percent(height, canvasSize.height),
})
const entryPartPosition = (part, bounds) => ({
  left: percent(part.x - bounds.x, bounds.width),
  top: percent(part.y - bounds.y, bounds.height),
  width: percent(part.width, bounds.width),
  height: percent(part.height, bounds.height),
})

function ArtEntry({ label, object, bounds, artwork, labelBox, onClick, className = '', ariaLabel }) {
  return <button
    className={`home-art-entry ${className}`}
    type="button"
    style={artPosition(bounds.x, bounds.y, bounds.width, bounds.height)}
    onClick={onClick}
    aria-label={ariaLabel}
  >
    <img
      className="home-art-object"
      src={sceneAssetUrl(object)}
      alt=""
      draggable="false"
      style={entryPartPosition(artwork, bounds)}
    />
    <img
      className="home-art-label"
      src={sceneAssetUrl(label)}
      alt=""
      draggable="false"
      style={entryPartPosition(labelBox, bounds)}
    />
  </button>
}

export default function Scene({ fox, onOpen }) {
  const foxAway = fox === FoxStatus.EXPLORING
  return <>
    <div className="home-scene-scroll" aria-label="雪屋场景，可上下滚动">
      <div className="home-artboard">
        <img className="home-art-background" src={sceneAssetUrl(sceneAssets.background)} alt="" draggable="false" />

        <ArtEntry
          className="home-entry-window"
          object={sceneAssets.objects.window}
          label={sceneAssets.labels.window}
          bounds={{ x: 28, y: 610, width: 347, height: 352 }}
          artwork={{ x: 28, y: 610, width: 347, height: 341 }}
          labelBox={{ x: 119, y: 903, width: 150, height: 59 }}
          onClick={() => onOpen('window')}
          ariaLabel="雪窗：雪窗功能正在准备中"
        />

        <ArtEntry
          className="home-entry-memo"
          object={sceneAssets.objects.memo}
          label={sceneAssets.labels.memo}
          bounds={{ x: 522, y: 647, width: 268, height: 278 }}
          artwork={{ x: 522, y: 647, width: 268, height: 253 }}
          labelBox={{ x: 578, y: 866, width: 155, height: 59 }}
          onClick={() => onOpen('note')}
          ariaLabel="便签：打开现有搜索留言"
        />

        <ArtEntry
          className="home-entry-backpack"
          object={sceneAssets.objects.backpack}
          label={sceneAssets.labels.backpack}
          bounds={{ x: 23, y: 1134, width: 221, height: 274 }}
          artwork={{ x: 23, y: 1134, width: 221, height: 252 }}
          labelBox={{ x: 78, y: 1349, width: 143, height: 59 }}
          onClick={() => onOpen('backpack')}
          ariaLabel="双背包：打开现有个人记录与看山知识卡"
        />

        <ArtEntry
          className="home-entry-journal"
          object={sceneAssets.objects.journal}
          label={sceneAssets.labels.journal}
          bounds={{ x: 588, y: 1184, width: 262, height: 286 }}
          artwork={{ x: 588, y: 1184, width: 262, height: 286 }}
          labelBox={{ x: 644, y: 1345, width: 150, height: 59 }}
          onClick={() => onOpen('journal')}
          ariaLabel="手账：打开现有记录"
        />

        {foxAway
          ? <div className="home-fox-away" style={artPosition(277, 1010, 264, 382)}>看山暂时外出</div>
          : <button
              className="home-fox-entry"
              type="button"
              style={artPosition(277, 1010, 264, 382)}
              onClick={() => onOpen('chat')}
              aria-label="看山：开始服务端文字交流"
            >
              <img src={sceneAssetUrl(sceneAssets.character)} alt="" draggable="false" />
            </button>}
      </div>
    </div>

    <header className="home-top-navigation" aria-label="雪屋首页导航">
      <h1>雪屋首页</h1>
      <div className="home-nav-slots">
        <button type="button" disabled aria-label="历史入口尚未迁移" title="历史入口尚未迁移"><img src={sceneAssetUrl(sceneAssets.icons.history)} alt="" /></button>
        <button type="button" disabled aria-label="更多入口尚未迁移" title="更多入口尚未迁移">···</button>
      </div>
    </header>
  </>
}
