import { createStore, defaultDatabasePath } from '../lib/store.mjs'

const store = createStore()
console.log(`SQLite schema ready: ${defaultDatabasePath()}`)
store.close()
