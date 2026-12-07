import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';

/*
 * The landing page is also the door: the unlock contract (VITE_ACCESS_PASSWORD,
 * smgo_unlocked) must survive any redesign. The password is read when the module
 * loads, so it is stubbed before a fresh import.
 */
async function loadGate() {
  vi.resetModules();
  vi.stubEnv('VITE_ACCESS_PASSWORD', 'letmein');
  return (await import('./ComingSoonGate')).default;
}

beforeEach(() => {
  localStorage.clear();
  vi.unstubAllEnvs();
});

describe('the landing page', () => {
  it('shows the site to a visitor without a code, not the app', async () => {
    const Gate = await loadGate();
    render(<Gate><div>THE CONSOLE</div></Gate>);
    expect(screen.queryByText('THE CONSOLE')).toBeNull();
    expect(screen.getByRole('heading', { level: 1 }).textContent).toContain('Run the night.');
    expect(screen.getByLabelText('Access code')).toBeTruthy();
  });

  it('keeps a wrong code out and lets the right one in, remembering it', async () => {
    const Gate = await loadGate();
    render(<Gate><div>THE CONSOLE</div></Gate>);
    const input = screen.getByLabelText('Access code');
    fireEvent.change(input, { target: { value: 'nope' } });
    fireEvent.click(screen.getByRole('button', { name: 'Enter' }));
    expect(screen.queryByText('THE CONSOLE')).toBeNull();

    fireEvent.change(input, { target: { value: 'letmein' } });
    fireEvent.click(screen.getByRole('button', { name: 'Enter' }));
    expect(screen.getByText('THE CONSOLE')).toBeTruthy();
    expect(localStorage.getItem('smgo_unlocked')).toBe('1');
  });

  it('opens straight to the app for someone already in', async () => {
    localStorage.setItem('smgo_unlocked', '1');
    const Gate = await loadGate();
    render(<Gate><div>THE CONSOLE</div></Gate>);
    expect(screen.getByText('THE CONSOLE')).toBeTruthy();
  });

  /* The site's house style, enforced where a test can see it. */
  it('carries no em-dashes, and no autofocus that would scroll a visitor away', async () => {
    const Gate = await loadGate();
    const { container } = render(<Gate><div /></Gate>);
    expect(container.textContent).not.toContain('—');
    expect(document.activeElement).toBe(document.body);
  });
});
