import { Component, type ReactNode } from "react";

interface Props {
  children: ReactNode;
}
interface State {
  error: Error | null;
}

/** Catches render errors so the app shows a friendly screen, not a blank page. */
export class ErrorBoundary extends Component<Props, State> {
  state: State = { error: null };

  static getDerivedStateFromError(error: Error): State {
    return { error };
  }

  componentDidCatch(error: Error) {
    // eslint-disable-next-line no-console
    console.error("Erro na app:", error);
  }

  render() {
    if (this.state.error) {
      return (
        <div className="min-h-full flex flex-col justify-center gap-8 px-6 py-12 max-w-sm mx-auto">
          <div className="space-y-2">
            <h1 className="text-3xl font-display">Algo correu mal</h1>
            <p className="text-tinta/60 dark:text-creme/60">
              A app encontrou um erro inesperado. Recarrega para continuar.
            </p>
          </div>
          <button
            className="btn-primary w-full min-h-12"
            onClick={() => {
              this.setState({ error: null });
              window.location.reload();
            }}
          >
            Recarregar
          </button>
        </div>
      );
    }
    return this.props.children;
  }
}
