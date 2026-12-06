import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import AnimationPreview from './AnimationPreview.jsx'
import { animationAssets, animationPlacement } from '../animationAssets.js'
import { highfiAssets } from '../highfiAssets.js'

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

const foxBounds = [200, 1072, 414, 460]

export default function SnowhouseScene({ away, unread, noteStatus, onOpen, onCare }) {
  const [playing, setPlaying] = useState(null)
  const nextAnimation = useRef(0)
  const animationOrder = ['greeting', 'idle', 'tired']
  const playNext = () => {
    const id = animationOrder[nextAnimation.current % animationOrder.length]
    nextAnimation.current += 1
    setPlaying({ id, token: performance.now() })
  }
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
      <img className="wf-scene-background" src={highfiAssets.homeScene} alt="" draggable="false"/>
      {objects.map(({ id, label, bounds, art, badge }) => {
        const open = onOpen[id]
        const Element = open ? 'button' : 'div'
        return <Element key={id} className={`wf-scene-entry${id === 'backpack' ? ' wf-scene-entry-backpack' : ''}`} style={rect(bounds)}
          {...(open ? { 'aria-label': id === 'backpack' && unread ? label + '，' + unread + '条未读' : label, onClick: open } : {})}>
          <img src={id === 'backpack' ? highfiAssets.homeBackpack : highfiAssets[id]} alt={open ? '' : label} draggable="false" style={localRect(art, bounds)}/>
          <img src={assetRoot + '02_ui/' + id + '_label.png'} alt="" draggable="false" style={localRect(badge, bounds)}/>
          {id === 'backpack' && unread > 0 && <span className="wf-scene-unread" aria-hidden="true">{unread}</span>}
        </Element>
      })}
      {!away && <button className="wf-scene-fox"
        style={rect(foxBounds)} type="button" onClick={playNext} aria-label="看山，点击依次播放打招呼、晃悠跳、累到了"/>}
      {!away && !playing && <div className="wf-animation-layer"
        style={{ left: animationPlacement.left, top: animationPlacement.top, width: animationPlacement.size, height: animationPlacement.size }}>
        <img src={animationAssets.idle.still} alt="" draggable="false"/>
      </div>}
      {!away && playing && <AnimationPreview key={playing.token} command={playing}
        onDone={token => setPlaying(previous => previous?.token === token ? null : previous)}/>}
    </div>
    <div className="wf-scene-note" role="status"><strong>{noteStatus.title}</strong><p>{noteStatus.text}</p></div>
    {onCare && <div className="wf-scene-care"><p>最近还顺利吗？如果累了，我们可以一起调整。</p>
      <button onClick={onCare}>聊聊这次实践</button></div>}
  </div>
}
