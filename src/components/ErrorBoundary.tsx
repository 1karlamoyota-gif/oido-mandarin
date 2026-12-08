import { Component, type ReactNode } from 'react';

/** Si una pantalla falla, muestra el error (en vez de quedar en blanco) para poder arreglarlo. */
export class ErrorBoundary extends Component<{ children: ReactNode }, { error: Error | null }> {
  state = { error: null as Error | null };
  static getDerivedStateFromError(error: Error) {
    return { error };
  }
  render() {
    if (!this.state.error) return this.props.children;
    return (
      <div className="note">
        <p>
          <b>Algo falló en esta pantalla.</b> Por favor mándale una captura de este mensaje a quien te ayuda con la app.
        </p>
        <p className="small" style={{ wordBreak: 'break-word' }}>
          {this.state.error.message} · {navigator.userAgent}
        </p>
        <button
          className="btn block"
          onClick={() => {
            this.setState({ error: null });
            location.hash = '#/';
          }}
        >
          Volver al inicio
        </button>
      </div>
    );
  }
}
