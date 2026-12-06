import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import AnimationPreview from './AnimationPreview.jsx'
import { animationAssets } from '../animationAssets.js'

const assetRoot = '/assets/main-menu-v1/'
const canvas = { width: 853, height: 1844 }

const objects = [
  { id: 'window', label: '雪窗', bounds: [28, 610, 347, 352], art: [28, 610, 347, 341], badge: [119, 903, 150, 59] },
  { id: 'memo', label: '便签', bounds: [522, 647, 268, 278], art: [522, 647, 268, 253], badge: [578, 866, 155, 59] },
  { id: 'backpack', label: '双背包', bounds: [23, 1134, 221, 274], art: [23, 1134, 221, 252], badge: [78, 1349, 143, 59] },
  { id: 'journal', label: '我的手帐', bounds: [588, 1184, 262, 286], art: [588, 1184, 262, 286], badge: [644, 1345, 150, 59] },
]

function rect([left, top, width, height]) {
  return { left, top, width, height }
}

function localRect([left, top, width, height], [parentLeft, parentTop]) {
  return { left: left - parentLeft, top: top - parentTop, width, height }
}

const foxBounds = [277, 1010, 264, 382]

export default function SnowhouseScene({ away, unread, noteStatus, onOpen, onCare }) {
  const [previewEnabled, setPreviewEnabled] = useState(false)
  const [playing, setPlaying] = useState(null)
  const play = id => setPlaying({ id, token: performance.now() })
  useEffect(() => { if (away) setPlaying(null) }, [away])
  const scene = useRef(null)
  const artboard = useRef(null)

  useLayoutEffect(() => {
    const container = scene.current
    const board = artboard.current
    if (!container || !board) return
    const resize = () => {
      const { width, height } = container.getBoundingClientRect()
      const scale = Math.min(width / canvas.width, height / canvas.height)
      board.style.left = Math.max(0, (width - canvas.width * scale) / 2) + 'px'
      board.style.top = Math.max(0, (height - canvas.height * scale) / 2) + 'px'
      board.style.transform = 'scale(' + scale + ')'
    }
    const observer = new ResizeObserver(resize)
    observer.observe(container)
    resize()
    return () => observer.disconnect()
  }, [])

  return <div className="wf-scene" ref={scene}>
    <div className="wf-scene-artboard" ref={artboard} style={{ width: canvas.width, height: canvas.height }}>
      <img className="wf-scene-background" src={assetRoot + '00_background/background.png'} alt="" draggable="false"/>
      {objects.map(({ id, label, bounds, art, badge }) => {
        const open = onOpen[id]
        const Element = open ? 'button' : 'div'
        return <Element key={id} className="wf-scene-entry" style={rect(bounds)}
          {...(open ? { 'aria-label': id === 'backpack' && unread ? label + '，' + unread + '条未读' : label, onClick: open } : {})}>
          <img src={assetRoot + '01_functions/' + id + '.png'} alt={open ? '' : label} draggable="false" style={localRect(art, bounds)}/>
          <img src={assetRoot + '02_ui/' + id + '_label.png'} alt="" draggable="false" style={localRect(badge, bounds)}/>
          {id === 'backpack' && unread > 0 && <span className="wf-scene-unread" aria-hidden="true">{unread}</span>}
        </Element>
      })}
      {!away && <button className="wf-scene-fox"
        style={rect(foxBounds)} type="button" onClick={onOpen.chat} aria-label="和看山聊天">
        <img style={{ visibility: previewEnabled && playing ? 'hidden' : undefined }} src={assetRoot + '03_character/kanshan.png'} alt="" draggable="false"/>
      </button>}
      {!away && previewEnabled && playing && <AnimationPreview key={playing.token} command={playing}
        onDone={token => setPlaying(previous => previous?.token === token ? null : previous)}/>}
    </div>
    <div className="wf-scene-note" role="status"><strong>{noteStatus.title}</strong><p>{noteStatus.text}</p></div>
    <details className="wf-animation-controls">
      <summary>动画预览</summary>
      <label><input type="checkbox" checked={previewEnabled} onChange={event => { setPreviewEnabled(event.target.checked); setPlaying(null) }}/>
        启用站姿素材预览</label>
      <small>临时比例与脚底锚点预览；默认仍用坐姿。减少动态时只显示首帧。</small>
      {Object.entries(animationAssets).map(([id, asset]) => <button key={id} disabled={!previewEnabled || away} onClick={() => play(id)}>{asset.label} · 播放一次</button>)}
      <button disabled={!playing} onClick={() => setPlaying(null)}>停止并恢复坐姿</button>
      <small role="status">{playing ? animationAssets[playing.id].label + '：加载后播放一次' : '静态坐姿'}{away ? ' · 角色外出，暂不可播放' : ''}</small>
    </details>
    {onCare && <div className="wf-scene-care"><p>最近还顺利吗？如果累了，我们可以一起调整。</p>
      <button onClick={onCare}>聊聊这次实践</button></div>}
  </div>
}
