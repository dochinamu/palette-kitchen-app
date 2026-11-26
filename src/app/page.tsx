export default function Home() {
  return (
    <div className="flex flex-1 flex-col">
      <header className="border-b border-line px-5 py-4">
        <h1 className="text-lg font-bold tracking-tight text-foreground">
          Palette Kitchen
        </h1>
      </header>

      <main className="flex flex-1 items-center justify-center px-5">
        <p className="text-sm text-muted">저장한 레시피가 아직 없어요</p>
      </main>
    </div>
  );
}
