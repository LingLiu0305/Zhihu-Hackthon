import { createStore } from './store.mjs'

export const store = new Proxy({}, {
  get(_target, property) {
    // Next inspects route modules during builds without serving requests.
    const instances = globalThis.__kanshanSqliteStores ??= new WeakMap()
    // A hot-reloaded store factory must use the new methods on the same database.
    let instance = instances.get(createStore)
    if (!instance) {
      instance = createStore()
      instances.set(createStore, instance)
    }
    return Reflect.get(instance, property)
  },
})
