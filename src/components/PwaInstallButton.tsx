import { useEffect, useState, type FC } from 'react';

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed'; platform: string }>;
}

/**
 * Chromium 系浏览器支持 PWA 安装提示时，才在菜单页显示“安装到桌面”。
 * iOS Safari 不会触发 beforeinstallprompt，用户仍可通过“分享 → 添加到主屏幕”。
 */
export const PwaInstallButton: FC = () => {
  const [promptEvent, setPromptEvent] = useState<BeforeInstallPromptEvent | null>(null);
  const [installed, setInstalled] = useState(false);

  useEffect(() => {
    const onBeforeInstallPrompt = (event: Event) => {
      event.preventDefault();
      setPromptEvent(event as BeforeInstallPromptEvent);
    };
    const onInstalled = () => {
      setInstalled(true);
      setPromptEvent(null);
    };
    window.addEventListener('beforeinstallprompt', onBeforeInstallPrompt);
    window.addEventListener('appinstalled', onInstalled);
    return () => {
      window.removeEventListener('beforeinstallprompt', onBeforeInstallPrompt);
      window.removeEventListener('appinstalled', onInstalled);
    };
  }, []);

  if (!promptEvent || installed) return null;

  const handleInstall = async () => {
    await promptEvent.prompt();
    const choice = await promptEvent.userChoice;
    if (choice.outcome === 'accepted') setInstalled(true);
    setPromptEvent(null);
  };

  return (
    <button
      type="button"
      onClick={handleInstall}
      className="text-xs text-cyan-300/80 hover:text-cyan-200 underline underline-offset-4 cursor-pointer transition-colors"
    >
      📲 安装到桌面
    </button>
  );
};
