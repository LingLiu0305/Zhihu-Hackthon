import { createStore } from './store.mjs'

// Next inspects route modules during builds without serving requests.
export function getStore() {
  globalThis.__kanshanSqliteStore ??= createStore()
  return globalThis.__kanshanSqliteStore
}

export const store = new Proxy({}, {
  get(_target, property) {
    return Reflect.get(getStore(), property)
  },
})
