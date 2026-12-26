import { Component, Suspense, type ReactNode } from 'react';
import { TriangleAlert } from 'lucide-react';
import { Button, Empty } from './kit.tsx';

/** Keeps one broken area from taking the whole page down. */
export class Guard extends Component<
  { children: ReactNode; quiet?: boolean; /** Shown while it loads, in place of a small spinner. */ wait?: ReactNode },
  { failed?: Error }
> {
  state: { failed?: Error } = {};
  static getDerivedStateFromError(failed: Error) {
    return { failed };
  }
  componentDidCatch(e: Error) {
    console.error(e);
  }
  render() {
    if (!this.state.failed)
      return (
        <Suspense
          fallback={
            this.props.quiet
              ? null
              : (this.props.wait ?? (
                  <div className="page wait">
                    <span className="spinner" />
                  </div>
                ))
          }
        >
          {this.props.children}
        </Suspense>
      );
    // Parts load when they are first needed. After an update on the server, a window that was open before asks for files that are gone.
    if (/module script failed|dynamically imported module|preload CSS/i.test(this.state.failed.message))
      return this.props.quiet ? null : (
        <div className="page">
          <Empty icon={TriangleAlert} title="This part could not be loaded">
            <p>The interface was probably updated on the server. Loading the page again closes open sessions.</p>
            <Button onClick={() => location.reload()}>Load the page again</Button>
          </Empty>
        </div>
      );
    return this.props.quiet ? null : (
      <div className="page">
        <Empty icon={TriangleAlert} title="This page ran into a problem">
          <p>{this.state.failed.message}</p>
          <Button onClick={() => this.setState({ failed: undefined })}>Try again</Button>
        </Empty>
      </div>
    );
  }
}
