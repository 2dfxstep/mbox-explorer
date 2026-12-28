import React from 'react';

/** Защита от «белого экрана»: любая ошибка рендера показывает сообщение вместо пустой страницы. */
export class ErrorBoundary extends React.Component<{ children: React.ReactNode }, { error: Error | null }> {
  state = { error: null as Error | null };

  static getDerivedStateFromError(error: Error) {
    return { error };
  }

  componentDidCatch(error: Error) {
    console.error(error);
  }

  render() {
    if (this.state.error) {
      return (
        <div className="mbe-fatal">
          <h2>Ошибка интерфейса</h2>
          <p>Приложение не смогло отобразить содержимое. Ниже техническое сообщение об ошибке:</p>
          <pre>{this.state.error.message}</pre>
          <p>Попробуйте обновить страницу (F5).</p>
        </div>
      );
    }
    return this.props.children;
  }
}
