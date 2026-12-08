import { createStore } from './store.mjs'

export const store = new Proxy({}, {
  get(_target, property) {
    // Next inspects route modules during builds without serving requests.
    globalThis.__kanshanSqliteStore ??= createStore()
    return Reflect.get(globalThis.__kanshanSqliteStore, property)
  },
})
