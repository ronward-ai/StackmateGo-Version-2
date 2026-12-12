import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';

/*
 * The landing page is also the door: the unlock contract (VITE_ACCESS_PASSWORD,
 * smgo_unlocked) must survive any redesign. The password is read when the module
 * loads, so it is stubbed before a fresh import.
 */
const auth = vi.hoisted(() => ({
  state: { user: null as null | { id: string }, isAnonymous: false, isLoading: false },
}));
vi.mock('@/hooks/useAuth', () => ({ useAuth: () => auth.state }));
vi.mock('@/lib/firebase', () => ({ db: {} }));
const fs = vi.hoisted(() => ({ addDoc: vi.fn(), fail: false }));
vi.mock('firebase/firestore', () => ({
  collection: (_db: unknown, name: string) => ({ name }),
  serverTimestamp: () => 'SERVER_TIME',
  addDoc: (...args: unknown[]) => { fs.addDoc(...args); return fs.fail ? Promise.reject(new Error('denied')) : Promise.resolve({ id: 'x' }); },
}));
vi.mock('@/components/AuthModal', () => ({
  AuthModal: ({ isOpen }: { isOpen: boolean }) => (isOpen ? <div>SIGN IN DIALOG</div> : null),
}));

async function loadGate(code = 'letmein') {
  vi.resetModules();
  vi.stubEnv('VITE_ACCESS_PASSWORD', code);
  return (await import('./ComingSoonGate')).default;
}

beforeEach(() => {
  localStorage.clear();
  vi.unstubAllEnvs();
  auth.state = { user: null, isAnonymous: false, isLoading: false };
  fs.addDoc.mockClear();
  fs.fail = false;
});

describe('the landing page', () => {
  it('shows the site to a visitor without a code, not the app', async () => {
    const Gate = await loadGate();
    render(<Gate><div>THE CONSOLE</div></Gate>);
    expect(screen.queryByText('THE CONSOLE')).toBeNull();
    expect(screen.getByRole('heading', { level: 1 }).textContent).toContain('Run your poker night.');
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

  it('before launch, being signed in does not get past the code', async () => {
    auth.state = { user: { id: 'u1' }, isAnonymous: false, isLoading: false };
    const Gate = await loadGate();
    render(<Gate><div>THE CONSOLE</div></Gate>);
    expect(screen.queryByText('THE CONSOLE')).toBeNull();
  });
});

/*
 * After launch there is no code, and the landing page is the front door for
 * everybody who is not signed in: a visitor from a search must read about the
 * app, not land on an empty console.
 */
describe('the front door, after launch (no access code)', () => {
  it('shows the site to a visitor who is not signed in, with no code box', async () => {
    const Gate = await loadGate('');
    render(<Gate><div>THE CONSOLE</div></Gate>);
    expect(screen.queryByText('THE CONSOLE')).toBeNull();
    expect(screen.getByRole('heading', { level: 1 }).textContent).toContain('Run your poker night.');
    expect(screen.queryByLabelText('Access code')).toBeNull();
    expect(screen.getByRole('button', { name: 'Sign in or create an account' })).toBeTruthy();
  });

  it('opens the app for a signed-in director', async () => {
    auth.state = { user: { id: 'u1' }, isAnonymous: false, isLoading: false };
    const Gate = await loadGate('');
    render(<Gate><div>THE CONSOLE</div></Gate>);
    expect(screen.getByText('THE CONSOLE')).toBeTruthy();
  });

  it('treats an anonymous session (a QR visitor) as not signed in', async () => {
    auth.state = { user: { id: 'anon' }, isAnonymous: true, isLoading: false };
    const Gate = await loadGate('');
    render(<Gate><div>THE CONSOLE</div></Gate>);
    expect(screen.queryByText('THE CONSOLE')).toBeNull();
  });

  it('shows neither the site nor the app until auth has answered', async () => {
    auth.state = { user: null, isAnonymous: false, isLoading: true };
    const Gate = await loadGate('');
    const { container } = render(<Gate><div>THE CONSOLE</div></Gate>);
    expect(screen.queryByText('THE CONSOLE')).toBeNull();
    expect(container.textContent).toBe('');
  });

  it('lets a visitor try it without an account, and remembers that', async () => {
    const Gate = await loadGate('');
    const { unmount } = render(<Gate><div>THE CONSOLE</div></Gate>);
    fireEvent.click(screen.getByRole('button', { name: 'Try it without an account' }));
    expect(screen.getByText('THE CONSOLE')).toBeTruthy();
    unmount();
    render(<Gate><div>THE CONSOLE</div></Gate>);
    expect(screen.getByText('THE CONSOLE')).toBeTruthy();
  });

  it('opens the sign-in dialog from the page', async () => {
    const Gate = await loadGate('');
    render(<Gate><div /></Gate>);
    expect(screen.queryByText('SIGN IN DIALOG')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Sign in or create an account' }));
    expect(screen.getByText('SIGN IN DIALOG')).toBeTruthy();
  });
});

/*
 * Before launch most visitors have no code: the page has to give them somewhere
 * to go, or everything above the card sells them an app they cannot open.
 */
describe('the waitlist, before launch', () => {
  it('offers the waitlist and still the code box', async () => {
    const Gate = await loadGate();
    render(<Gate><div /></Gate>);
    expect(screen.getByRole('heading', { name: /Coming soon/ })).toBeTruthy();
    expect(screen.getByLabelText('Email address')).toBeTruthy();
    expect(screen.getByLabelText('Access code')).toBeTruthy();
  });

  it('stores the address, cleaned, with the server time and nothing else', async () => {
    const Gate = await loadGate();
    render(<Gate><div /></Gate>);
    fireEvent.change(screen.getByLabelText('Email address'), { target: { value: '  Dave@Club.com ' } });
    fireEvent.click(screen.getByRole('button', { name: 'Tell me when it opens' }));
    expect(await screen.findByRole('status')).toBeTruthy();
    expect(fs.addDoc).toHaveBeenCalledTimes(1);
    const [col, data] = fs.addDoc.mock.calls[0];
    expect(col).toEqual({ name: 'waitlist' });
    expect(data).toEqual({ email: 'dave@club.com', createdAt: 'SERVER_TIME' });
  });

  it('catches a typo without writing anything', async () => {
    const Gate = await loadGate();
    render(<Gate><div /></Gate>);
    fireEvent.change(screen.getByLabelText('Email address'), { target: { value: 'dave@club' } });
    fireEvent.click(screen.getByRole('button', { name: 'Tell me when it opens' }));
    expect(screen.getByText(/doesn.t look like an email/)).toBeTruthy();
    expect(fs.addDoc).not.toHaveBeenCalled();
  });

  it('says so when the signup fails, rather than claiming success', async () => {
    fs.fail = true;
    const Gate = await loadGate();
    render(<Gate><div /></Gate>);
    fireEvent.change(screen.getByLabelText('Email address'), { target: { value: 'dave@club.com' } });
    fireEvent.click(screen.getByRole('button', { name: 'Tell me when it opens' }));
    expect(await screen.findByText(/didn.t go through/)).toBeTruthy();
    expect(screen.queryByRole('status')).toBeNull();
  });

  it('is not offered after launch, when anyone can sign in', async () => {
    const Gate = await loadGate('');
    render(<Gate><div /></Gate>);
    expect(screen.queryByLabelText('Email address')).toBeNull();
  });
});
