import { lazy } from 'react'

/** A component from its own download, for inside a `PagePart`. `name` is what the file calls it. */
export const lazyPart = (load, name) => lazy(() => load().then(module => ({ default: module[name] })))
