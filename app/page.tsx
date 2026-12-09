import { MoodApp } from "@/components/MoodApp";

export default function Home() {
  return (
    <main className="mx-auto flex w-full max-w-xl flex-1 flex-col items-center gap-8 px-6 py-12">
      <header className="text-center">
        <h1 className="text-3xl font-semibold tracking-tight">moody-cow</h1>
        <p className="text-zinc-500">Your face picks the music.</p>
      </header>
      <MoodApp />
    </main>
  );
}
