import { FoxStatus } from '../state/machine.js'
import { sceneAssets, sceneAssetUrl } from '../sceneAssets.js'
export default function Scene({ fox, onOpen }) {
  const foxAway = fox === FoxStatus.EXPLORING
  const background = sceneAssetUrl(sceneAssets.background)
  return <>
    <div className="layer layer-bg">
      {background
        ? <img className="scene-asset-background" src={background} alt="" />
        : <div className="placeholder-bg" />}
    </div>
    <div className="layer layer-room">{!background && <div className="placeholder-room" />}</div>
    <div className="layer layer-object">
      <button className="hotspot hotspot--bag" type="button" onClick={() => onOpen('backpack')}>
        {sceneAssetUrl(sceneAssets.objects.personalBackpack) && <img className="scene-asset-object scene-asset-object--personal" src={sceneAssetUrl(sceneAssets.objects.personalBackpack)} alt="" />}
        {sceneAssetUrl(sceneAssets.objects.knowledgeBackpack) && <img className="scene-asset-object scene-asset-object--knowledge" src={sceneAssetUrl(sceneAssets.objects.knowledgeBackpack)} alt="" />}
        <span className="scene-hotspot-label">双背包</span>
      </button>
      <button className="hotspot hotspot--journal" type="button" onClick={() => onOpen('journal')}>
        {sceneAssetUrl(sceneAssets.objects.journal) && <img className="scene-asset-object" src={sceneAssetUrl(sceneAssets.objects.journal)} alt="" />}
        <span className="scene-hotspot-label">手账</span>
      </button>
    </div>
    <div className="layer layer-character">
      {foxAway ? <div className="fox-away">看山暂不在屋里</div> : <button className="hotspot hotspot--fox" type="button" onClick={() => onOpen('chat')}>
        {sceneAssetUrl(sceneAssets.character.home) && <img className="scene-asset-character" src={sceneAssetUrl(sceneAssets.character.home)} alt="" />}
        <span className="scene-hotspot-label">看山 · 开始交流</span>
      </button>}
    </div>
    <div className="layer layer-fx" aria-hidden="true" />
    <div className="layer layer-ui">
      <button className="hotspot hotspot--window" type="button" onClick={() => onOpen('chat')}>
        {sceneAssetUrl(sceneAssets.windowView) && <img className="scene-asset-object scene-asset-object--window-view" src={sceneAssetUrl(sceneAssets.windowView)} alt="" />}
        {sceneAssetUrl(sceneAssets.objects.window) && <img className="scene-asset-object scene-asset-object--window" src={sceneAssetUrl(sceneAssets.objects.window)} alt="" />}
        <span className="scene-hotspot-label">雪窗 · 开始交流</span>
      </button>
      <button className="hotspot hotspot--note" type="button" onClick={() => onOpen('note')}>
        {sceneAssetUrl(sceneAssets.objects.note) && <img className="scene-asset-object" src={sceneAssetUrl(sceneAssets.objects.note)} alt="" />}
        <span className="scene-hotspot-label">便签</span>
      </button>
    </div>
  </>
}
