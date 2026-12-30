import React from 'react';

interface Props {
  fallback: React.ReactNode;
  children: React.ReactNode;
}

export class ChunkBoundary extends React.Component<Props, { failed: boolean }> {
  state = { failed: false };

  static getDerivedStateFromError() {
    return { failed: true };
  }

  componentDidCatch(error: Error) {
    console.error('View could not open', error);
  }

  render() {
    return this.state.failed ? this.props.fallback : this.props.children;
  }
}
