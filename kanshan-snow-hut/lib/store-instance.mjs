import { createStore } from './store.mjs'

const globalStore = globalThis
globalStore.__kanshanSqliteStore ??= createStore()

export const store = globalStore.__kanshanSqliteStore
