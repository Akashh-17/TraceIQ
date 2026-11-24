import { Component, type ReactNode } from 'react';
import { TriangleAlert } from 'lucide-react';
import { EmptyState } from './EmptyState';

interface Props {
  children: ReactNode;
}

interface State {
  failed: boolean;
}

// Catches render errors inside one page, so a bug there shows a message
// instead of blanking the whole app (sidebar and navigation keep working).
export class ErrorBoundary extends Component<Props, State> {
  state: State = { failed: false };

  static getDerivedStateFromError(): State {
    return { failed: true };
  }

  componentDidCatch(error: Error) {
    console.error('Page crashed:', error);
  }

  render() {
    if (!this.state.failed) return this.props.children;

    return (
      <EmptyState
        icon={<TriangleAlert className="h-5 w-5" />}
        title="This page hit a problem"
        description="Something on this page failed to load. Reloading usually fixes it; the rest of TraceIQ still works."
        action={{ label: 'Reload page', onClick: () => window.location.reload() }}
      />
    );
  }
}
