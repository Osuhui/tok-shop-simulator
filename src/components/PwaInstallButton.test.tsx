// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { PwaInstallButton } from './PwaInstallButton';

describe('PwaInstallButton', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  it('未收到 beforeinstallprompt 时不显示安装按钮', () => {
    render(<PwaInstallButton />);
    expect(screen.queryByText(/安装到桌面/)).not.toBeInTheDocument();
  });

  it('收到安装提示后显示按钮，点击会调用 prompt', async () => {
    render(<PwaInstallButton />);
    const prompt = vi.fn().mockResolvedValue(undefined);
    const event = new Event('beforeinstallprompt') as Event & {
      prompt: () => Promise<void>;
      userChoice: Promise<{ outcome: 'accepted' | 'dismissed'; platform: string }>;
    };
    event.prompt = prompt;
    event.userChoice = Promise.resolve({ outcome: 'accepted', platform: 'web' });
    window.dispatchEvent(event);

    const button = await screen.findByRole('button', { name: /安装到桌面/ });
    expect(button).toBeInTheDocument();
    fireEvent.click(button);
    await waitFor(() => expect(prompt).toHaveBeenCalledTimes(1));
  });
});
