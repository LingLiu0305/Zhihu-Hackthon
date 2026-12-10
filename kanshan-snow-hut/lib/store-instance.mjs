import { createStore } from './store.mjs'

export function getStore() {
  const instances = globalThis.__kanshanSqliteStores ??= new WeakMap()
  let instance = instances.get(createStore)
  if (!instance) {
    instance = createStore()
    instances.set(createStore, instance)
  }
  return instance
}

export const store = new Proxy({}, {
  get(_target, property) {
    return Reflect.get(getStore(), property)
  },
})
