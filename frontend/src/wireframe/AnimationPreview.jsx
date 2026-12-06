import { useEffect, useRef, useState } from 'react'
import { animationAssets, animationPlacement } from '../animationAssets.js'

export default function AnimationPreview({ command, onDone }) {
  const [loaded, setLoaded] = useState(false)
  const [reduced, setReduced] = useState(() => matchMedia('(prefers-reduced-motion: reduce)').matches)
  const timer = useRef(null)
  const asset = animationAssets[command.id]
  useEffect(() => {
    const media = matchMedia('(prefers-reduced-motion: reduce)')
    const changed = () => { clearTimeout(timer.current); setLoaded(false); setReduced(media.matches) }
    media.addEventListener('change', changed)
    return () => { media.removeEventListener('change', changed); clearTimeout(timer.current) }
  }, [])
  const finish = () => { clearTimeout(timer.current); onDone(command.token) }
  const { left, top, size } = animationPlacement
  return <div className="wf-animation-layer" style={{ left, top, width: size, height: size }}>
    <img key={command.token + ':' + reduced} src={reduced ? asset.still : asset.src} alt="" draggable="false"
      onLoad={() => { setLoaded(true); timer.current = setTimeout(finish, reduced ? 2000 : asset.durationMs) }} onError={finish}/>
    <span className="wf-sr" role="status">{loaded ? (reduced ? '减少动态：首帧临时预览' : asset.label + ' · 单次动画预览') : '正在加载动画预览'}</span>
  </div>
}
