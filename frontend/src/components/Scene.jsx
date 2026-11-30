// src/components/Scene.jsx —— 6 层图层叠放 + 点击热点
// 美术未到时用占位背景和虚线热点；B/C 的素材放进 public/assets 后替换 img src 即可。
import { FoxStatus } from '../state/machine.js'

export default function Scene({ fox, onOpen }) {
  const foxAway = fox === FoxStatus.EXPLORING // 出门时角色消失，不跳地图

  return (
    <>
      {/* 1 背景层 + 2 雪屋层（临时可合成一张）*/}
      <div className="layer layer-bg">
        {/* 替换为：<img src="/assets/backgrounds/room.webp" /> */}
        <div className="placeholder-bg" />
      </div>
      <div className="layer layer-room">
        <div className="placeholder-room" />
      </div>

      {/* 3 物件层：背包 / 手账 / 坐垫（独立点击区）*/}
      <div className="layer layer-object">
        <div className="hotspot hotspot--bag" onClick={() => onOpen('backpack')}>
          背包
        </div>
        <div className="hotspot hotspot--journal" onClick={() => onOpen('journal')}>
          手账
        </div>
        <div className="hotspot hotspot--cushion" title="陪坐">
          坐垫
        </div>
      </div>

      {/* 4 角色层：看山（出门时隐藏）*/}
      <div className="layer layer-character">
        {foxAway ? (
          <div className="fox-away">看山出门啦，看看便签 →</div>
        ) : (
          <div className="hotspot hotspot--fox" onClick={() => onOpen('chat')}>
            看山
          </div>
        )}
      </div>

      {/* 5 特效层：窗霜 / 雪花 / 灯光（独立，可擦除）*/}
      <div className="layer layer-fx">{/* frost.png / snow */}</div>

      {/* 6 UI 层热点：雪窗（整理问题）/ 便签 */}
      <div className="layer layer-ui" style={{ pointerEvents: 'none' }}>
        <div
          className="hotspot hotspot--window"
          style={{ pointerEvents: 'auto' }}
          onClick={() => onOpen('chat')}
        >
          雪窗
        </div>
        <div
          className="hotspot hotspot--note"
          style={{ pointerEvents: 'auto' }}
          onClick={() => onOpen('note')}
        >
          便签
        </div>
      </div>
    </>
  )
}
