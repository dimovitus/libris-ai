import { Component, type ErrorInfo, type ReactNode } from "react";
import { Button } from "@libris/ui";
import { loadLocale, t } from "../lib/locale";

interface Props {
  children: ReactNode;
}

interface State {
  error: Error | null;
}

export class AppErrorBoundary extends Component<Props, State> {
  state: State = { error: null };

  static getDerivedStateFromError(error: Error): State {
    return { error };
  }

  componentDidCatch(error: Error, info: ErrorInfo): void {
    console.error("Libris UI crash", error, info.componentStack);
  }

  render() {
    if (this.state.error) {
      const locale = loadLocale();
      return (
        <div className="boot-fatal">
          <h1>{t(locale, "crashTitle")}</h1>
          <p>{this.state.error.message}</p>
          <Button
            onClick={() => {
              this.setState({ error: null });
              window.location.reload();
            }}
          >
            {t(locale, "reload")}
          </Button>
        </div>
      );
    }
    return this.props.children;
  }
}
