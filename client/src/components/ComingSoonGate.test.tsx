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

  /* The December critique: a wrong code used to wipe the box and shake, which
     told a screen reader nothing and made a one-letter slip cost the whole code. */
  it('says when a code is wrong, and keeps what was typed', async () => {
    const Gate = await loadGate();
    render(<Gate><div>THE CONSOLE</div></Gate>);
    const input = screen.getByLabelText('Access code') as HTMLInputElement;
    expect(screen.getByRole('alert').textContent).toBe('');
    fireEvent.change(input, { target: { value: 'letmeinn' } });
    fireEvent.click(screen.getByRole('button', { name: 'Enter' }));
    expect(screen.getByRole('alert').textContent).toMatch(/didn't work/);
    expect(input.value).toBe('letmeinn');
    expect(input.getAttribute('aria-invalid')).toBe('true');

    fireEvent.change(input, { target: { value: 'letmein' } });
    expect(screen.getByRole('alert').textContent).toBe('');
  });

  it('ignores the space a pasted code brings with it', async () => {
    const Gate = await loadGate();
    render(<Gate><div>THE CONSOLE</div></Gate>);
    fireEvent.change(screen.getByLabelText('Access code'), { target: { value: ' letmein \n' } });
    fireEvent.click(screen.getByRole('button', { name: 'Enter' }));
    expect(screen.getByText('THE CONSOLE')).toBeTruthy();
  });

  it('can show the code being typed', async () => {
    const Gate = await loadGate();
    render(<Gate><div /></Gate>);
    const input = screen.getByLabelText('Access code');
    expect(input.getAttribute('type')).toBe('password');
    fireEvent.click(screen.getByRole('button', { name: 'Show code' }));
    expect(input.getAttribute('type')).toBe('text');
    fireEvent.click(screen.getByRole('button', { name: 'Hide code' }));
    expect(input.getAttribute('type')).toBe('password');
  });

  it('answers the two questions it is allowed to, and claims nothing else', async () => {
    const Gate = await loadGate();
    const { container } = render(<Gate><div /></Gate>);
    expect(container.textContent).toContain('free during the early access testing phase');
    expect(container.textContent).toContain('A phone hotspot is enough');
    expect(container.textContent).not.toMatch(/Tournament Director|import/i);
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
