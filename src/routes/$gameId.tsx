import { createFileRoute, Outlet } from "@tanstack/react-router";
export const Route = createFileRoute("/$gameId")({ component: () => <Outlet />, ssr: false });
