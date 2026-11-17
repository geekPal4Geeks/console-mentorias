import { Inter } from 'next/font/google';
import { cookies } from 'next/headers';
import './globals.css';

const inter = Inter({ subsets: ['latin'], variable: '--font-inter' });

export const metadata = {
  title: 'Panel de seguimiento 4Geeks',
  description: 'Reservas y seguimiento de mentorías de 4Geeks',
};

export default async function RootLayout({ children }) {
  // Tema elegido a mano (claro u oscuro). Sin cookie, sigue al sistema.
  const theme = (await cookies()).get('theme')?.value;
  const dataTheme = theme === 'light' || theme === 'dark' ? theme : undefined;
  return (
    // suppressHydrationWarning: extensiones del navegador (p. ej. Scribe) agregan atributos a <html>.
    <html lang="es" className={inter.variable} data-theme={dataTheme} suppressHydrationWarning>
      <body>{children}</body>
    </html>
  );
}
