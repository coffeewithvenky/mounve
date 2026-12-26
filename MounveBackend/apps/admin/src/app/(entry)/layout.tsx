export default function EntryLayout({ children }: { children: React.ReactNode }) {
  return (
    <main className="entry">
      <p className="wordmark">Mounve</p>
      {children}
    </main>
  );
}
