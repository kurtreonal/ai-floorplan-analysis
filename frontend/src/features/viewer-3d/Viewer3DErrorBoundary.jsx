import { Component, Fragment } from 'react'

import { Button } from '../../components/ui/button.jsx'
import { getProjectHref } from '../../routes/projectRoutes.js'

export class Viewer3DErrorBoundary extends Component {
  constructor(props) {
    super(props)
    this.state = { failed: false, attempt: 0 }
    this.retry = this.retry.bind(this)
  }

  static getDerivedStateFromError() {
    return { failed: true }
  }

  retry() {
    this.setState((state) => ({ failed: false, attempt: state.attempt + 1 }))
  }

  render() {
    if (this.state.failed) {
      return (
        <section className="mx-auto flex min-h-80 max-w-xl flex-col items-center justify-center gap-3 p-6 text-center" aria-labelledby="viewer-3d-error-title">
          <h2 id="viewer-3d-error-title" className="m-0 text-xl">{this.props.title || 'The 3D view is not available'}</h2>
          <p role="alert" className="m-0">The 3D view could not start. The rest of the app still works.</p>
          <div className="mt-1 flex flex-wrap items-center justify-center gap-3">
            <Button type="button" variant="secondary" onClick={this.retry}>Try again</Button>
            <Button asChild variant="link"><a href={getProjectHref(this.props.projectId)}>Back to the project</a></Button>
          </div>
        </section>
      )
    }

    return <Fragment key={this.state.attempt}>{this.props.children}</Fragment>
  }
}
