import type { Metadata } from "next";
import { NextIntlClientProvider } from "next-intl";
import { getLocale, getTranslations } from "next-intl/server";
import "./globals.css";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("Metadata");
  return { title: t("title"), description: t("description") };
}

export default async function RootLayout({ children }: LayoutProps<"/">) {
  const locale = await getLocale();

  return (
    /*
     * suppressHydrationWarning on both <html> and <body>: browser extensions
     * write their own attributes onto these two elements before React
     * hydrates (a privacy add-on adding data-google-analytics-opt-out, for
     * one), and the server markup cannot know about them. The flag only
     * covers the element's own attributes and text, one level deep, so a
     * genuine mismatch inside the app still reports normally.
     */
    <html lang={locale} className="h-full antialiased" suppressHydrationWarning>
      <body className="min-h-full flex flex-col" suppressHydrationWarning>
        <NextIntlClientProvider>{children}</NextIntlClientProvider>
      </body>
    </html>
  );
}
