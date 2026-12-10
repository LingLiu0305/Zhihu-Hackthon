const animationDownloads = new Map()

export function loadAnimation(src) {
  if (!animationDownloads.has(src)) {
    animationDownloads.set(src, fetch(src)
      .then(response => {
        if (!response.ok) throw new Error('看山动画加载失败')
        return response.blob()
      })
      .catch(error => {
        animationDownloads.delete(src)
        throw error
      }))
  }
  return animationDownloads.get(src)
}
