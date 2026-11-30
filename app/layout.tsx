import type { Metadata } from 'next';
import './globals.css';

export const metadata: Metadata = {
  title: 'نوبتینو | سیستم نوبت‌دهی آنلاین سالن‌ها',
  description: 'رزرو آنلاین نوبت آرایشگاه و پیرایشگاه بدون تداخل زمانی',
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="fa" dir="rtl">
      <head>
        <link
          href="https://fonts.googleapis.com/css2?family=Vazirmatn:wght@400;500;600;700;800&display=swap"
          rel="stylesheet"
        />
      </head>
      <body className="antialiased min-h-screen bg-[#F7F9FC] text-slate-800">
        {children}
      </body>
    </html>
  );
}