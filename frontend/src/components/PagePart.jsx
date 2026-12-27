// A page that is downloaded only when someone opens it: the wire while it is on its way, and a plain
// answer if the download fails, for example because the connection dropped.
import { Component, Suspense } from 'react'

import { Button } from './ui/button.jsx'
import { PageLoading } from './ui/loading.jsx'

class PartBoundary extends Component {
  state = { failed: false, place: this.props.place }

  static getDerivedStateFromError() {
    return { failed: true }
  }

  // Another page gets its own chance.
  static getDerivedStateFromProps({ place }, state) {
    return place === state.place ? null : { failed: false, place }
  }

  render() {
    if (!this.state.failed) return this.props.children
    return <div role="alert" className="flex min-h-[40dvh] flex-col items-center justify-center gap-4 p-6 text-center text-base text-foreground">
      <p className="m-0 text-xl font-semibold">This page did not open</p>
      <p className="m-0">Check your internet connection, then load it again.</p>
      <Button type="button" onClick={() => window.location.reload()}>Load it again</Button>
    </div>
  }
}

/** `place` names what is shown, so that a failed page does not stay when someone opens another one. */
export function PagePart({ place, label, className, children }) {
  return <PartBoundary place={place}><Suspense fallback={<PageLoading label={label} className={className}/>}>{children}</Suspense></PartBoundary>
}
