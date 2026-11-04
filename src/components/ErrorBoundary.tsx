import React from 'react';

interface State {
  error: Error | null;
}

/**
 * 顶层错误边界：任何渲染期异常都退化为可恢复的错误页，
 * 而不是白屏（配合 getRegionConfig 的容错，脏存档不再导致整页崩溃）。
 */
export class ErrorBoundary extends React.Component<{ children: React.ReactNode }, State> {
  state: State = { error: null };

  static getDerivedStateFromError(error: Error): State {
    return { error };
  }

  componentDidCatch(error: Error, info: React.ErrorInfo) {
    console.error('[ErrorBoundary]', error, info.componentStack);
  }

  render() {
    const { error } = this.state;
    if (!error) return this.props.children;

    return (
      <div className="min-h-screen bg-slate-950 flex items-center justify-center px-6">
        <div className="max-w-md text-center">
          <div className="text-5xl mb-4">🧯</div>
          <h1 className="text-xl font-bold text-rose-300 mb-2">界面出了点问题</h1>
          <p className="text-sm text-slate-400 mb-1">游戏数据没有丢失，可以尝试回到主菜单或重新加载。</p>
          <p className="text-xs text-slate-600 mb-5 break-all">{error.message}</p>
          <div className="flex gap-3 justify-center">
            <button
              onClick={() => window.location.reload()}
              className="bg-purple-600 hover:bg-purple-700 text-white px-4 py-2 rounded-lg text-sm cursor-pointer"
            >
              重新加载
            </button>
            <button
              onClick={() => this.setState({ error: null })}
              className="bg-slate-700 hover:bg-slate-600 text-slate-200 px-4 py-2 rounded-lg text-sm cursor-pointer"
            >
              返回游戏
            </button>
          </div>
        </div>
      </div>
    );
  }
}
