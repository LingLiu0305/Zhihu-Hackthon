import { useEffect, useRef, useState } from 'react'
import { request, USE_MOCK } from '../services/api.js'
import { useStoredState } from './useConversation.js'

const path = '/api/practices'
const options = { timeoutMs: 10000 }
const serverFields = [
  'id', 'draftId', 'title', 'action', 'period', 'frequency', 'source', 'status',
  'records', 'versions', 'startedAt', 'resumedAt', 'endedAt', 'reminder',
  'careDeferredUntil', 'review',
]
const toDocument = item => Object.fromEntries(serverFields.map(key => [key, item[key]]))

export default function usePractices() {
  const [items, setItems] = useState([])
  const [drafts, setDrafts, storageError] = useStoredState('snowhouse-1205-live-practice-drafts', {})
  const [loading, setLoading] = useState(!USE_MOCK)
  const [ready, setReady] = useState(false)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const [retry, setRetry] = useState(null)
  const running = useRef(false)
  const pending = useRef(null)
  const controller = useRef(null)

  async function reload() {
    if (running.current) return
    controller.current?.abort()
    const current = new AbortController()
    controller.current = current
    setLoading(true)
    setError('')
    try {
      const data = await request(path, { signal: current.signal }, options)
      setItems(data.practices)
      setReady(true)
      pending.current = null
      setRetry(null)
    } catch (error) {
      if (!current.signal.aborted) setError(error.message)
    } finally {
      if (!current.signal.aborted) setLoading(false)
    }
  }

  useEffect(() => {
    if (!USE_MOCK) reload()
    return () => controller.current?.abort()
  }, [])

  function editLocal(id, patch) {
    return setDrafts(previous => ({ ...previous, [id]: { ...previous[id], ...patch } }))
  }

  async function run(operation) {
    if (running.current) return
    running.current = true
    setSaving(true)
    setError('')
    try {
      const data = await request(path, { method: operation.method, body: operation.body }, options)
      pending.current = null
      setRetry(null)
      if (operation.method === 'DELETE') {
        setItems(previous => previous.filter(item => item.id !== data.id))
      } else {
        setItems(previous => previous.some(item => item.id === data.practice.id)
          ? previous.map(item => item.id === data.practice.id ? data.practice : item)
          : [data.practice, ...previous])
      }
      operation.onSuccess?.(data)
    } catch (error) {
      const uncertain = !error.status || error.status >= 500
      pending.current = uncertain ? operation : null
      setRetry(uncertain ? () => () => run(operation) : null)
      setError(error.message)
    } finally {
      running.current = false
      setSaving(false)
    }
  }

  function mutate(method, payload, onSuccess) {
    if (!ready || loading) { setError('请先加载实践数据，再提交更改。'); return }
    if (pending.current) { setError('上一笔保存结果待确认，请先重试。'); return }
    run({ method, body: JSON.stringify(payload), onSuccess })
  }

  return {
    items: items.map(item => ({
      recordDraft: '', privateDraft: '', privateNote: '', journalStatus: 'not_created', sharing: 'private',
      ...item, ...drafts[item.id],
    })),
    storageError, loading, ready, saving, error, retry, reload, editLocal,
    save: (item, onSuccess) => mutate('PUT', { revision: item.revision ?? 0, practice: toDocument(item) }, onSuccess),
    remove: (item, onSuccess) => mutate('DELETE', { id: item.id, revision: item.revision }, onSuccess),
  }
}
