import type { Metadata } from 'next';
import { Newsreader } from 'next/font/google';
import './globals.css';

const anthropicSerif = Newsreader({
  subsets: ['latin'],
  weight: ['400', '500', '600', '700'],
  style: ['normal', 'italic'],
  variable: '--font-anthropic-serif',
  display: 'swap',
});

export const metadata: Metadata = {
  title: 'Drishti — The Vision and Intelligence | Lost & Found Detective',
  description:
    'Drishti: See Beyond. Find What Matters. Two-portal AI-powered Lost & Found platform powered by Google Gemini multimodal vision, automatic one-to-many matching, ownership verification, and cross-tab recovery.',
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" className={anthropicSerif.variable}>
      <body className="min-h-screen bg-[#F3EEE3] text-[#111111] antialiased">
        {children}
      </body>
    </html>
  );
}
