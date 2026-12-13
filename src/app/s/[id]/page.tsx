import type { Metadata } from "next";
import { Player } from "@/components/Player";

export const metadata: Metadata = {
  title: "A clip on SoundDrop",
  description: "Tap play to listen. Made with SoundDrop.",
};

export default async function SharePage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <Player id={id} />;
}
