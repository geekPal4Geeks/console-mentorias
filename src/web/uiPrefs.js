// Preferencias de interfaz guardadas en cookies: tema y menú contraído.
import { cookies } from 'next/headers';

export async function uiPrefs() {
  const store = await cookies();
  const theme = store.get('theme')?.value;
  return {
    theme: theme === 'light' || theme === 'dark' ? theme : 'auto',
    sidebarCollapsed: store.get('sidebar')?.value === 'collapsed',
  };
}
