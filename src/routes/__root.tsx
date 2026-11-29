import { useState } from "react";
import { createRootRoute, HeadContent, Outlet, Scripts } from "@tanstack/react-router";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { LanguageProvider } from "../lib/language";
import { Shell } from "../components/shell";
import styles from "../styles.css?url";

export const Route = createRootRoute({
  head: () => ({
    meta: [
      { charSet: "utf-8" },
      { name: "viewport", content: "width=device-width, initial-scale=1" },
      { name: "referrer", content: "no-referrer" },
      { title: "BingoFlamingo" },
    ],
    links: [
      { rel: "stylesheet", href: styles },
      { rel: "icon", href: "/flamingo.png" },
    ],
  }),
  component: Root,
});
function Root() {
  const [client] = useState(() => new QueryClient());
  return (
    <html lang="en">
      <head>
        <HeadContent />
      </head>
      <body>
        <QueryClientProvider client={client}>
          <LanguageProvider>
            <Shell>
              <Outlet />
            </Shell>
          </LanguageProvider>
        </QueryClientProvider>
        <Scripts />
      </body>
    </html>
  );
}
