import React from 'react';
import ServerError from './ServerError';

export default class ErrorBoundary extends React.Component {
  constructor(props) {
    super(props);
    this.state = { hasError: false, message: '' };
  }

  static getDerivedStateFromError(error) {
    return {
      hasError: true,
      message: error?.message || 'An unexpected application error occurred.',
    };
  }

  componentDidCatch(error, info) {
    console.error('Unhandled application error:', error, info);
  }

  render() {
    if (this.state.hasError) {
      return (
        <ServerError
          status={500}
          message={this.state.message}
          useAnchorHome
          fullScreen
        />
      );
    }

    return this.props.children;
  }
}
