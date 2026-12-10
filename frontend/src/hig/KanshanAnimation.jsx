import { useEffect, useRef, useState } from 'react'
import { loadAnimation } from './animation.js'

export default function KanshanAnimation({ src, fallback, duration, onEnd, ...imageProps }) {
  const [objectUrl, setObjectUrl] = useState(null)
  const timer = useRef(null)

  useEffect(() => {
    let cancelled = false
    let url
    // A fresh object URL starts the animation from frame one without downloading it again.
    loadAnimation(src).then(blob => {
      if (cancelled) return
      url = URL.createObjectURL(blob)
      setObjectUrl(url)
    }).catch(() => {})

    return () => {
      cancelled = true
      clearTimeout(timer.current)
      if (url) URL.revokeObjectURL(url)
    }
  }, [src])

  return (
    <img
      {...imageProps}
      src={objectUrl || fallback}
      onLoad={event => {
        if (event.currentTarget.currentSrc !== objectUrl || !onEnd) return
        clearTimeout(timer.current)
        timer.current = setTimeout(onEnd, duration)
      }}
      onError={() => setObjectUrl(null)}
    />
  )
}
