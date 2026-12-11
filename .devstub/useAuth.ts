// localStorage 'devstub_signed_out' = '1' renders the app as a visitor who is
// not signed in (the landing page's front door, a guest game).
function signedOut() {
  try { return localStorage.getItem('devstub_signed_out') === '1'; } catch { return false; }
}

export function useAuth() {
  const out = signedOut();
  return {
    user: out ? null : { id: 'u1', email: 'ron@example.com', name: 'Ron Ward', firstName: 'Ron', lastName: 'Ward' },
    isLoading: false,
    isAuthenticated: !out,
    isAnonymous: false,
    login: async () => {}, loginWithEmail: async () => {},
    register: async () => {}, registerWithEmail: async () => {},
    resetPassword: async () => {}, signInAnonymously: async () => {},
    logout: async () => {},
    loginError: undefined, registerError: undefined,
  } as any;
}
