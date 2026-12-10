// Commit actions only after the browser accepted the write. Draft edits may
// explicitly remain in memory on failure so that their text stays recoverable.
export function persistLocal(storage, key, value) {
  storage.setItem(key, JSON.stringify(value))
  return value
}
