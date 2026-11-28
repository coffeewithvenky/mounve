import { sizeGuide } from "@/content/size-guide";

export function SizeGuideTable() {
  return (
    <div style={{ display: "grid", gap: 20 }}>
      <div className="table-wrap">
        <table className="table">
          <caption className="visually-hidden">Body measurements in {sizeGuide.unit}</caption>
          <thead>
            <tr>
              {sizeGuide.columns.map((c) => (
                <th key={c} scope="col">
                  {c}
                  {c !== "Size" && <span className="muted"> ({sizeGuide.unit})</span>}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {sizeGuide.rows.map((row) => (
              <tr key={row[0]}>
                {row.map((cell, i) =>
                  i === 0 ? (
                    <th key={i} scope="row">
                      {cell}
                    </th>
                  ) : (
                    <td key={i}>{cell}</td>
                  ),
                )}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div>
        <h3 style={{ marginBottom: 8 }}>How to measure</h3>
        <dl style={{ display: "grid", gap: 8 }}>
          {sizeGuide.howToMeasure.map(([term, text]) => (
            <div key={term}>
              <dt style={{ fontWeight: 600 }}>{term}</dt>
              <dd className="muted">{text}</dd>
            </div>
          ))}
        </dl>
      </div>
    </div>
  );
}
