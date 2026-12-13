import { RecentDrops } from "@/components/RecentDrops";
import { Uploader } from "@/components/Uploader";

export default function Home() {
  return (
    <>
      <div className="intro">
        <h1>Turn any audio file into a link with a waveform.</h1>
        <p className="lede">Pick a file and you get a page anyone can open to play it. No sign-up.</p>
      </div>
      <Uploader />
      <RecentDrops />
    </>
  );
}
