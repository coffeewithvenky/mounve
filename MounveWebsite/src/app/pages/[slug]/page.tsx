import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { pages } from "@/content/pages";

type Props = { params: Promise<{ slug: string }> };

type Block = { kind: "heading" | "text"; text: string } | { kind: "list"; items: string[] };

/** Content lines: "## " starts a heading, consecutive "- " lines form a bullet list, anything else is a paragraph. */
function blocks(lines: string[]): Block[] {
  const out: Block[] = [];
  for (const line of lines) {
    if (line.startsWith("## ")) out.push({ kind: "heading", text: line.slice(3) });
    else if (line.startsWith("- ")) {
      const last = out[out.length - 1];
      if (last?.kind === "list") last.items.push(line.slice(2));
      else out.push({ kind: "list", items: [line.slice(2)] });
    } else out.push({ kind: "text", text: line });
  }
  return out;
}

export function generateStaticParams() {
  return Object.keys(pages).map((slug) => ({ slug }));
}
export const dynamicParams = false;

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { slug } = await params;
  const page = pages[slug];
  if (!page) return {};
  return { title: page.title, description: page.description, alternates: { canonical: `/pages/${slug}` } };
}

export default async function InfoPage({ params }: Props) {
  const { slug } = await params;
  const page = pages[slug];
  if (!page) notFound();
  return (
    <div className="container">
      <header className="page-head">
        <h1>{page.title}</h1>
      </header>
      <div className="prose">
        {blocks(page.body).map((b, i) =>
          b.kind === "heading" ? (
            <h2 key={i}>{b.text}</h2>
          ) : b.kind === "list" ? (
            <ul key={i}>
              {b.items.map((item) => (
                <li key={item}>{item}</li>
              ))}
            </ul>
          ) : (
            <p key={i} style={{ whiteSpace: "pre-line" }}>
              {b.text}
            </p>
          ),
        )}
      </div>
    </div>
  );
}
