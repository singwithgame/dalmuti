import React from 'react';

export class ErrorBoundary extends React.Component {
  constructor(props) {
    super(props);
    this.state = { hasError: false, error: null, errorInfo: null };
  }

  static getDerivedStateFromError() {
    return { hasError: true };
  }

  componentDidCatch(error, errorInfo) {
    this.setState({ error, errorInfo });
    console.error('ErrorBoundary caught an error', error, errorInfo);
  }

  handleReload = () => {
    window.location.reload();
  };

  handleResetToLobby = () => {
    localStorage.removeItem('dalmuti_nickname');
    localStorage.removeItem('dalmuti_roomCode');
    window.location.reload();
  };

  render() {
    if (this.state.hasError) {
      const isDev = import.meta.env.DEV;
      return (
        <main className="lobby-container">
          <div className="lobby-card text-center" role="alert">
            <h2 style={{ color: 'var(--destructive)', marginBottom: '1rem' }}>
              문제가 발생했습니다
            </h2>
            <p style={{ color: 'var(--text-secondary)', marginBottom: '1.5rem', fontSize: '0.95rem' }}>
              일시적인 화면 오류가 발생했습니다. 새로고침하거나 로비로 돌아가 다시 시도해주세요.
            </p>
            <div style={{ display: 'flex', flexDirection: 'column', gap: '0.75rem' }}>
              <button type="button" className="btn" onClick={this.handleReload}>
                페이지 새로고침
              </button>
              <button type="button" className="btn btn-secondary" onClick={this.handleResetToLobby}>
                로비로 돌아가기
              </button>
            </div>
            {isDev && this.state.error && (
              <details style={{ marginTop: '1.5rem', textAlign: 'left', fontSize: '0.8rem', whiteSpace: 'pre-wrap', color: 'var(--text-secondary)' }}>
                <summary>개발자 오류 정보</summary>
                {this.state.error.toString()}
                <br />
                {this.state.errorInfo?.componentStack}
              </details>
            )}
          </div>
        </main>
      );
    }
    return this.props.children;
  }
}
