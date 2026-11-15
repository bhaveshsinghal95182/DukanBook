import { redirect } from "next/navigation";

import { todayISO } from "@/lib/dates";

export default function CloseIndexPage() {
  redirect(`/close/${todayISO()}`);
}
